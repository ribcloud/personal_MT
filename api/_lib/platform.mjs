// Only the dedicated staging deployment can exchange its runtime identity.
export const project = 'financas-mt-staging';
export const database = 'https://financas-mt-staging-default-rtdb.europe-west1.firebasedatabase.app';
export const identity = 'https://identitytoolkit.googleapis.com/v1/';
export async function post(url, data, token) {
  const response = await fetch(url, {
    method: 'POST', redirect: 'error',
    headers: {'Content-Type':'application/json', ...(token && {Authorization:'Bearer '+token})},
    body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(String(response.status));
  return result;
}
export async function runtimeToken(req) {
    const {access_token} = await post('https://sts.googleapis.com/v1/token', {
      grantType:'urn:ietf:params:oauth:grant-type:token-exchange',
      audience:'//iam.googleapis.com/projects/553408042854/locations/global/workloadIdentityPools/mt-support/providers/vercel',
      scope:'https://www.googleapis.com/auth/cloud-platform',
      requestedTokenType:'urn:ietf:params:oauth:token-type:access_token',
      subjectTokenType:'urn:ietf:params:oauth:token-type:jwt',
      subjectToken:req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN
    });
    return access_token;
}
