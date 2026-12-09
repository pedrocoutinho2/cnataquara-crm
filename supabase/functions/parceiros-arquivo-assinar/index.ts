// parceiros-arquivo-assinar v1 (09/12/2026) · URLs assinadas dos arquivos de Parcerias.
// Buckets sem policy para anon: tudo passa por aqui, com o token de sessão do CRM.
//   { token, acao:'upload', parceiro_id, nome }  → URL de upload no bucket privado `parceiros` (contrato)
//   { token, acao:'logo',   parceiro_id, nome }  → URL de upload no bucket público `parceiros-portal` (logo do portal)
//   { token, acao:'baixar', arquivo_id }         → URL assinada de leitura (1 h) do contrato
// Upload e logo exigem nível editar em `parceiros`; baixar exige ver. Unidade sempre da sessão (RPC).
// O registro do arquivo é feito depois pelo front em parceiros_arquivo_registrar (confere que o objeto existe).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERROS = ['sessao_invalida', 'unidade_nao_escolhida', 'sem_permissao', 'parceiro_nao_encontrado', 'arquivo_nao_encontrado'];
const EXT_LOGO = ['png', 'jpg', 'jpeg', 'webp'];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}
function erroRpc(msg: string | undefined) {
  return ERROS.find((x) => (msg ?? '').includes(x)) ?? 'erro_interno';
}
function extensao(nome: unknown) {
  const m = String(nome ?? '').toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return m ? m[1] : '';
}
function aleatorio() {
  return crypto.randomUUID().slice(0, 8);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'metodo' }, 405);
  // deno-lint-ignore no-explicit-any
  let b: any = {};
  try { b = await req.json(); } catch { return json({ erro: 'corpo_invalido' }, 400); }
  const { token, acao } = b;
  if (typeof token !== 'string' || !UUID.test(token)) return json({ erro: 'sessao_invalida' }, 401);

  if (acao === 'upload' || acao === 'logo') {
    if (typeof b.parceiro_id !== 'string' || !UUID.test(b.parceiro_id)) return json({ erro: 'parceiro_invalido' }, 400);
    const { data, error } = await db.rpc('parceiros_arquivo_preparar', { p_token: token, p_parceiro_id: b.parceiro_id, p_min: 2 });
    if (error) { const e = erroRpc(error.message); return json({ erro: e }, e === 'erro_interno' ? 500 : 403); }
    const ext = extensao(b.nome);
    let bucket = 'parceiros', path = '';
    if (acao === 'logo') {
      if (!EXT_LOGO.includes(ext)) return json({ erro: 'formato_logo', detalhe: 'Use PNG, JPG ou WEBP.' }, 400);
      bucket = 'parceiros-portal';
      path = `${data.prefixo}logo-${Date.now()}-${aleatorio()}.${ext}`;
    } else {
      path = `${data.prefixo}${Date.now()}-${aleatorio()}${ext ? '.' + ext : ''}`;
    }
    const up = await db.storage.from(bucket).createSignedUploadUrl(path);
    if (up.error || !up.data) return json({ erro: 'storage', detalhe: up.error?.message }, 500);
    return json({ ok: true, bucket, path, url: up.data.signedUrl });
  }

  if (acao === 'baixar') {
    if (typeof b.arquivo_id !== 'string' || !UUID.test(b.arquivo_id)) return json({ erro: 'arquivo_invalido' }, 400);
    const { data, error } = await db.rpc('parceiros_arquivo_caminho', { p_token: token, p_id: b.arquivo_id });
    if (error) { const e = erroRpc(error.message); return json({ erro: e }, e === 'erro_interno' ? 500 : 403); }
    const s = await db.storage.from('parceiros').createSignedUrl(String(data), 3600);
    if (s.error || !s.data) return json({ erro: 'storage', detalhe: s.error?.message }, 500);
    return json({ ok: true, url: s.data.signedUrl });
  }

  return json({ erro: 'acao_invalida' }, 400);
});
