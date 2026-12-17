// Web Push (RFC 8291 aes128gcm + VAPID RFC 8292) só com WebCrypto. Sem dependência externa.
// Chaves VAPID no formato do `web-push generate-vapid-keys` (base64url: pública 65 bytes, privada 32 bytes).

type U8 = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();

export function b64uDecode(s: string): U8 {
  const b = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function b64uEncode(u: U8): string {
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts: U8[]): U8 {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function hmac(key: U8, data: U8): Promise<U8> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

export async function cifrar(payload: U8, p256dh: string, auth: string): Promise<U8> {
  const uaPublic = b64uDecode(p256dh);
  const authSecret = b64uDecode(auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error('chave_inscricao_invalida');

  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as EcdhKeyDeriveParams, as.privateKey, 256));

  const prkKey = await hmac(authSecret, ecdh);
  const ikm = await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(payload, new Uint8Array([2]))));

  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([65]), asPublic, cipher);
}

export async function vapidJwt(endpoint: string, publico: string, privado: string, subject: string): Promise<string> {
  const pub = b64uDecode(publico);
  if (pub.length !== 65) throw new Error('vapid_publica_invalida');
  const key = await crypto.subtle.importKey('jwk', {
    kty: 'EC', crv: 'P-256', d: privado, x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)), ext: true,
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const aud = new URL(endpoint).origin;
  const head = b64uEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64uEncode(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`)));
  return `${head}.${body}.${b64uEncode(sig)}`;
}

// Gera um par VAPID novo (P-256) no formato base64url do web-push.
export async function gerarVapid(): Promise<{ publico: string; privado: string }> {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', par.privateKey);
  const x = b64uDecode(jwk.x!), y = b64uDecode(jwk.y!);
  return { publico: b64uEncode(concat(new Uint8Array([4]), x, y)), privado: jwk.d! };
}

export type Inscricao = { endpoint: string; p256dh: string; auth: string };
export type Vapid = { publico: string; privado: string; subject: string };

// Devolve o status HTTP do serviço de push (201 = aceito; 404/410 = inscrição morta).
export async function enviarPush(i: Inscricao, dados: unknown, v: Vapid, opts: { ttl?: number; urgencia?: string; topico?: string } = {}): Promise<{ status: number; corpo: string }> {
  const body = await cifrar(enc.encode(JSON.stringify(dados)), i.p256dh, i.auth);
  const jwt = await vapidJwt(i.endpoint, v.publico, v.privado, v.subject);
  const headers: Record<string, string> = {
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(opts.ttl ?? 86400),
    Urgency: opts.urgencia ?? 'high',
    Authorization: `vapid t=${jwt}, k=${v.publico}`,
  };
  if (opts.topico) headers.Topic = opts.topico;
  const r = await fetch(i.endpoint, { method: 'POST', headers, body });
  const corpo = r.ok ? '' : (await r.text().catch(() => '')).slice(0, 200);
  return { status: r.status, corpo };
}
