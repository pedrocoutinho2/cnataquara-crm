// wa-grupo-enviar v1 (18/12/2026) · envia mensagem num grupo do WhatsApp pela conta da secretaria (Evolution).
// Spec: 10-cna/sistemas/whatsapp-secretaria-grupos.md.
// Autenticação: token de sessão do CRM com nível 'editar' no módulo wa_grupos (crm_exige no banco).
// O grupo precisa ser da unidade da sessão, de conta com grupos ligados e com o número como admin.
// Corpo:
//   { token, grupo_id, texto, assinar? }                                  texto
//   { token, grupo_id, acao: 'midia', base64, mime, nome?, legenda?, assinar? }  imagem, vídeo ou documento (até 16 MB)
// Assinatura: "*Nome*: texto" com o primeiro nome de quem envia (igual ao wa-send). { assinar: false } manda sem nome.
// A mensagem é gravada como pendente ANTES de enviar; se o eco do webhook chegar primeiro, a linha do eco
// recebe o autor e a pendente sai (mesmo padrão do wa-send).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const EVO_URL = (Deno.env.get('EVO_URL') ?? 'https://evo.cnataquara.com.br').replace(/\/+$/, '');

// deno-lint-ignore no-explicit-any
type J = Record<string, any>;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const ERROS = ['sessao_invalida', 'unidade_nao_escolhida', 'sem_permissao'];

function assinar(nome: string, texto: string | null): string | null {
  if (!nome) return texto;
  const tag = `*${nome}*`;
  if (!texto) return tag;
  if (texto.startsWith(tag)) return texto;
  return `${tag}: ${texto}`;
}

async function evo(instancia: string, apikey: string, rota: string, corpo: J): Promise<J> {
  const r = await fetch(`${EVO_URL}${rota}/${encodeURIComponent(instancia)}`, {
    method: 'POST', headers: { apikey, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
  });
  const resp = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = resp?.response?.message ?? resp?.message ?? resp?.error ?? `HTTP ${r.status}`;
    throw new Error('evolution:' + (Array.isArray(m) ? JSON.stringify(m) : String(m)).slice(0, 300));
  }
  return resp;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'method not allowed' }, 405);
  let b: J; try { b = await req.json(); } catch { return json({ erro: 'json invalido' }, 400); }
  if (typeof b.token !== 'string' || !/^[0-9a-f-]{36}$/i.test(b.token)) return json({ erro: 'sessao_invalida' }, 401);

  const { data: u, error: eu } = await db.rpc('crm_exige', { p_token: b.token, p_mod: 'wa_grupos', p_min: 2 });
  if (eu || !u?.id) {
    const m = ERROS.find((x) => (eu?.message ?? '').includes(x)) ?? 'sessao_invalida';
    return json({ erro: m }, m === 'sem_permissao' ? 403 : 401);
  }
  const { data: un } = await db.rpc('crm_sessao_unidade', { p_token: b.token });
  const unidade = String(un ?? '');

  const { data: g } = await db.from('crm_wa_grupos')
    .select('id, jid, unidade, sou_admin, ativo, conta:crm_wa_contas!inner(id, unidade, evolution_instancia, token_ref, grupos, ativa, provider)')
    .eq('id', String(b.grupo_id ?? '')).maybeSingle();
  // deno-lint-ignore no-explicit-any
  const conta: any = g?.conta;
  if (!g || g.unidade !== unidade || !conta || conta.unidade !== unidade || !g.sou_admin || !g.ativo || !conta.grupos || !conta.ativa || conta.provider !== 'evolution') {
    return json({ erro: 'grupo_nao_encontrado' }, 404);
  }
  const apikey = conta.token_ref ? (Deno.env.get(conta.token_ref) ?? '') : '';
  if (!apikey) return json({ erro: 'conta_sem_token' }, 500);

  const primeiro = String(u.nome ?? '').trim().split(/\s+/)[0] ?? '';
  const nome = b.assinar === false ? '' : primeiro;
  const agora = new Date().toISOString();
  const midia = b.acao === 'midia';

  let tipo = 'texto'; let texto: string | null; let mime: string | null = null; let arquivo: string | null = null;
  let b64 = '';
  if (midia) {
    mime = String(b.mime ?? '');
    b64 = String(b.base64 ?? '').replace(/^data:[^,]+,/, '');
    if (!mime || !b64) return json({ erro: 'midia_invalida' }, 400);
    if (b64.length > 16 * 1024 * 1024 * 1.37) return json({ erro: 'midia_grande_demais' }, 413);
    tipo = mime.startsWith('image/') ? 'imagem' : mime.startsWith('video/') ? 'video' : 'documento';
    arquivo = String(b.nome ?? 'arquivo').slice(0, 120);
    texto = assinar(nome, (b.legenda ?? '').toString().trim() || null);
  } else {
    const t = (b.texto ?? '').toString().trim();
    if (!t) return json({ erro: 'texto_vazio' }, 400);
    if (t.length > 4096) return json({ erro: 'texto_longo' }, 400);
    texto = assinar(nome, t);
  }

  const { data: msg, error: ei } = await db.from('crm_wa_grupo_mensagens').insert({
    grupo_id: g.id, unidade, direcao: 'saida', autor_id: u.id, tipo, texto, midia_mime: mime, midia_nome: arquivo,
    status: 'pendente', wa_timestamp: agora,
  }).select('id').single();
  if (ei) return json({ erro: ei.message }, 500);

  try {
    const resp = midia
      ? await evo(conta.evolution_instancia, apikey, '/message/sendMedia', {
          number: g.jid, mediatype: tipo === 'imagem' ? 'image' : tipo === 'video' ? 'video' : 'document',
          mimetype: mime, media: b64, fileName: arquivo, ...(texto ? { caption: texto } : {}) })
      : await evo(conta.evolution_instancia, apikey, '/message/sendText', { number: g.jid, text: texto });
    const id = resp?.key?.id ?? null;
    const { error: e2 } = await db.from('crm_wa_grupo_mensagens').update({ status: 'enviado', wa_message_id: id }).eq('id', msg.id);
    if (e2?.code === '23505' && id) {
      // eco chegou antes: a linha do eco fica, com o autor; a pendente sai
      await db.from('crm_wa_grupo_mensagens').update({ autor_id: u.id }).eq('grupo_id', g.id).eq('wa_message_id', id);
      await db.from('crm_wa_grupo_mensagens').delete().eq('id', msg.id);
    }
    await db.from('crm_wa_grupos').update({ ultima_mensagem_em: agora, ultima_previa: (texto ?? `[${tipo}]`).slice(0, 120) }).eq('id', g.id);
    return json({ ok: true, mensagem_id: msg.id, wa_message_id: id });
  } catch (e) {
    await db.from('crm_wa_grupo_mensagens').update({ status: 'falhou', erro_msg: String((e as Error).message).slice(0, 300) }).eq('id', msg.id);
    return json({ erro: 'falha_no_envio', detalhe: String((e as Error).message), mensagem_id: msg.id }, 502);
  }
});
