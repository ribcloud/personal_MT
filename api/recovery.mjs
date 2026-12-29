import { database, identity, project, post, runtimeToken } from './_lib/platform.mjs';
export default async function recovery(req, res) {
  res.setHeader('Cache-Control','private, no-store');
  const deny = status => res.status(status).json({ok:false});
  if (req.method !== 'POST') return deny(405);
  const token = req.headers.authorization?.match(/^Bearer ([\w.-]+)$/)?.[1];
  const uid = req.body?.uid;
  if (!token || typeof uid !== 'string' || !/^[\w-]{1,128}$/.test(uid)) return deny(400);
  let step = 'authorization';
  try {
    // RTDB checks the signed token, recent login, operator grant, target and cooldown.
    const by = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub;
    const permission = await fetch(database+'/platform/resetRequests/'+uid+'.json?auth='+encodeURIComponent(token), {
      method:'PUT', redirect:'error', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({by, at:{'.sv':'timestamp'}})
    });
    if (!permission.ok) return deny(403);
    step = 'exchange';
    const access_token = await runtimeToken(req);
    step = 'lookup';
    const {users} = await post(identity+'projects/'+project+'/accounts:lookup',{localId:[uid]},access_token);
    const target = users?.[0];
    if (!target?.email || target.disabled || target.localId !== uid) return deny(403);
    step = 'link';
    const {oobLink} = await post(identity+'accounts:sendOobCode', {
      targetProjectId:project, email:target.email, requestType:'PASSWORD_RESET',returnOobLink:true
    },access_token);
    if (new URL(oobLink).origin !== 'https://'+project+'.firebaseapp.com') return deny(502);
    return res.status(200).json({link:oobLink});
  } catch (err) {
    console.error('Recovery failed', step, /^\d{3}$/.test(err.message) ? err.message : 'invalid response');
    return deny(502);
  }
}
