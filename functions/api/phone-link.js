// POST { phone, pendingEmail? } + Authorization: Bearer <Firebase ID token>
// يربط رقم الدخول ببريد الحساب. الهوية والبريد من Firebase وليسا من الطلب.
import { json, readBody, isE164, phoneHash, allow, ipBucket, authRest, reservePhone } from '../../server/phone.js';
import { isPhoneAuthEmail } from '../../js/models.js';

export async function onRequestPost({ request, env }) {
  const idToken = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  const { phone, pendingEmail } = await readBody(request);
  if (!idToken || !isE164(phone)) return json(400, { error: 'bad-request' });
  if (!await allow(env, await ipBucket(request, 'link'), 60)) return json(429, { error: 'too-many-requests' });

  const r = await authRest(env, 'lookup', { idToken });
  const user = r.data?.users?.[0];
  if (!r.ok || !user) return json(401, { error: 'unauthenticated' });

  // بريد لم يُؤكَّد بعد: لا يفيد إلا إذا أصبح بريد الحساب نفسه، لأن الدخول يطابق uid
  const email = String(pendingEmail || user.email || '').toLowerCase();
  if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email) || isPhoneAuthEmail(email)) return json(400, { error: 'bad-email' });

  const hash = await phoneHash(phone);
  const status = await reservePhone(env, idToken, hash, user.localId);
  if (status === 403) return json(409, { error: 'already-in-use' });
  if (status !== 200) { console.error('phone-link: firestore', status); return json(502, { error: 'unavailable' }); }

  await env.DB.prepare(`
    INSERT INTO phone_links (phone_hash, uid, email, updated_at) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT (phone_hash) DO UPDATE SET uid = ?2, email = ?3, updated_at = ?4`)
    .bind(hash, user.localId, email, Date.now()).run();
  return json(200, { ok: true });
}
