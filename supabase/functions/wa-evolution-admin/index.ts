// wa-evolution-admin v1 (18/12/2026) · operações de infraestrutura na Evolution, chamadas de dentro do banco (pg_net).
// Spec: 10-cna/sistemas/whatsapp-secretaria-grupos.md.
// Autenticação: header x-cna-chave = id de uma linha NÃO usada de crm_admin_chaves com menos de 5 min
// (tabela sem acesso para anon). A chave é consumida na primeira chamada. Sem chave válida: 401.
// Nunca devolve token, apikey nem valor de secret: só nomes, estados e códigos de pareamento.
// Ações (corpo JSON):
//   { acao: 'diag' } ................................. nomes dos secrets EVO_* presentes e se a Evolution responde
//   { acao: 'criar', instancia, token_ref, copiar_webhook_de } cria a instância com o token do secret token_ref,
//                                                        webhook igual ao da instância modelo + eventos de grupo
//   { acao: 'conectar', instancia, numero } ........... código de pareamento (WhatsApp > Aparelhos conectados >
//                                                        Conectar com número de telefone)
//   { acao: 'estado', instancia } ..................... estado da conexão
//   { acao: 'grupos_sync', conta_id } ................. lê os grupos da instância e grava em crm_wa_grupos (sou_admin)
//   { acao: 'webhook_grupos', instancia } ............. garante os eventos de grupo no webhook da instância
import { createClient } from 'jsr:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const EVO_URL = (Deno.env.get('EVO_URL') ?? 'https://evo.cnataquara.com.br').replace(/\/+$/, '');
const GLOBAIS = ['EVO_GLOBAL_KEY', 'EVO_API_KEY', 'EVOLUTION_API_KEY', 'EVO_APIKEY', 'EVO_GLOBAL_APIKEY', 'AUTHENTICATION_API_KEY'];
const EVENTOS_GRUPO = ['GROUPS_UPSERT', 'GROUP_UPDATE', 'GROUP_PARTICIPANTS_UPDATE'];

// deno-lint-ignore no-explicit-any
type J = Record<string, any>;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

