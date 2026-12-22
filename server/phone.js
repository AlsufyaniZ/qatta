// ─────────────────────────────────────────────
// أدوات مشتركة لواجهات دخول الجوال (Cloudflare Pages Functions + D1)
// المطابقة بين الرقم والبريد تبقى في الخادم، ومحاولات الدخول محدودة.
// ─────────────────────────────────────────────
import { firebaseConfig } from '../js/config.js';

const WINDOW_MS = 15 * 60 * 1000;

export const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

export async function sha256hex(s) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** نفس مفتاح phoneIndex في Firestore */
export const phoneHash = (e164) => sha256hex('qatta:' + e164);
export const isE164 = (v) => typeof v === 'string' && /^\+[1-9]\d{6,14}$/.test(v);

export async function readBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  } catch { return {}; }
}

/** يحتسب المحاولة ثم يعيد true إن بقيت ضمن الحد */
export async function allow(env, bucket, max, now = Date.now()) {
  const row = await env.DB.prepare(`
    INSERT INTO rate_limits (bucket, hits, reset_at) VALUES (?1, 1, ?2)
    ON CONFLICT (bucket) DO UPDATE SET
      hits     = CASE WHEN reset_at <= ?3 THEN 1  ELSE hits + 1 END,
      reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END
    RETURNING hits`).bind(bucket, now + WINDOW_MS, now).first();
  return row.hits <= max;
}
export const clearLimit = (env, bucket) =>
  env.DB.prepare('DELETE FROM rate_limits WHERE bucket = ?').bind(bucket).run();
export const pruneLimits = (env) =>
  env.DB.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').bind(Date.now()).run();

export const ipBucket = async (request, scope) =>
  `${scope}:ip:${await sha256hex(request.headers.get('cf-connecting-ip') || 'unknown')}`;

/** Firebase Auth REST */
export async function authRest(env, method, body) {
  const base = env.AUTH_BASE || 'https://identitytoolkit.googleapis.com';
  const res = await fetch(`${base}/v1/accounts:${method}?key=${firebaseConfig.apiKey}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data, error: String(data?.error?.message || '').split(' ')[0] };
}

/**
 * يحجز الرقم في Firestore بصلاحية المستخدم نفسه: ينجح فقط إن كان الرقم غير محجوز أو محجوزاً له.
 * الكتابة تستبدل السجل كاملاً، فتمسح البريد المشفّر القديم.
 */
export async function reservePhone(env, idToken, hash, uid) {
  const base = env.FIRESTORE_BASE || 'https://firestore.googleapis.com';
  const res = await fetch(`${base}/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/phoneIndex/${hash}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ fields: { uid: { stringValue: uid } } }),
  });
  return res.status;
}
