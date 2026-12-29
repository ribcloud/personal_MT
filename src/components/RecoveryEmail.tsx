import { useState } from 'react';
import { verifyBeforeUpdateEmail } from 'firebase/auth';
import { auth } from '../lib/firebase';

export function RecoveryEmail() {
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  return <form className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3" onSubmit={async event => {
    event.preventDefault();
    if (!auth.currentUser || busy) return;
    if (email.toLowerCase().endsWith('@familia.financasmt.app')) return setNotice('Indique o seu e-mail pessoal.');
    setBusy(true);
    try {
      await verifyBeforeUpdateEmail(auth.currentUser, email.trim());
      setNotice('Confirme o link recebido e volte a entrar com o e-mail.');
    } catch {
      setNotice('Volte a iniciar sessão e confirme se o endereço está disponível.');
    } finally { setBusy(false); }
  }}>
    <h2 className="font-semibold">Recuperar acesso</h2>
    <p className="text-sm text-text-muted">Após confirmar o link, use o e-mail para entrar e recuperar a palavra-passe. O nome de utilizador deixa de servir para entrar.</p>
    <input className="bg-surface-variant border border-border-subtle p-3 rounded-xl w-full" aria-label="E-mail pessoal" placeholder="E-mail pessoal" type="email" required value={email} onChange={e=>setEmail(e.target.value)} />
    <button disabled={busy} className="text-accent font-semibold">{busy ? 'A enviar…' : 'Enviar confirmação'}</button>
    <p role="status">{notice}</p>
  </form>;
}
