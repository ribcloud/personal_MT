// Only the dedicated staging deployment can exchange its runtime identity.
const project = 'financas-mt-staging';
const database = 'https://financas-mt-staging-default-rtdb.europe-west1.firebasedatabase.app';
const identity = 'https://identitytoolkit.googleapis.com/v1/';
async function post(url, data, token) {
  const response = await fetch(url, {
    method: 'POST', redirect: 'error',
    headers: {'Content-Type':'application/json', ...(token && {Authorization:'Bearer '+token})},
    body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(String(response.status));
  return result;
}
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
    const {access_token} = await post('https://sts.googleapis.com/v1/token', {
      grantType:'urn:ietf:params:oauth:grant-type:token-exchange',
      audience:'//iam.googleapis.com/projects/553408042854/locations/global/workloadIdentityPools/mt-support/providers/vercel',
      scope:'https://www.googleapis.com/auth/cloud-platform',
      requestedTokenType:'urn:ietf:params:oauth:token-type:access_token',
      subjectTokenType:'urn:ietf:params:oauth:token-type:jwt',
      subjectToken:req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN
    });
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
