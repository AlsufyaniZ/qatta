// POST { phone, password } → { email } فقط إذا كانت كلمة المرور صحيحة
import { json, readBody, isE164, phoneHash, allow, clearLimit, pruneLimits, ipBucket, authRest } from '../../server/phone.js';

export async function onRequestPost({ request, env, waitUntil }) {
  const { phone, password } = await readBody(request);
  if (!isE164(phone) || typeof password !== 'string' || !password || password.length > 4096) return json(400, { error: 'bad-request' });

  const hash = await phoneHash(phone);
  const bucket = `login:phone:${hash}`;
  if (!await allow(env, await ipBucket(request, 'login'), 40)) return json(429, { error: 'too-many-requests' });
  if (!await allow(env, bucket, 10)) return json(429, { error: 'too-many-requests' });
  waitUntil(pruneLimits(env));

  // الرد نفسه للرقم غير المسجّل وكلمة المرور الخاطئة
  const denied = () => json(401, { error: 'invalid-credential' });
  const link = await env.DB.prepare('SELECT uid, email FROM phone_links WHERE phone_hash = ?').bind(hash).first();
  if (!link) return denied();

  const r = await authRest(env, 'signInWithPassword', { email: link.email, password, returnSecureToken: true });
  if (!r.ok) {
    if (r.error === 'TOO_MANY_ATTEMPTS_TRY_LATER') return json(429, { error: 'too-many-requests' });
    if (['INVALID_LOGIN_CREDENTIALS', 'INVALID_PASSWORD', 'EMAIL_NOT_FOUND', 'USER_DISABLED'].includes(r.error)) return denied();
    console.error('phone-login: firebase', r.error);
    return json(502, { error: 'unavailable' });
  }
  if (r.data.localId !== link.uid) return denied();
  await clearLimit(env, bucket);
  return json(200, { email: link.email });
}
