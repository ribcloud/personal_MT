import { PasswordField } from '../components/PasswordField';
import { useEffect, useState } from 'react';
import { initializeApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, signOut, sendEmailVerification, sendPasswordResetEmail } from 'firebase/auth';
import { getDatabase, ref, get, onValue, set, serverTimestamp } from 'firebase/database';
import { firebaseConfig, configureAppCheck } from '../lib/firebase';

const app = initializeApp(firebaseConfig, 'platform');
configureAppCheck(app);
const auth = initializeAuth(app, { persistence: inMemoryPersistence });
const db = getDatabase(app);
type Entry = { profileId: string; username: string; familyId: string; role: string; active: boolean };
type Kind = 'families' | 'accounts';
type Holds = Partial<Record<Kind, Record<string, {at:number; by:string}>>>;

export default function SuperAdmin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [uid, setUid] = useState('');
  const [entries, setEntries] = useState<Record<string,Entry>>({});
  const [names, setNames] = useState<Record<string,string>>({});
  const [holds, setHolds] = useState<Holds>({});
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const [recovery,setRecovery] = useState<{name:string; link:string} | null>(null);
  useEffect(() => {
    if (!recovery) return;
    const timer = window.setTimeout(()=>setRecovery(null), 120000);
    return ()=>window.clearTimeout(timer);
  }, [recovery]);

  async function removeAccount(key:string, entry:Entry) {
    const user = auth.currentUser;
    if (!user || key === user.uid || entry.role !== 'member') return;
    const typed = window.prompt(
      'Eliminar permanentemente @' + entry.username + ' da família ' +
      (names[entry.familyId] || entry.familyId) + '?\n\nO acesso será apagado e o perfil ficará anonimizado. Os registos financeiros serão mantidos. Esta ação é irreversível.\n\nEscreva ' +
      entry.username + ' para confirmar.'
    );
    if (typed === null) return;
    if (typed.trim() !== entry.username) {
      setNotice('O nome não corresponde. A conta foi mantida.');
      return;
    }
    setRecovery(null); setBusy(true); setNotice('');
    try {
      const response = await fetch('/api/delete-user', {
        method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+await user.getIdToken()},
        body:JSON.stringify({uid:key,username:entry.username,familyId:entry.familyId,profileId:entry.profileId})
      });
      if (response.status===403) {
        setNotice('Pedido recusado. Volte a entrar no painel e confirme que a conta pertence a um membro.');
        return;
      }
      if (!response.ok || (await response.json()).ok !== true) throw Error();
      setNotice('Conta eliminada. Os registos financeiros foram preservados.');
    } catch {
      setNotice('Não foi possível confirmar a conclusão. Atualize o painel. Se a conta ainda aparecer, volte a entrar e repita a eliminação.');
    } finally { setBusy(false); }
  }

  async function recover(key:string, name:string) {
    const user = auth.currentUser;
    if (!user || !confirm('Confirmou a identidade de @'+name+' por um canal de confiança? Quem receber o link poderá mudar a senha e entrar na conta.')) return;
    setRecovery(null); setBusy(true); setNotice('');
    try {
      const response = await fetch('/api/recovery', {
        method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+await user.getIdToken()},
        body:JSON.stringify({uid:key})
      });
      if (response.status===403) {
        setNotice('Confirme se a conta está ativa. Aguarde um minuto entre pedidos e volte a entrar se iniciou sessão há mais de cinco minutos.');
        return;
      }
      if (!response.ok) throw Error();
      const {link} = await response.json();
      if (auth.currentUser===user && link) setRecovery({name,link});
    } catch { setNotice('Não foi possível gerar o link. Tente novamente mais tarde.'); }
    finally { setBusy(false); }
  }

  function exit(message = '') {
    setRecovery(null); setUid(''); setEntries({}); setNames({}); setHolds({}); setQuery('');
    setLoaded(false); setNotice(message); void signOut(auth);
  }
  useEffect(() => {
    if (!uid) return;
    let live = true;
    const denied = () => { if (live) exit('Sessão terminada. Confirme a autorização da conta.'); };
    const stop = onValue(ref(db,'userIndex'), snap => {
      const list = (snap.val() || {}) as Record<string,Entry>;
      setEntries(list);
      const ids = [...new Set(Object.values(list).map(x => x.familyId))];
      void Promise.all(ids.map(async id => {
        const value = (await get(ref(db, 'families/'+id+'/meta/name'))).val();
        return [id, typeof value === 'string' ? value : id];
      })).then(rows => { if (live) setNames(Object.fromEntries(rows)); }).catch(denied);
    }, denied);
    const stopHolds = onValue(ref(db,'platform/holds'), snap => {
      setHolds(snap.val() || {}); setLoaded(true);
    }, denied);
    return () => { live = false; stop(); stopHolds(); };
  }, [uid]);

  async function login(reset: boolean) {
    setBusy(true); setNotice('');
    try {
      if (reset) {
        await sendPasswordResetEmail(auth,email.trim());
        setNotice('Se a conta existir, receberá um link por e-mail.');
        return;
      }
      const {user} = await signInWithEmailAndPassword(auth,email.trim(),password);
      const grant = await get(ref(db,'platform/operators/'+user.uid));
      if (!user.email || grant.val() !== user.email) return exit('Conta sem acesso ao painel.');
      if (!user.emailVerified) {
        await sendEmailVerification(user);
        return exit('Confirme o e-mail enviado e volte a entrar.');
      }
      setUid(user.uid);
    } catch { exit('Não foi possível entrar ou enviar o pedido. Verifique o e-mail e tente novamente.'); }
    finally { setPassword(''); setBusy(false); }
  }
  async function toggle(kind: Kind,id: string,label: string) {
    const paused = !!holds[kind]?.[id];
    if (!confirm((paused ? 'Reativar ' : 'Suspender ') + label + '?' +
        (kind === 'families' ? ' A alteração afeta todos os membros desta família.' : ''))) return;
    setBusy(true); setNotice('');
    try {
      await set(ref(db,'platform/holds/'+kind+'/'+id), paused ? null : { by: uid, at: serverTimestamp() });
      setNotice('Acesso atualizado.');
    } catch { setNotice('Não foi possível alterar o acesso.'); }
    finally { setBusy(false); }
  }
  const users = Object.entries(entries);
  const ids = [...new Set(users.map(([,u])=>u.familyId))];
  const field = 'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-900';
  const action = (kind:Kind,id:string,label:string) => <button className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-[#913622] disabled:opacity-50" disabled={busy || !loaded} onClick={()=>void toggle(kind,id,label)}>{holds[kind]?.[id] ? 'Reativar' : 'Suspender'}</button>;
  const message = <p role="status" className="text-sm text-[#923620]">{notice}</p>;
  if (!uid) return <main className="min-h-screen grid place-items-center bg-[#faf6f1] p-5 text-stone-900">
    <form className="w-full max-w-md space-y-5 rounded-3xl border border-stone-200 bg-white p-8 shadow-sm" onSubmit={e=>{e.preventDefault(); void login(false);}}>
      <p className="text-xs font-bold tracking-widest text-[#923620]">FINANÇAS MT</p>
      <h1 className="text-3xl font-bold">Administração</h1>
      <label className="block">E-mail<input className={field} type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
      <div><label htmlFor="operator-password">Palavra-passe</label><PasswordField id="operator-password" className={field} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required /></div>
      {message}
      <button disabled={busy} className="w-full rounded-xl bg-[#923620] p-3 font-bold text-white">Entrar no painel</button>
      <button className="text-sm underline" disabled={busy || !email.trim()} type="button" onClick={()=>void login(true)}>Definir ou recuperar palavra-passe</button>
    </form></main>;
  return <main className="min-h-screen bg-[#faf6f1] text-stone-900 p-4 md:p-10">
    <div className="max-w-5xl mx-auto space-y-6">
      <header className="flex justify-between items-center gap-3"><div><p className="text-xs font-bold tracking-widest text-[#923620]">FINANÇAS MT · ADMINISTRAÇÃO</p><h1 className="text-3xl font-bold mt-2">Famílias e contas</h1></div><button onClick={()=>exit()} className="underline">Sair</button></header>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[['Famílias',ids.length],['Contas',users.length],['Famílias suspensas',ids.filter(id=>holds.families?.[id]).length],['Contas suspensas',users.filter(([id])=>holds.accounts?.[id]).length]].map(([label,total])=><div className="rounded-2xl border border-stone-200 bg-white p-4" key={label}><p className="text-sm text-stone-600">{label}</p><strong className="text-3xl">{total}</strong></div>)}</div>
      <input className={field} placeholder="Pesquisar família ou utilizador" aria-label="Pesquisar" value={query} onChange={e=>setQuery(e.target.value)}/>
      {message}
      {recovery && <div className="dialog-layer fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
        <section role="dialog" aria-modal="true" aria-label="Repor senha" className="max-w-md w-full rounded-2xl bg-white p-5 space-y-4">
          <h2 className="font-bold">Repor senha de @{recovery.name}</h2>
          <p>Envie este link de uso único em privado ao titular. Qualquer pessoa com o link pode escolher uma nova senha.</p>
          <input readOnly aria-label="Link de recuperação" className={field} value={recovery.link} onFocus={e=>e.target.select()}/>
          <div className="flex justify-between"><button className="font-bold" onClick={async e=>{
            const button=e.currentTarget;
            try { await navigator.clipboard.writeText(recovery.link); button.textContent='Copiado'; }
            catch { button.textContent='Selecione e copie o texto acima'; }
          }}>Copiar link</button><button onClick={()=>setRecovery(null)}>Fechar</button></div>
        </section>
      </div>}
      {ids.length===0 && <p>{loaded ? 'Ainda não há famílias.' : 'A carregar…'}</p>}
      {ids.map(id=>{
        const group=users.filter(([,u])=>u.familyId===id);
        const name=names[id] || id;
        if (![name,...group.map(([,u])=>u.username)].join(' ').toLowerCase().includes(query.trim().toLowerCase())) return null;
        return <section key={id} className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
          <header className="flex items-center justify-between gap-3 bg-stone-100 p-4"><div className="min-w-0"><h2 className="font-bold text-xl break-all">{name}</h2><p className="text-xs break-all">{holds.families?.[id] ? 'Suspensa' : 'Ativa'} · {id}</p></div>{action('families',id,name)}</header>
          {group.map(([key,u])=><div key={key} className="flex justify-between items-center gap-3 border-t border-stone-100 p-4"><div className="min-w-0"><strong className="break-all">@{u.username}</strong><p className="text-sm text-stone-600">{u.role==='admin'?'Administrador':'Membro'} · {holds.accounts?.[key]?'Conta suspensa':!u.active?'Perfil inativo':holds.families?.[id]?'Família suspensa':'Ativo'}</p></div><div className="flex flex-wrap justify-end gap-2"><button className="text-sm font-semibold text-[#913622] disabled:opacity-50" disabled={busy || !loaded || !u.active || !!holds.accounts?.[key] || !!holds.families?.[id]} onClick={()=>void recover(key,u.username)}>Repor senha</button>{action('accounts',key,'@'+u.username)}
            {u.role==='member' && key!==uid && <button type="button"
              className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-800 disabled:opacity-50"
              disabled={busy || !loaded} onClick={()=>void removeAccount(key,u)}>
              Eliminar permanentemente
            </button>}
          </div></div>)}
        </section>;
      })}
    </div>
  </main>;
}
