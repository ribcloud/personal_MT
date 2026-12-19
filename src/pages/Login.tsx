import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck, WalletIcon } from 'lucide-react';
import { Card, Button } from '../components/ui';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../contexts/AuthContext';
import {
  bootstrapFamily,
  familyExists,
  signInWithUsername,
  translateFamilyError,
} from '../lib/family-service';

type Mode = 'checking' | 'login' | 'setup' | 'error';

export default function Login() {
  const { accessError, clearAccessError } = useAuth();
  const [mode, setMode] = useState<Mode>('checking');
  const [checkError, setCheckError] = useState('');

  const [familyName, setFamilyName] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const checkFamily = async () => {
    setMode('checking');
    setCheckError('');
    try {
      const exists = await familyExists();
      setMode(exists ? 'login' : 'setup');
    } catch (err) {
      setCheckError(
        err instanceof Error
          ? err.message
          : 'Não foi possível verificar a configuração da família.'
      );
      setMode('error');
    }
  };

  useEffect(() => {
    void checkFamily();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    clearAccessError();

    if (mode === 'setup') {
      if (password.length < 6) {
        setError('A palavra-passe deve ter pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('As palavras-passe não coincidem.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'setup') {
        await bootstrapFamily({
          familyName: familyName || 'Família',
          name,
          username,
          password,
        });
      } else {
        await signInWithUsername(username, password);
      }
    } catch (err) {
      setError(translateFamilyError(err).message);
      if (mode === 'setup') {
        try {
          if (await familyExists()) setMode('login');
        } catch {
          /* keep setup mode and show the original error */
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const title = mode === 'setup' ? 'Configurar família' : 'Finanças MT';
  const subtitle =
    mode === 'setup'
      ? 'Ainda não existe nenhuma família. Crie a conta de administrador que vai gerir perfis, carteiras e visibilidade.'
      : 'Entre com o nome de utilizador e a palavra-passe atribuídos pelo administrador da família.';

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative">
      <div className="absolute top-4 right-4">
        <ThemeToggle compact surface />
      </div>
      <Card className="w-full max-w-md p-8 shadow-2xl">
        <div className="flex flex-col flex-wrap items-center justify-center mb-8 gap-3">
          <div className="bg-surface-variant p-4 rounded-full">
            <WalletIcon className="w-10 h-10 text-accent drop-shadow-[0_0_15px_rgba(147,44,23,0.8)]" />
          </div>
          <h1 className="text-3xl font-display font-bold text-center">{title}</h1>
          <p className="text-text-muted text-center text-sm">{subtitle}</p>
        </div>

        {mode === 'checking' && (
          <div className="flex flex-col items-center gap-3 py-8" role="status" aria-live="polite">
            <div className="w-8 h-8 rounded-full border-4 border-accent/30 border-t-accent animate-spin" />
            <p className="text-sm text-text-muted">A verificar a família...</p>
          </div>
        )}

        {mode === 'error' && (
          <div className="space-y-4">
            <div className="p-4 bg-error/10 border border-error/20 rounded-lg flex items-start gap-3" role="alert">
              <AlertCircle className="w-5 h-5 text-error-text shrink-0 mt-0.5" />
              <p className="text-error-text text-sm">{checkError || 'Falha ao contactar o servidor.'}</p>
            </div>
            <Button type="button" onClick={() => void checkFamily()} className="w-full">
              Tentar novamente
            </Button>
          </div>
        )}

        {(mode === 'login' || mode === 'setup') && (
          <>
            {(accessError || error) && (
              <div className="mb-6 p-4 bg-error/10 border border-error/20 rounded-lg flex items-start gap-3" role="alert">
                <AlertCircle className="w-5 h-5 text-error-text shrink-0 mt-0.5" />
                <p className="text-error-text text-sm">{error || accessError}</p>
              </div>
            )}

            {message && (
              <div className="mb-6 p-4 bg-success/10 border border-success/20 rounded-lg flex items-start gap-3" role="status">
                <CheckCircle2 className="w-5 h-5 text-success-text shrink-0 mt-0.5" />
                <p className="text-success-text text-sm">{message}</p>
              </div>
            )}

            <form onSubmit={submit} className="space-y-5">
              {mode === 'setup' && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary" htmlFor="family-name">
                    Nome da família
                  </label>
                  <input
                    id="family-name"
                    type="text"
                    value={familyName}
                    onChange={(e) => setFamilyName(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                    placeholder="Ex: Família Silva"
                    autoComplete="organization"
                    required
                  />
                </div>
              )}

              {mode === 'setup' && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary" htmlFor="name">
                    O seu nome (administrador)
                  </label>
                  <input
                    id="name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                    placeholder="Ex: João Silva"
                    autoComplete="name"
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="username">
                  Nome de utilizador
                </label>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder="ex: joao.silva"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                />
                <p className="text-xs text-text-muted">
                  Letras, números, ponto, hífen ou underscore (3 a 24 caracteres).
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="password">
                  Palavra-passe
                </label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
                  placeholder="••••••••"
                  autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                  minLength={mode === 'setup' ? 6 : undefined}
                  required
                />
              </div>

              {mode === 'setup' && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-text-secondary" htmlFor="confirm-password">
                    Confirmar palavra-passe
                  </label>
                  <input
                    id="confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-3 text-text-base placeholder:text-text-muted focus:outline-none focus:border-accent transition-colors"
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
                  : mode === 'setup'
                    ? 'Criar família e entrar'
                    : 'Entrar'}
              </Button>

              <div className="flex items-start gap-2 text-xs text-text-muted pt-1">
                <ShieldCheck className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <p>
                  O administrador cria os perfis e atribui utilizador e palavra-passe. Não há
                  registo público nem recuperação por e-mail; se perder o acesso, o administrador
                  reemite novas credenciais.
                </p>
              </div>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}
