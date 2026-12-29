import { database, identity, project, runtimeToken } from './_lib/platform.mjs';

const validKey = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);

export default async function removeUser(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const deny = code => res.status(code).json({ok:false});
  if (req.method !== 'POST') return deny(405);
  const token = req.headers.authorization?.match(/^Bearer ([\w.-]+)$/)?.[1];
  const { uid, username, familyId, profileId } = req.body || {};
  if (!token || ![uid, familyId, profileId].every(validKey) ||
      typeof username !== 'string' || !username || username.length > 128) return deny(400);

  // The signed token is checked by RTDB rules against the operator grant, recent
  // login, exact member identity and family owner. Never trust client claims.
  const patch = async body => (await fetch(database+'/.json?auth='+encodeURIComponent(token), {
    method:'PATCH', redirect:'error', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body)
  })).ok;
  let locked = false;
  try {
    const by = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub;
    if (!validKey(by) || uid === by) return deny(403);
    const stamp = { by, at:{'.sv':'timestamp'} };
    const hold = 'platform/holds/accounts/'+uid;
    const audit = 'platform/removals/'+uid;
    locked = await patch({[hold]:stamp, [audit]:{...stamp,username,familyId,profileId}});
    if (!locked) return deny(403);

    // Stop access before deleting credentials. Retrying after a partial failure
    // is safe even when the Auth record is already gone.
    const access = await runtimeToken(req);
    const response = await fetch(identity+'projects/'+project+'/accounts:delete', {
      method:'POST', redirect:'error', body:JSON.stringify({localId:uid}),
      headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'}
    });
    if (!response.ok && (await response.json()).error?.message !== 'USER_NOT_FOUND') return deny(503);
    const family = 'families/'+familyId;
    const done = await patch({
      ['userIndex/'+uid]:null,
      [family+'/members/'+uid]:null,
      [family+'/visibility/'+profileId]:null,
      [family+'/profiles/'+profileId]:{
        name:'Utilizador eliminado', role:'member', active:false, deleted:true,
        deletedAt:{'.sv':'timestamp'}, removedUid:uid
      },
      [hold]:null,
      [audit]:stamp
    });
    return done ? res.status(200).json({ok:true}) : deny(503);
  } catch {
    return deny(locked ? 503 : 400);
  }
}
