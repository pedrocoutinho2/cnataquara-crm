// wa-send v11 · envia mensagem de WhatsApp pela conta da unidade da sessão do CRM.
// Spec: 10-cna/sistemas/whatsapp-multinumero.md (W2). Dívida nº 3 fechada aqui:
//   - exige o token de sessão do CRM (crm_wa_sessao, nível 2 em 'conversas'); a chave anon sozinha não envia
//   - conversa e conta sempre da unidade da sessão; número avulso usa o número principal da unidade (v5)
//   - autor_id vem da sessão, nunca do cliente
//   - token do provedor lido do secret apontado por crm_wa_contas.token_ref (WA_TOKEN_* ou EVO_TOKEN_*)
//   - opt-out respeitado no ato (crm_wa_optout por unidade + wa_chave)
// v3 (16/11/2026, multiagente): consultor só envia em conversa dele (gestão em qualquer uma);
//   enviar não troca o dono; conversa nova aberta pelo CRM nasce com quem enviou.
// v4 (16/11/2026): quem acompanha a conversa (crm_wa_seguidores) também responde, sem virar dono.
//   Ações além do texto (só Evolution): { acao: 'reagir', mensagem_id, emoji } · { acao: 'editar', mensagem_id, texto }
//   · { acao: 'apagar', mensagem_id } (apaga para todos; no CRM a mensagem fica marcada, o texto não some)
//   · { acao: 'midia', conversa_id, base64, mime, nome?, legenda? } (imagem, vídeo, documento; áudio vai como nota de voz).
//   Editar e apagar só em mensagem enviada pela escola.
// v5 (25/11/2026): conversa NOVA (por número) sai sempre pelo número principal da unidade
//   (crm_wa_contas.principal); conta_id do cliente é ignorado. Os outros números só continuam conversas existentes.
// v6 (30/11/2026): assinatura por atendente. Texto, prévia de template e legenda saem com o primeiro nome de quem
//   envia (crm_usuarios.nome) na frente: "*Roberta*: ...". Vale para qualquer número: todos podem usar um só.
//   Mídia sem legenda leva "*Roberta*" como legenda (áudio não tem legenda). Não duplica se o texto já começa com a
//   assinatura (edição). Template da Cloud API não muda. O texto gravado é o que o contato recebeu.
// v7 (30/11/2026): envio sem nome. { assinar: false } manda sem a assinatura, para quem escreve em nome de outro
//   consultor. Só a gestão (crm_wa_ve_tudo) pode; para os demais o campo é ignorado e a mensagem sai assinada.
//   Edição mantém o estado da original: só assina de novo se a mensagem editada já tinha a assinatura de quem edita.
// v8 (30/11/2026): { assinatura: 'eu' | 'consultor' | 'nenhum' }. 'consultor' assina com o primeiro nome do dono da
//   conversa (atendente_id); 'nenhum' sai sem nome. Só ADMIN da unidade (crm_usuario_unidades.admin ou papel admin)
//   escolhe; para os demais vale 'eu'. `assinar: false` (v7) continua aceito como 'nenhum'.
//   Edição preserva a assinatura que a mensagem original tinha (qualquer nome), ou a falta dela.
// v9 (30/11/2026): figurinha. { acao: 'figurinha', conversa_id, figurinha: <etag> } manda uma da biblioteca da rede
//   (crm_wa_figurinhas, RPC crm_wa_figurinhas_listar); { acao: 'figurinha', conversa_id, base64, mime } manda imagem nova
//   (webp ou png, até 1 MB; a Evolution converte para webp). Só Evolution. Figurinha não leva assinatura (não tem legenda).
//   Grava tipo 'sticker' como pendente, guarda cópia no caminho da própria mensagem e soma usos na biblioteca.
// v10 (02/12/2026): delegação (crm_wa_delegacoes, RPC crm_wa_atende_por). O delegado responde as conversas cujo dono
//   é o titular e pode escolher 'eu' ou 'consultor' (assina com o nome do titular). 'nenhum' continua só para admin.
// v11 (07/12/2026): { acao: 'abrir', numero, atendente_id? } abre a conversa SEM enviar nada (pelo número principal).
//   Dono = atendente_id; escolher outro que não a si mesmo só a gestão (crm_wa_ve_tudo), e só usuário ativo da unidade.
//   Se já existe conversa com o número na unidade, devolve a existente sem trocar o dono.
//   { responder_a: <id da crm_wa_mensagens> } no envio de texto cita a mensagem (Evolution: quoted; Cloud: context)
//   e grava responde_a com o wa_message_id citado.
//   Assinatura 'consultor' (nome do dono da conversa) liberada também para a COORDENAÇÃO da unidade;
//   'nenhum' continua só para admin.
// Transporte por conta: 'cloud' (Meta Cloud API, janela de 24h e template) ou 'evolution' (sessão por QR).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const GRAPH = Deno.env.get('WA_GRAPH_VERSION') ?? 'v21.0';
const EVO_URL = (Deno.env.get('EVO_URL') ?? 'https://evo.cnataquara.com.br').replace(/\/+$/, '');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// deno-lint-ignore no-explicit-any
type J = Record<string, any>;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// Mesma chave canônica de crm_wa_chave: DDD + 8 últimos dígitos
function chave(num: string | null | undefined): string | null {
  let d = (num ?? '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length < 10) return null;
  return d.slice(0, 2) + d.slice(-8);
}

// Assinatura "*Nome*:" (v6): primeiro nome de quem envia.
async function nomeAssinatura(usuarioId: string): Promise<string> {
  const { data } = await db.from('crm_usuarios').select('nome').eq('id', usuarioId).maybeSingle();
  return String(data?.nome ?? '').trim().split(/\s+/)[0] ?? '';
}
function assinar(nome: string, texto: string | null): string | null {
  if (!nome) return texto;
  const tag = `*${nome}*`;
  if (!texto) return tag;
  if (texto.startsWith(tag)) return texto;
  return `${tag}: ${texto}`;
}

// v8: nome que vai na frente, conforme o modo escolhido
async function nomeEnvio(s: J, conversa: J): Promise<string> {
  if (s.modoAss === 'nenhum') return '';
  if (s.modoAss === 'consultor' && conversa?.atendente_id) return nomeAssinatura(conversa.atendente_id);
  return nomeAssinatura(s.usuario_id);
}

const ERROS_SESSAO = ['sessao_invalida', 'unidade_nao_escolhida', 'sem_permissao'];

async function sessao(token: unknown, min: number): Promise<J> {
  if (typeof token !== 'string' || !/^[0-9a-f-]{36}$/i.test(token)) throw new Error('sessao_invalida');
  const { data, error } = await db.rpc('crm_wa_sessao', { p_token: token, p_min: min });
  if (error) {
    const m = ERROS_SESSAO.find((x) => (error.message ?? '').includes(x));
    throw new Error(m ?? 'sessao_invalida');
  }
  return data as J;
}

function segredo(conta: J): string {
  const v = conta.token_ref ? (Deno.env.get(conta.token_ref) ?? '') : '';
  if (!v) throw new Error('conta_sem_token');
  return v;
}

async function conversaPorNumero(conta: J, waId: string, autor: string): Promise<J> {
  const { data: existente } = await db.from('crm_wa_conversas')
    .select('*').eq('conta_id', conta.id).eq('wa_id', waId).maybeSingle();
  if (existente) return existente;
  const k = chave(waId);
  let leadId: string | null = null;
  let ambiguo = false;
  if (k) {
    const { data: leads } = await db.from('crm_leads')
      .select('id, created_at').eq('wa_chave', k).eq('unidade', conta.unidade)
      .order('created_at', { ascending: false });
    if (leads?.length) { leadId = leads[0].id; ambiguo = leads.length > 1; }
  }
  const { data: nova, error } = await db.from('crm_wa_conversas').insert({
    conta_id: conta.id, wa_id: waId, numero_e164: '+' + waId, wa_chave: k, lead_id: leadId, lead_ambiguo: ambiguo,
    atendente_id: autor, atribuicao: 'manual', atribuida_em: new Date().toISOString(),
  }).select('*').single();
  if (error?.code === '23505') {
    const { data: outra } = await db.from('crm_wa_conversas').select('*').eq('conta_id', conta.id).eq('wa_id', waId).single();
    return outra!;
  }
  if (error) throw error;
  return nova;
}

async function enviarCloud(conta: J, conversa: J, texto: string | null, tpl: { nome: string; idioma: string; vars: string[] } | null, cit: J | null = null) {
  if (!conta.phone_number_id) throw new Error('conta_sem_phone_number_id');
  const payload: J = { messaging_product: 'whatsapp', recipient_type: 'individual', to: conversa.wa_id };
  if (cit) payload.context = { message_id: cit.wa_message_id };
  if (tpl) {
    payload.type = 'template';
    payload.template = {
      name: tpl.nome, language: { code: tpl.idioma },
      ...(tpl.vars.length ? { components: [{ type: 'body', parameters: tpl.vars.map((t) => ({ type: 'text', text: t })) }] } : {}),
    };
  } else {
    payload.type = 'text';
    payload.text = { preview_url: true, body: texto };
  }
  const r = await fetch(`https://graph.facebook.com/${GRAPH}/${conta.phone_number_id}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${segredo(conta)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const resp = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = resp?.error ?? {};
    return { ok: false, codigo: String(err.code ?? r.status), msg: err.error_user_msg ?? err.message ?? 'falha no envio' };
  }
  return { ok: true, id: resp?.messages?.[0]?.id ?? null };
}

async function enviarEvolution(conta: J, conversa: J, texto: string, cit: J | null = null) {
  if (!conta.evolution_instancia) throw new Error('conta_sem_instancia');
  const corpo: J = { number: conversa.wa_id, text: texto };
  if (cit) {
    corpo.quoted = {
      key: { id: cit.wa_message_id, remoteJid: `${conversa.wa_id}@s.whatsapp.net`, fromMe: cit.direcao === 'saida' },
      message: { conversation: cit.texto ?? '' },
    };
  }
  const r = await fetch(`${EVO_URL}/message/sendText/${encodeURIComponent(conta.evolution_instancia)}`, {
    method: 'POST',
    headers: { apikey: segredo(conta), 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const resp = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = resp?.response?.message ?? resp?.message ?? resp?.error ?? `HTTP ${r.status}`;
    return { ok: false, codigo: String(r.status), msg: (Array.isArray(m) ? JSON.stringify(m) : String(m)).slice(0, 300) };
  }
  return { ok: true, id: resp?.key?.id ?? null };
}

async function evo(conta: J, rota: string, corpo: J, metodo = 'POST') {
  const r = await fetch(`${EVO_URL}${rota}/${encodeURIComponent(conta.evolution_instancia)}`, {
    method: metodo, headers: { apikey: segredo(conta), 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
  });
  const resp = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = resp?.response?.message ?? resp?.message ?? resp?.error ?? `HTTP ${r.status}`;
    throw new Error('evolution:' + (Array.isArray(m) ? JSON.stringify(m) : String(m)).slice(0, 300));
  }
  return resp;
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4',
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'application/pdf': 'pdf' };

// v11: abre a conversa sem mensagem. Dono escolhido pela gestão; consultor abre para si.
async function abrir(b: J, s: J, unidade: string): Promise<Response> {
  const { data: contas } = await db.from('crm_wa_contas').select('*').eq('unidade', unidade).eq('ativa', true);
  if (!contas?.length) return json({ erro: 'sem_conta', detalhe: 'Nenhum número de WhatsApp ativo nesta unidade.' }, 400);
  const conta = contas.find((c: J) => c.principal) ?? (contas.length === 1 ? contas[0] : null);
  if (!conta) return json({ erro: 'sem_principal', detalhe: 'Esta unidade não tem número principal ativo para começar conversa.' }, 409);
  let waId = String(b.numero ?? b.wa_id ?? '').replace(/\D/g, '');
  if (!waId.startsWith('55')) waId = '55' + waId;
  if (waId.length < 12 || waId.length > 13) return json({ erro: 'numero_invalido', detalhe: 'Número de WhatsApp inválido.' }, 400);
  const atendente = b.atendente_id ? String(b.atendente_id) : s.usuario_id;
  if (atendente !== s.usuario_id) {
    const { data: vt } = await db.rpc('crm_wa_ve_tudo', { p_usuario: s.usuario_id, p_unidade: unidade });
    if (vt !== true) return json({ erro: 'sem_permissao', detalhe: 'Só a gestão abre conversa para outro consultor.' }, 403);
    const { data: vinc } = await db.from('crm_usuario_unidades').select('usuario_id')
      .eq('usuario_id', atendente).eq('unidade', unidade).eq('ativo', true).limit(1).maybeSingle();
    if (!vinc) return json({ erro: 'atendente_invalido', detalhe: 'Este consultor não está ativo nesta unidade.' }, 400);
  }
  // já existe conversa com o número na unidade (qualquer número da escola): devolve sem trocar o dono
  const k = chave(waId);
  if (k) {
    const { data: ex } = await db.from('crm_wa_conversas').select('id, atendente_id')
      .eq('unidade', unidade).eq('wa_chave', k).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (ex) return json({ ok: true, conversa_id: ex.id, existente: true, atendente_id: ex.atendente_id });
  }
  const conversa = await conversaPorNumero(conta, waId, atendente);
  return json({ ok: true, conversa_id: conversa.id, existente: false, atendente_id: conversa.atendente_id });
}

async function acao(b: J, s: J, conta: J, conversa: J): Promise<Response> {
  if (conta.provider !== 'evolution') return json({ erro: 'nao_suportado', detalhe: 'Disponível só nos números conectados pela Evolution.' }, 409);
  const jid = `${conversa.wa_id}@s.whatsapp.net`;
  const tipo = String(b.acao);
  if (tipo === 'reagir' || tipo === 'editar' || tipo === 'apagar') {
    const { data: m } = await db.from('crm_wa_mensagens').select('*').eq('id', b.mensagem_id).eq('conversa_id', conversa.id).maybeSingle();
    if (!m?.wa_message_id) return json({ erro: 'mensagem_nao_encontrada', detalhe: 'Mensagem ainda sem confirmação do WhatsApp.' }, 404);
    const fromMe = m.direcao === 'saida';
    const key = { remoteJid: jid, fromMe, id: m.wa_message_id };
    if (tipo === 'reagir') {
      const emoji = String(b.emoji ?? '');
      await evo(conta, '/message/sendReaction', { key, reaction: emoji });
      const reacoes: J = { ...(m.reacoes ?? {}) };
      if (emoji) reacoes.nos = emoji; else delete reacoes.nos;
      await db.from('crm_wa_mensagens').update({ reacoes }).eq('id', m.id);
      return json({ ok: true, reacoes });
    }
    if (!fromMe) return json({ erro: 'so_mensagem_da_escola', detalhe: 'Só dá para editar ou apagar mensagem enviada pela escola.' }, 409);
    if (tipo === 'editar') {
      const bruto = String(b.texto ?? '').trim();
      if (!bruto) return json({ erro: 'mensagem vazia' }, 400);
      const orig = String(m.texto ?? '').match(/^\*([^*\n]+)\*/);
      const texto = orig ? assinar(orig[1], bruto.replace(/^\*[^*\n]+\*:?\s*/, ''))! : bruto;
      await evo(conta, '/chat/updateMessage', { number: conversa.wa_id, key, text: texto });
      await db.from('crm_wa_mensagens').update({ texto, editada: true }).eq('id', m.id);
      return json({ ok: true });
    }
    await evo(conta, '/chat/deleteMessageForEveryone', { id: m.wa_message_id, remoteJid: jid, fromMe: true }, 'DELETE');
    await db.from('crm_wa_mensagens').update({ apagada: true }).eq('id', m.id);
    return json({ ok: true });
  }
  if (tipo === 'midia') {
    const b64 = String(b.base64 ?? '').replace(/^data:[^,]+,/, '');
    const mime = String(b.mime ?? 'application/octet-stream');
    if (!b64) return json({ erro: 'arquivo vazio' }, 400);
    if (b64.length > 22_000_000) return json({ erro: 'arquivo_grande', detalhe: 'Arquivo acima de 16 MB.' }, 413);
    const audio = mime.startsWith('audio/');
    const mt = mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : 'document';
    const tipoMsg = audio ? 'audio' : mt === 'image' ? 'imagem' : mt === 'video' ? 'video' : 'documento';
    const nome = String(b.nome ?? `arquivo.${EXT[mime] ?? 'bin'}`).slice(0, 120);
    const legendaBruta = (b.legenda ?? '').toString().trim() || null;
    const legenda = audio ? legendaBruta : assinar(await nomeEnvio(s, conversa), legendaBruta);
    const { data: msg, error } = await db.from('crm_wa_mensagens').insert({
      conversa_id: conversa.id, direcao: 'saida', tipo: tipoMsg, texto: legenda, midia_mime: mime, midia_nome: audio ? null : nome,
      status: 'pendente', autor_id: s.usuario_id, wa_timestamp: new Date().toISOString(),
    }).select('*').single();
    if (error) throw error;
    // guarda no bucket antes de enviar: o CRM mostra a mídia mesmo se a API cair
    const path = `${conversa.unidade}/${conversa.id}/${msg.id}.${EXT[mime] ?? (nome.split('.').pop() || 'bin')}`;
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    await db.storage.from('wa-media').upload(path, bytes, { contentType: mime, upsert: true });
    await db.from('crm_wa_mensagens').update({ midia_path: path }).eq('id', msg.id);
    try {
      const resp = audio
        ? await evo(conta, '/message/sendWhatsAppAudio', { number: conversa.wa_id, audio: b64 })
        : await evo(conta, '/message/sendMedia', { number: conversa.wa_id, mediatype: mt, mimetype: mime, media: b64, fileName: nome, ...(legenda ? { caption: legenda } : {}) });
      const id = resp?.key?.id ?? null;
      const { error: eu } = await db.from('crm_wa_mensagens').update({ status: 'enviado', wa_message_id: id }).eq('id', msg.id);
      if (eu?.code === '23505' && id) {
        // eco chegou antes: a linha do eco recebe o arquivo do bucket e o autor; a pendente sai
        await db.from('crm_wa_mensagens').update({ autor_id: s.usuario_id, midia_path: path }).eq('wa_message_id', id);
        await db.from('crm_wa_mensagens').delete().eq('id', msg.id);
      }
      await db.from('crm_wa_conversas').update({ atendente_id: conversa.atendente_id ?? s.usuario_id }).eq('id', conversa.id);
      return json({ ok: true, mensagem_id: msg.id, wa_message_id: id });
    } catch (e) {
      await db.from('crm_wa_mensagens').update({ status: 'falhou', erro_msg: String((e as Error).message).slice(0, 300) }).eq('id', msg.id);
      return json({ erro: 'falha_no_envio', detalhe: String((e as Error).message), mensagem_id: msg.id }, 502);
    }
  }
  if (tipo === 'figurinha') {
    let bytes: Uint8Array;
    let mime = 'image/webp';
    let etag: string | null = null;
    if (b.figurinha) {
      etag = String(b.figurinha);
      const { data: f } = await db.from('crm_wa_figurinhas').select('etag, midia_path, mime, usos').eq('etag', etag).eq('oculta', false).maybeSingle();
      if (!f) return json({ erro: 'figurinha_nao_encontrada', detalhe: 'Figurinha não está mais na biblioteca.' }, 404);
      const { data: arq, error: ed } = await db.storage.from('wa-media').download(f.midia_path);
      if (ed || !arq) return json({ erro: 'figurinha_sem_arquivo', detalhe: 'Arquivo da figurinha não encontrado.' }, 404);
      bytes = new Uint8Array(await arq.arrayBuffer());
      mime = f.mime || 'image/webp';
    } else {
      const b64in = String(b.base64 ?? '').replace(/^data:[^,]+,/, '');
      mime = String(b.mime ?? 'image/webp');
      if (!b64in) return json({ erro: 'arquivo vazio' }, 400);
      if (!['image/webp', 'image/png'].includes(mime)) return json({ erro: 'formato_invalido', detalhe: 'Figurinha precisa ser webp ou png.' }, 400);
      bytes = Uint8Array.from(atob(b64in), (c) => c.charCodeAt(0));
    }
    if (bytes.length > 1_048_576) return json({ erro: 'arquivo_grande', detalhe: 'Figurinha acima de 1 MB.' }, 413);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const b64 = btoa(bin);
    const { data: msg, error } = await db.from('crm_wa_mensagens').insert({
      conversa_id: conversa.id, direcao: 'saida', tipo: 'sticker', texto: null, midia_mime: mime,
      status: 'pendente', autor_id: s.usuario_id, wa_timestamp: new Date().toISOString(),
    }).select('*').single();
    if (error) throw error;
    const path = `${conversa.unidade}/${conversa.id}/${msg.id}.${mime === 'image/png' ? 'png' : 'webp'}`;
    await db.storage.from('wa-media').upload(path, bytes, { contentType: mime, upsert: true });
    await db.from('crm_wa_mensagens').update({ midia_path: path }).eq('id', msg.id);
    try {
      const resp = await evo(conta, '/message/sendSticker', { number: conversa.wa_id, sticker: b64 });
      const id = resp?.key?.id ?? null;
      const { error: eu } = await db.from('crm_wa_mensagens').update({ status: 'enviado', wa_message_id: id }).eq('id', msg.id);
      if (eu?.code === '23505' && id) {
        await db.from('crm_wa_mensagens').update({ autor_id: s.usuario_id, midia_path: path, midia_mime: mime }).eq('wa_message_id', id);
        await db.from('crm_wa_mensagens').delete().eq('id', msg.id);
      }
      if (etag) {
        const { data: f2 } = await db.from('crm_wa_figurinhas').select('usos').eq('etag', etag).maybeSingle();
        await db.from('crm_wa_figurinhas').update({ usos: (f2?.usos ?? 0) + 1, ultimo_uso: new Date().toISOString() }).eq('etag', etag);
      }
      await db.from('crm_wa_conversas').update({ atendente_id: conversa.atendente_id ?? s.usuario_id }).eq('id', conversa.id);
      return json({ ok: true, mensagem_id: msg.id, wa_message_id: id });
    } catch (e) {
      await db.from('crm_wa_mensagens').update({ status: 'falhou', erro_msg: String((e as Error).message).slice(0, 300) }).eq('id', msg.id);
      return json({ erro: 'falha_no_envio', detalhe: String((e as Error).message), mensagem_id: msg.id }, 502);
    }
  }
  return json({ erro: 'acao_invalida' }, 400);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'method not allowed' }, 405);

  let b: J;
  try { b = await req.json(); } catch { return json({ erro: 'json invalido' }, 400); }

  let s: J;
  try { s = await sessao(b.token, 2); } catch (e) {
    const m = String((e as Error).message);
    return json({ erro: m, detalhe: m === 'sem_permissao' ? 'Seu acesso a Conversas não permite enviar.' : 'Sessão expirada. Entre de novo.' }, m === 'sem_permissao' ? 403 : 401);
  }
  const unidade: string = s.unidade;
  // v8: modo da assinatura; fora de 'eu' só para admin da unidade (v10: delegado pode 'consultor', conferido depois)
  let modo = b.assinar === false ? 'nenhum' : String(b.assinatura ?? 'eu');
  if (!['eu', 'consultor', 'nenhum'].includes(modo)) modo = 'eu';
  let admin = false;
  let coord = false;
  if (modo !== 'eu') {
    const { data: vs } = await db.from('crm_usuario_unidades').select('admin, papel')
      .eq('usuario_id', s.usuario_id).eq('unidade', unidade).eq('ativo', true);
    admin = (vs ?? []).some((v: J) => v.admin === true || v.papel === 'admin');
    coord = (vs ?? []).some((v: J) => v.papel === 'coordenacao');
  }
  s.modoAss = modo;

  let texto: string | null = (b.texto ?? '').toString().trim() || null;
  const templateNome: string | null = b.template ? String(b.template) : null;

  try {
    if (b.acao === 'abrir') return await abrir(b, s, unidade);
    // 1. conversa e conta, sempre da unidade da sessão
    let conversa: J | null = null;
    let conta: J | null = null;
    if (b.mensagem_id && !b.conversa_id) {
      const { data: mm } = await db.from('crm_wa_mensagens').select('conversa_id').eq('id', b.mensagem_id).eq('unidade', unidade).maybeSingle();
      if (!mm) return json({ erro: 'mensagem_nao_encontrada' }, 404);
      b.conversa_id = mm.conversa_id;
    }
    if (b.conversa_id) {
      const { data } = await db.from('crm_wa_conversas').select('*').eq('id', b.conversa_id).eq('unidade', unidade).maybeSingle();
      if (!data) return json({ erro: 'conversa_de_outra_unidade', detalhe: 'Conversa não encontrada nesta unidade.' }, 404);
      conversa = data;
      const { data: c } = await db.from('crm_wa_contas').select('*').eq('id', data.conta_id).eq('unidade', unidade).maybeSingle();
      conta = c;
    } else if (b.wa_id || b.numero) {
      const { data: contas } = await db.from('crm_wa_contas').select('*').eq('unidade', unidade).eq('ativa', true);
      if (!contas?.length) return json({ erro: 'sem_conta', detalhe: 'Nenhum número de WhatsApp ativo nesta unidade.' }, 400);
      const principal = contas.find((c: J) => c.principal) ?? (contas.length === 1 ? contas[0] : null);
      if (!principal) return json({ erro: 'sem_principal', detalhe: 'Esta unidade não tem número principal ativo para começar conversa.' }, 409);
      conta = principal;
      let waId = String(b.wa_id ?? b.numero).replace(/\D/g, '');
      if (!waId.startsWith('55')) waId = '55' + waId;
      if (waId.length < 12) return json({ erro: 'numero_invalido', detalhe: 'Número de WhatsApp inválido.' }, 400);
      conversa = await conversaPorNumero(conta!, waId, s.usuario_id);
    } else {
      return json({ erro: 'informe conversa_id ou wa_id' }, 400);
    }
    if (!conta) return json({ erro: 'conta_de_outra_unidade' }, 404);
    // multiagente: conversa de outro consultor só a gestão, quem acompanha ou o delegado do dono (v10) responde
    let delegado = false;
    if (conversa!.atendente_id && conversa!.atendente_id !== s.usuario_id) {
      const { data: dg } = await db.rpc('crm_wa_atende_por', { p_usuario: s.usuario_id, p_titular: conversa!.atendente_id, p_unidade: unidade });
      delegado = dg === true;
      const { data: seg } = delegado ? { data: true } : await db.from('crm_wa_seguidores').select('usuario_id')
        .eq('conversa_id', conversa!.id).eq('usuario_id', s.usuario_id).maybeSingle();
      const { data: vt } = seg ? { data: true } : await db.rpc('crm_wa_ve_tudo', { p_usuario: s.usuario_id, p_unidade: unidade });
      if (!vt) return json({ erro: 'conversa_de_outro_agente', detalhe: 'Esta conversa é de outro consultor.' }, 403);
    }
    // v10: quem não é admin só escolhe 'consultor', e só como delegado do dono desta conversa
    if (!admin && !(s.modoAss === 'consultor' && (delegado || coord))) s.modoAss = 'eu';
    if (!conta.ativa) return json({ erro: 'conta_inativa', detalhe: 'Este número está desativado no CRM.' }, 409);

    // 2. opt-out
    const k = conversa!.wa_chave ?? chave(conversa!.wa_id);
    if (k) {
      const { data: oo } = await db.from('crm_wa_optout').select('wa_chave').eq('unidade', unidade).eq('wa_chave', k).maybeSingle();
      if (oo) return json({ erro: 'optout', detalhe: 'Este contato pediu para não receber mensagens.' }, 409);
    }

    if (b.acao) return await acao(b, s, conta, conversa!);

    // 3. regras do transporte
    const evo = conta.provider === 'evolution';
    let tpl: { nome: string; idioma: string; vars: string[] } | null = null;
    if (evo) {
      // Evolution não tem template nem janela: manda o texto (ou a prévia do template, já preenchida)
      if (!texto) return json({ erro: 'mensagem vazia' }, 400);
    } else {
      const janelaAberta = conversa!.janela_expira_em ? new Date(conversa!.janela_expira_em).getTime() > Date.now() : false;
      if (!janelaAberta && !templateNome) {
        return json({ erro: 'janela_fechada', detalhe: 'A janela de 24 horas expirou. Fora dela só é possível enviar template aprovado.', janela_expira_em: conversa!.janela_expira_em }, 409);
      }
      if (templateNome) {
        tpl = { nome: templateNome, idioma: String(b.template_idioma ?? 'pt_BR'), vars: Array.isArray(b.variaveis) ? b.variaveis.map(String) : [] };
      } else if (!texto) return json({ erro: 'mensagem vazia' }, 400);
    }

    // 3b. assinatura (v6): só no texto livre; template da Cloud API tem corpo aprovado e não muda
    if (texto && !tpl) texto = assinar(await nomeEnvio(s, conversa!), texto);

    // 3c. citação (v11): só mensagem desta conversa já confirmada pelo WhatsApp
    let cit: J | null = null;
    if (b.responder_a && !tpl) {
      const { data: q } = await db.from('crm_wa_mensagens').select('wa_message_id, direcao, texto')
        .eq('id', b.responder_a).eq('conversa_id', conversa!.id).maybeSingle();
      if (!q?.wa_message_id) return json({ erro: 'citacao_invalida', detalhe: 'A mensagem citada ainda não foi confirmada pelo WhatsApp.' }, 409);
      cit = q;
    }

    // 4. grava como pendente antes de chamar o provedor, para nada sumir se a API falhar
    const previa = tpl ? (texto ?? `[template: ${tpl.nome}]`) : texto;
    const { data: msg, error: errIns } = await db.from('crm_wa_mensagens').insert({
      conversa_id: conversa!.id, direcao: 'saida', tipo: tpl ? 'template' : 'texto', texto: previa,
      template_nome: tpl?.nome ?? null, status: 'pendente', autor_id: s.usuario_id, wa_timestamp: new Date().toISOString(),
      responde_a: cit?.wa_message_id ?? null,
    }).select('*').single();
    if (errIns) throw errIns;

    // 5. envio
    const r = evo ? await enviarEvolution(conta, conversa!, texto!, cit) : await enviarCloud(conta, conversa!, texto, tpl, cit);
    if (!r.ok) {
      await db.from('crm_wa_mensagens').update({ status: 'falhou', erro_codigo: r.codigo, erro_msg: r.msg }).eq('id', msg.id);
      return json({ erro: 'falha_no_envio', detalhe: r.msg, mensagem_id: msg.id }, 502);
    }

    let mensagemId = msg.id;
    const { error: errUp } = await db.from('crm_wa_mensagens').update({ status: 'enviado', wa_message_id: r.id }).eq('id', msg.id);
    if (errUp?.code === '23505' && r.id) {
      // o eco do webhook da Evolution chegou antes: fica a linha do eco, com o autor; a pendente sai
      const { data: eco } = await db.from('crm_wa_mensagens').update({ autor_id: s.usuario_id }).eq('wa_message_id', r.id).select('id').maybeSingle();
      if (eco) { await db.from('crm_wa_mensagens').delete().eq('id', msg.id); mensagemId = eco.id; }
    } else if (errUp) throw errUp;

    await db.from('crm_wa_conversas').update({
      atendente_id: conversa!.atendente_id ?? s.usuario_id,
      status: conversa!.status === 'resolvida' ? 'pendente' : conversa!.status,
    }).eq('id', conversa!.id);

    return json({ ok: true, mensagem_id: mensagemId, wa_message_id: r.id, conversa_id: conversa!.id, provider: conta.provider });
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    if (m.startsWith('evolution:')) return json({ erro: 'falha_no_envio', detalhe: m.slice(10) }, 502);
    if (m === 'conta_sem_token') return json({ erro: m, detalhe: 'O token deste número não está configurado no servidor.' }, 500);
    return json({ erro: m }, 500);
  }
});
