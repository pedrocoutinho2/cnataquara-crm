// crm-notificacoes-enviar v3 (17/12/2026) · esvazia a fila de crm_notificacoes: push primeiro, WhatsApp de reserva.
// Sem entrada: não recebe destino, texto nem id. Só envia o que já está pendente no banco
// (crm_notif_pegar_push e crm_notif_pegar travam o lote), então chamar de novo não duplica nem permite
// mandar mensagem arbitrária. Por isso roda com verify_jwt desligado: é chamada por pg_net (trigger) e por cron.
// Roteamento (quem recebe push, WhatsApp, os dois, escala, domingo, teto) fica no banco: crm_notif_rotear,
// crm_notif_push_resultado, crm_notif_rotina e crm_notif_pegar.
// Push: Web Push com VAPID. O par mora no Vault (crm_push_vapid): na primeira execução a função gera o par
// e grava por crm_push_vapid_gravar; a privada nunca sai do servidor. O front lê só a pública
// (crm_push_vapid_publica). Secrets VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY, se existirem, têm prioridade.
// Sem VAPID, o push falha e o banco manda pelo WhatsApp na hora (nada se perde).
// WhatsApp: número principal ativo da unidade (Evolution). Pendências do mesmo destino no mesmo lote viram
// uma mensagem só.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { enviarPush, gerarVapid, type Vapid } from './webpush.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const EVO_URL = (Deno.env.get('EVO_URL') ?? 'https://evo.cnataquara.com.br').replace(/\/+$/, '');
const CRM_URL = 'https://crm.cnataquara.com.br';
const SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'https://crm.cnataquara.com.br';

let VAPID: Vapid | null = null;
async function carregarVapid(): Promise<Vapid | null> {
  if (VAPID) return VAPID;
  const ep = Deno.env.get('VAPID_PUBLIC_KEY'), ev = Deno.env.get('VAPID_PRIVATE_KEY');
  if (ep && ev) return (VAPID = { publico: ep, privado: ev, subject: SUBJECT });
  const { data } = await db.rpc('crm_push_vapid_ler');
  let par = data as { publico?: string; privado?: string } | null;
  if (!par?.publico || !par?.privado) {
    const novo = await gerarVapid();
    const r = await db.rpc('crm_push_vapid_gravar', { p_publico: novo.publico, p_privado: novo.privado });
    if (r.error) return null;
    par = r.data as { publico: string; privado: string };
  }
  return (VAPID = { publico: par!.publico!, privado: par!.privado!, subject: SUBJECT });
}

// deno-lint-ignore no-explicit-any
type J = Record<string, any>;

function numero(d: string | null | undefined): string | null {
  let n = (d ?? '').replace(/\D/g, '');
  if (!n) return null;
  if (!n.startsWith('55')) n = '55' + n;
  return n.length >= 12 && n.length <= 13 ? n : null;
}

function link(n: J): string {
  return `${CRM_URL}/?notif=${encodeURIComponent(n.id)}&u=${encodeURIComponent(n.unidade)}`;
}

// ---------- push ----------
async function pushUm(n: J): Promise<void> {
  const inscricoes = (n.inscricoes ?? []) as J[];
  if (!inscricoes.length) {
    await db.rpc('crm_notif_push_resultado', { p_id: n.id, p_ok: [], p_mortas: [], p_falhas: [], p_erro: null });
    return;
  }
  const vapid = await carregarVapid().catch(() => null);
  if (!vapid) {
    await db.rpc('crm_notif_push_resultado', { p_id: n.id, p_ok: [], p_mortas: [], p_falhas: [], p_erro: 'sem_vapid' });
    return;
  }
  const dados = {
    id: n.id, tipo: n.tipo, unidade: n.unidade,
    titulo: String(n.titulo).slice(0, 120), corpo: String(n.corpo ?? '').slice(0, 300),
    url: link(n),
    tag: n.conversa_id ?? n.lead_id ?? n.id,
    critico: n.modo === 'ambos',
  };
  const ok: string[] = [], mortas: string[] = [], falhas: string[] = [];
  let ultimoErro: string | null = null;
  await Promise.all(inscricoes.map(async (i) => {
    try {
      const r = await enviarPush({ endpoint: i.endpoint, p256dh: i.p256dh, auth: i.auth }, dados, vapid, {
        ttl: n.modo === 'ambos' ? 3600 : 86400, urgencia: 'high',
      });
      if (r.status >= 200 && r.status < 300) ok.push(i.id);
      else if (r.status === 404 || r.status === 410) mortas.push(i.id);
      else { falhas.push(i.id); ultimoErro = `HTTP ${r.status} ${r.corpo}`.trim(); }
    } catch (e) {
      falhas.push(i.id); ultimoErro = String((e as Error).message);
    }
  }));
  await db.rpc('crm_notif_push_resultado', {
    p_id: n.id, p_ok: ok, p_mortas: mortas, p_falhas: falhas,
    p_erro: ok.length ? null : (ultimoErro ?? (mortas.length ? 'inscrição expirada' : null)),
  });
}

