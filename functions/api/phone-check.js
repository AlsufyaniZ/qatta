// POST { phone } → { taken } : يُستخدم قبل إنشاء الحساب، ولا يكشف البريد أو صاحب الرقم
import { json, readBody, isE164, phoneHash, allow, ipBucket } from '../../server/phone.js';

export async function onRequestPost({ request, env }) {
  const { phone } = await readBody(request);
  if (!isE164(phone)) return json(400, { error: 'bad-request' });
  if (!await allow(env, await ipBucket(request, 'check'), 20)) return json(429, { error: 'too-many-requests' });
  const row = await env.DB.prepare('SELECT 1 AS x FROM phone_links WHERE phone_hash = ?').bind(await phoneHash(phone)).first();
  return json(200, { taken: Boolean(row) });
}
