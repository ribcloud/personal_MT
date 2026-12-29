import test from 'node:test';
import assert from 'node:assert/strict';
import recover from '../api/recovery.mjs';

function response() {
  return {
    setHeader(key, value) { this[key] = value },
    status(code) { this.code = code; return this },
    json(body) { this.body = body }
  };
}
const token = 'header.'+Buffer.from('{"sub":"operator"}').toString('base64url')+'.signature';
const request = {method:'POST', headers:{authorization:'Bearer '+token}, body:{uid:'member'}};

test('Recusa pedidos sem credencial e identificadores inválidos', async t=>{
  const fetch = t.mock.method(globalThis,'fetch',()=>{throw Error()});
  for (const req of [{...request,headers:{}},{...request,body:{uid:'a/b'}}]) {
    const res = response();
    await recover(req,res);
    assert.equal(res.code,400);
  }
  assert.equal(fetch.mock.callCount(),0);
});
test('Sem autorização do Firebase não pede credenciais de servidor', async t=>{
  const fetch = t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:403}));
  const res = response();
  await recover(request,res);
  assert.equal(res.code,403);
  assert.equal(fetch.mock.callCount(),1);
});
test('Usa o e-mail da conta consultada pelo UID e impede cache do link', async t=>{
  const link='https://financas-mt-staging.firebaseapp.com/__/auth/action';
  const data=[{}, {access_token:'temporary'}, {users:[{localId:'member',email:'member@example.org'}]}, {oobLink:link}];
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(data.shift()));
  const res=response();
  await recover({...request,body:{uid:'member',email:'ignored@example.org'}},res);
  assert.equal(res.code,200);
  assert.equal(res.body.link,link);
  assert.match(res['Cache-Control'],/no-store/);
  const body=JSON.parse(fetch.mock.calls[3].arguments[1].body);
  assert.equal(body.email,'member@example.org');
  assert.equal(body.returnOobLink,true);
  assert.equal(body.requestType,'PASSWORD_RESET');
});