// ---------- WhatsApp ----------
function textoUm(n: J): string {
  const linhas = [`*APP CNA* · ${n.titulo}`];
  if (n.corpo) linhas.push(String(n.corpo));
  if (n.tipo === 'duet_sugestao') linhas.push(`Aprovar no botão Duet: ${CRM_URL}`);
  else linhas.push(n.tipo === 'dani_secretaria' ? CRM_URL : link(n));
  return linhas.join('\n');
}

function textoGrupo(ns: J[]): string {
  if (ns.length === 1) return textoUm(ns[0]);
  const linhas = [`*APP CNA* · ${ns.length} avisos`];
  for (const n of ns) linhas.push(`• ${n.titulo}${n.corpo ? `: ${String(n.corpo)}` : ''}`);
  linhas.push(CRM_URL);
  return linhas.join('\n');
}

async function enviarWa(destinoBruto: string | null, c: J | null, texto: string): Promise<{ ok: boolean; erro?: string }> {
  const destino = numero(destinoBruto);
  if (!destino) return { ok: false, erro: 'sem_numero' };
  if (!c) return { ok: false, erro: 'unidade_sem_numero_principal' };
  if (c.provider !== 'evolution' || !c.evolution_instancia) return { ok: false, erro: 'provider_nao_suportado' };
  const chave = c.token_ref ? Deno.env.get(c.token_ref) : null;
  if (!chave) return { ok: false, erro: 'conta_sem_token' };
  const r = await fetch(`${EVO_URL}/message/sendText/${encodeURIComponent(c.evolution_instancia)}`, {
    method: 'POST',
    headers: { apikey: chave, 'Content-Type': 'application/json' },
    body: JSON.stringify({ number: destino, text: texto }),
  });
  if (r.ok) return { ok: true };
  const resp = await r.json().catch(() => ({}));
  const m = resp?.response?.message ?? resp?.message ?? resp?.error ?? `HTTP ${r.status}`;
  return { ok: false, erro: (Array.isArray(m) ? JSON.stringify(m) : String(m)).slice(0, 300) };
}

Deno.serve(async () => {
  let push = 0, enviadas = 0, falhas = 0;
  await carregarVapid().catch(() => null);

  // 1. Push (antes do WhatsApp: push que falha libera o reforço no mesmo ciclo).
  for (let rodada = 0; rodada < 5; rodada++) {
    const { data, error } = await db.rpc('crm_notif_pegar_push', { p_limite: 20 });
    if (error) break;
    const lote = (data ?? []) as J[];
    if (!lote.length) break;
    await Promise.all(lote.map(async (n) => {
      try { await pushUm(n); } catch (e) {
        await db.rpc('crm_notif_push_resultado', { p_id: n.id, p_ok: [], p_mortas: [], p_falhas: [], p_erro: String((e as Error).message) });
      }
      push++;
    }));
  }

  // 2. WhatsApp, agrupado por destino + conta.
  for (let rodada = 0; rodada < 5; rodada++) {
    const { data, error } = await db.rpc('crm_notif_pegar', { p_limite: 20 });
    if (error) return new Response(JSON.stringify({ erro: 'fila' }), { status: 500 });
    const lote = (data ?? []) as J[];
    if (!lote.length) break;
    const grupos = new Map<string, J[]>();
    for (const n of lote) {
      const k = `${numero(n.destino) ?? `sem:${n.id}`}|${n.conta?.id ?? '-'}`;
      grupos.set(k, [...(grupos.get(k) ?? []), n]);
    }
    for (const ns of grupos.values()) {
      let res: { ok: boolean; erro?: string };
      try { res = await enviarWa(ns[0].destino, ns[0].conta, textoGrupo(ns)); }
      catch (e) { res = { ok: false, erro: String((e as Error).message) }; }
      for (const n of ns) {
        await db.rpc('crm_notif_resultado', { p_id: n.id, p_ok: res.ok, p_erro: res.erro ?? null });
        res.ok ? enviadas++ : falhas++;
      }
    }
  }
  return new Response(JSON.stringify({ push, enviadas, falhas, vapid: !!VAPID }), { headers: { 'Content-Type': 'application/json' } });
});
