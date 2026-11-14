import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { Card, Button } from '../components/ui';
import { AlertCircle, CheckCircle2, WalletIcon } from 'lucide-react';

type Mode = 'login' | 'signup' | 'reset';

function authErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/invalid-api-key':
      return 'A configuração do Firebase está incompleta. Contacte o administrador.';
    case 'auth/operation-not-allowed':
      return 'O início de sessão por e-mail não está ativo no Firebase. Ative o provedor Email/Password no console.';
    case 'auth/email-already-in-use':
      return 'Já existe uma conta com este e-mail. Experimente iniciar sessão ou recuperar a palavra-passe.';
    case 'auth/invalid-email':
      return 'O endereço de e-mail não é válido.';
    case 'auth/weak-password':
      return 'A palavra-passe deve ter pelo menos 6 caracteres.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'E-mail ou palavra-passe incorretos.';
    case 'auth/too-many-requests':
      return 'Demasiadas tentativas. Aguarde alguns minutos e tente novamente.';
    case 'auth/network-request-failed':
      return 'Falha de rede. Verifique a ligação à Internet.';
    default:
      return 'Não foi possível concluir a operação. Tente novamente.';
  }
}

export default function Login() {
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const changeMode = (next: Mode) => {
    setMode(next);
    setError('');
    setMessage('');
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        return;
      }

      if (mode === 'signup') {
        if (name.trim().length < 2) {
          throw new Error('Indique o seu nome.');
        }
        if (password.length < 6) {
          throw new Error('A palavra-passe deve ter pelo menos 6 caracteres.');
        }
        if (password !== confirmPassword) {
          throw new Error('As palavras-passe não coincidem.');
        }

        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(credential.user, { displayName: name.trim() });

        // Verification is optional for using the app, but it proves ownership of
        // the e-mail and is required by some Firebase project configurations.
        try {
          await sendEmailVerification(credential.user);
        } catch (verificationError) {
          console.warn('Could not send the verification e-mail:', verificationError);
        }
        return;
      }

      await sendPasswordResetEmail(auth, email.trim());
      setMessage(
        'Se existir uma conta com este e-mail, receberá um link para redefinir a palavra-passe. Verifique também a pasta de spam.'
      );
    } catch (err) {
      if (err instanceof Error && !('code' in err)) {
        setError(err.message);
      } else {
        setError(authErrorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const title =
    mode === 'login' ? 'Gestor Financeiro' : mode === 'signup' ? 'Criar conta' : 'Recuperar palavra-passe';
  const subtitle =
    mode === 'login'
      ? 'Entre para sincronizar os dados da sua aplicação Android'
      : mode === 'signup'
        ? 'Cada pessoa deve ter a sua própria conta. Os dados ficam isolados por conta.'
        : 'Enviaremos um link seguro para o e-mail indicado.';

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-8 shadow-2xl">
        <div className="flex flex-col flex-wrap items-center justify-center mb-8 gap-3">
          <div className="bg-surface-variant p-4 rounded-full">
            <WalletIcon className="w-10 h-10 text-primary drop-shadow-[0_0_15px_rgba(126,63,242,0.8)]" />
          </div>
          <h1 className="text-3xl font-display font-bold text-center">{title}</h1>
          <p className="text-text-muted text-center text-sm">{subtitle}</p>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-error/10 border border-error/20 rounded-lg flex items-start gap-3" role="alert">
            <AlertCircle className="w-5 h-5 text-error shrink-0 mt-0.5" />
            <p className="text-error text-sm">{error}</p>
          </div>
        )}

        {message && (
          <div className="mb-6 p-4 bg-success/10 border border-success/20 rounded-lg flex items-start gap-3" role="status">
            <CheckCircle2 className="w-5 h-5 text-success shrink-0 mt-0.5" />
            <p className="text-success text-sm">{message}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-text-secondary" htmlFor="name">Nome completo</label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors"
                placeholder="O seu nome"
                autoComplete="name"
                required
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary" htmlFor="email">E-mail</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors"
              placeholder="o.seu@email.com"
              autoComplete="email"
              required
            />
          </div>

          {mode !== 'reset' && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-text-secondary" htmlFor="password">Palavra-passe</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors"
                placeholder="••••••••"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={mode === 'signup' ? 6 : undefined}
                required
              />
            </div>
          )}

          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-text-secondary" htmlFor="confirm-password">Confirmar palavra-passe</label>
              <input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors"
                placeholder="••••••••"
                autoComplete="new-password"
                minLength={6}
                required
              />
            </div>
          )}

          <Button type="submit" disabled={loading} className="w-full py-3 mt-4 text-base font-semibold">
            {loading
              ? 'A processar...'
              : mode === 'login'
                ? 'Entrar'
                : mode === 'signup'
                  ? 'Criar conta'
                  : 'Enviar link de recuperação'}
          </Button>

          <div className="space-y-2 pt-2 text-center text-xs">
            {mode === 'login' && (
              <>
                <button
                  type="button"
                  onClick={() => changeMode('reset')}
                  className="text-primary hover:text-primary/80 transition-colors"
                >
                  Esqueci-me da palavra-passe
                </button>
                <p className="text-text-muted">
                  Ainda não tem conta?{' '}
                  <button
                    type="button"
                    onClick={() => changeMode('signup')}
                    className="text-primary hover:text-primary/80 transition-colors font-medium"
                  >
                    Criar conta
                  </button>
                </p>
              </>
            )}

            {mode === 'signup' && (
              <p className="text-text-muted">
                Já tem conta?{' '}
                <button
                  type="button"
                  onClick={() => changeMode('login')}
                  className="text-primary hover:text-primary/80 transition-colors font-medium"
                >
                  Entrar
                </button>
              </p>
            )}

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => changeMode('login')}
                className="text-primary hover:text-primary/80 transition-colors"
              >
                Voltar ao início de sessão
              </button>
            )}
          </div>

          <p className="text-center text-xs text-text-muted pt-2">
            Ligação segura através do Firebase Auth. Os dados de cada conta são privados.
          </p>
        </form>
      </Card>
    </div>
  );
}
