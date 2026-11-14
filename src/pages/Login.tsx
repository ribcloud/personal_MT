import React, { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { Card, Button } from '../components/ui';
import { WalletIcon, AlertCircle } from 'lucide-react';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    // In demo environment if Firebase is not completely set up, 
    // it will throw offline or invalid API key error.
    try {
      setLoading(true);
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err: any) {
      if (err.message?.includes('auth/invalid-api-key') || err.message?.includes('demoproces') || (import.meta as any).env?.VITE_FIREBASE_API_KEY === 'demo') {
        setError('Configure VITE_FIREBASE_API_KEY nas variáveis de ambiente para iniciar sessão.');
      } else {
        setError('Não foi possível iniciar sessão. Verifique o e-mail e a palavra-passe.');
      }
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-8 shadow-2xl">
        <div className="flex flex-col flex-wrap items-center justify-center mb-8 gap-3">
          <div className="bg-surface-variant p-4 rounded-full">
            <WalletIcon className="w-10 h-10 text-primary drop-shadow-[0_0_15px_rgba(126,63,242,0.8)]" />
          </div>
          <h1 className="text-3xl font-display font-bold text-center">Gestor Financeiro</h1>
          <p className="text-text-muted text-center text-sm">Entre para sincronizar os dados da sua aplicação Android</p>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-error/10 border border-error/20 rounded-lg flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-error shrink-0 mt-0.5" />
            <p className="text-error text-sm">{error}</p>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-5">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary" htmlFor="email">E-mail</label>
            <input 
              id="email"
              type="email" 
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors"
              placeholder="o.seu@email.com"
              required
            />
          </div>
          
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary" htmlFor="password">Palavra-passe</label>
            <input 
              id="password"
              type="password" 
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors"
              placeholder="••••••••"
              required
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full py-3 mt-4 text-base font-semibold">
            {loading ? 'A autenticar...' : 'Entrar'}
          </Button>
          
          <p className="text-center text-xs text-text-muted mt-6">
            Ligação segura através do Firebase Auth
          </p>
        </form>
      </Card>
    </div>
  );
}