function chaveGlobal(): { nome: string | null; valor: string } {
  for (const n of GLOBAIS) { const v = Deno.env.get(n); if (v) return { nome: n, valor: v }; }
  return { nome: null, valor: '' };
}
async function evo(path: string, apikey: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; body: J }> {
  const r = await fetch(`${EVO_URL}${path}`, { ...init, headers: { apikey, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body };
}
function so(n: string) { return n.replace(/\D/g, ''); }
function semSegredo(b: J): J {
  const s = JSON.stringify(b ?? {});
  return JSON.parse(s.replace(/"(apikey|token|hash|jwt)"\s*:\s*"[^"]*"/gi, '"$1":"***"'));
}

async function consumir(chave: string, acao: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(chave)) return false;
  const { data } = await db.from('crm_admin_chaves').update({ usado_em: new Date().toISOString(), acao })
    .eq('id', chave).is('usado_em', null).gt('criado_em', new Date(Date.now() - 5 * 60000).toISOString())
    .select('id');
  return !!data?.length;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ erro: 'method not allowed' }, 405);
  let b: J; try { b = await req.json(); } catch { return json({ erro: 'json invalido' }, 400); }
  const acao = String(b.acao ?? '');
  if (!(await consumir(req.headers.get('x-cna-chave') ?? '', acao))) return json({ erro: 'nao_autorizado' }, 401);
  const g = chaveGlobal();

  try {
    if (acao === 'diag') {
      const nomes = Object.keys(Deno.env.toObject()).filter((k) => /^(EVO|EVOLUTION)/i.test(k)).sort();
      const r = await fetch(EVO_URL).then((x) => x.status).catch(() => 0);
      let inst: J | null = null;
      if (g.valor) {
        const f = await evo('/instance/fetchInstances', g.valor);
        inst = { status: f.status, instancias: Array.isArray(f.body) ? f.body.map((i: J) => ({ nome: i.name ?? i.instance?.instanceName, estado: i.connectionStatus ?? i.instance?.status })) : null };
      }
      return json({ ok: true, secrets_evo: nomes, chave_global: g.nome, evolution_http: r, instancias: inst });
    }

    if (acao === 'criar') {
      if (!g.valor) return json({ erro: 'sem_chave_global' }, 400);
      const instancia = String(b.instancia ?? ''); const tokenRef = String(b.token_ref ?? '');
      const tk = Deno.env.get(tokenRef) ?? '';
      if (!/^[a-z0-9-]{3,40}$/.test(instancia) || !tk) return json({ erro: 'instancia_ou_token_invalido', token_presente: !!tk }, 400);
      // webhook modelo
      let webhook: J = { enabled: true, url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/wa-evolution-webhook`, byEvents: false, base64: false, headers: {}, events: ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'CONNECTION_UPDATE'] };
      if (b.copiar_webhook_de) {
        const w = await evo(`/webhook/find/${encodeURIComponent(String(b.copiar_webhook_de))}`, g.valor);
        if (w.ok && w.body?.url) webhook = { enabled: true, url: w.body.url, byEvents: false, base64: false, headers: {}, events: Array.isArray(w.body.events) ? w.body.events : webhook.events };
      }
      webhook.events = [...new Set([...webhook.events, ...EVENTOS_GRUPO])];
      const c = await evo('/instance/create', g.valor, { method: 'POST', body: JSON.stringify({
        instanceName: instancia, token: tk, qrcode: false, integration: 'WHATSAPP-BAILEYS',
        groupsIgnore: false, syncFullHistory: false, webhook }) });
      return json({ ok: c.ok, status: c.status, resposta: semSegredo(c.body), eventos: webhook.events, webhook_url: webhook.url });
    }

    const instancia = String(b.instancia ?? '');
    const apikey = g.valor;
    if (acao === 'conectar') {
      const numero = so(String(b.numero ?? ''));
      const r = await evo(`/instance/connect/${encodeURIComponent(instancia)}?number=${numero}`, apikey);
      return json({ ok: r.ok, status: r.status, pairingCode: r.body?.pairingCode ?? null, tem_qr: !!r.body?.base64 || !!r.body?.code, count: r.body?.count ?? null });
    }
    if (acao === 'estado') {
      const r = await evo(`/instance/connectionState/${encodeURIComponent(instancia)}`, apikey);
      return json({ ok: r.ok, status: r.status, estado: r.body?.instance?.state ?? r.body?.state ?? null });
    }
    if (acao === 'webhook_grupos') {
      const w = await evo(`/webhook/find/${encodeURIComponent(instancia)}`, apikey);
      if (!w.ok || !w.body?.url) return json({ erro: 'webhook_nao_encontrado', status: w.status }, 400);
      const eventos = [...new Set([...(w.body.events ?? []), ...EVENTOS_GRUPO])];
      const s = await evo(`/webhook/set/${encodeURIComponent(instancia)}`, apikey, { method: 'POST', body: JSON.stringify({ webhook: {
        enabled: w.body.enabled !== false, url: w.body.url, headers: w.body.headers ?? {}, byEvents: !!(w.body.webhookByEvents ?? w.body.byEvents),
        base64: !!(w.body.webhookBase64 ?? w.body.base64), events: eventos } }) });
      return json({ ok: s.ok, status: s.status, eventos });
    }
    if (acao === 'grupos_sync') {
      const { data: conta } = await db.from('crm_wa_contas').select('id, unidade, evolution_instancia, token_ref, numero_e164, grupos').eq('id', String(b.conta_id ?? '')).maybeSingle();
      if (!conta) return json({ erro: 'conta_nao_encontrada' }, 404);
      const tk = conta.token_ref ? (Deno.env.get(conta.token_ref) ?? '') : '';
      const key = tk || apikey;
      const inst = encodeURIComponent(conta.evolution_instancia);
      // número da própria conta (ownerJid da instância)
      let dono = so(conta.numero_e164 ?? '');
      const fi = await evo(`/instance/fetchInstances?instanceName=${inst}`, key);
      const i0 = Array.isArray(fi.body) ? fi.body[0] : null;
      const owner = so(String(i0?.ownerJid ?? i0?.instance?.owner ?? ''));
      if (owner) dono = owner;
      const r = await evo(`/group/fetchAllGroups/${inst}?getParticipants=true`, key);
      if (!r.ok || !Array.isArray(r.body)) return json({ erro: 'grupos_http', status: r.status }, 502);
      const minhaChave = dono.length >= 10 ? dono.slice(-8) : '';
      let admin = 0;
      const linhas = r.body.map((gr: J) => {
        const parts: J[] = Array.isArray(gr.participants) ? gr.participants : [];
        const eu = parts.find((p) => {
          const ids = [p.id, p.jid, p.phoneNumber, p.pn].map((x) => so(String(x ?? '').split('@')[0]));
          return minhaChave && ids.some((x) => x.endsWith(minhaChave));
        });
        const souAdmin = !!eu && (eu.admin === 'admin' || eu.admin === 'superadmin' || eu.isAdmin === true || eu.isSuperAdmin === true);
        if (souAdmin) admin++;
        return { conta_id: conta.id, unidade: conta.unidade, jid: String(gr.id), nome: gr.subject ?? null, descricao: gr.desc ?? null,
          sou_admin: souAdmin, so_admins_falam: gr.announce ?? null, participantes: gr.size ?? parts.length,
          atualizado_em: new Date().toISOString() };
      });
      if (linhas.length) {
        const { error } = await db.from('crm_wa_grupos').upsert(linhas, { onConflict: 'conta_id,jid' });
        if (error) return json({ erro: error.message }, 500);
      }
      return json({ ok: true, grupos: linhas.length, sou_admin: admin, dono_identificado: !!minhaChave });
    }
    return json({ erro: 'acao_desconhecida' }, 400);
  } catch (e) {
    return json({ erro: String((e as Error)?.message ?? e).slice(0, 300) }, 500);
  }
});
