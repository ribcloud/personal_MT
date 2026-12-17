import React, { useEffect, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  History,
  LogOut,
  MailCheck,
  ShieldCheck,
  Upload,
  UserCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Card, Button } from '../components/ui';
import { auth } from '../lib/firebase';
import {
  exportUserData,
  filterUserDataByProfile,
  getLegacyProfiles,
  importUserData,
  resetDatabase,
  type LegacyProfile,
} from '../lib/api';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

export default function Account() {
  const { currentUser, activeProfile, updateAccountName } = useAuth();
  const [name, setName] = useState(activeProfile?.name ?? '');
  const [nameLoading, setNameLoading] = useState(false);
  const [nameMessage, setNameMessage] = useState('');
  const [nameError, setNameError] = useState('');

  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityMessage, setSecurityMessage] = useState('');
  const [securityError, setSecurityError] = useState('');
  const [verified, setVerified] = useState(currentUser?.emailVerified ?? false);

  const [dataLoading, setDataLoading] = useState(false);
  const [dataMessage, setDataMessage] = useState('');
  const [dataError, setDataError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [legacyProfiles, setLegacyProfiles] = useState<LegacyProfile[]>([]);
  const [legacyProfileId, setLegacyProfileId] = useState('__none__');
  const [migrationLoading, setMigrationLoading] = useState(false);
  const [migrationMessage, setMigrationMessage] = useState('');
  const [migrationError, setMigrationError] = useState('');

  const [isResetOpen, setIsResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmation, setResetConfirmation] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');

  const email = currentUser?.email ?? '';

  useEffect(() => {
    if (!currentUser) {
      setLegacyProfiles([]);
      return;
    }

    let cancelled = false;
    void getLegacyProfiles(currentUser.uid)
      .then((profiles) => {
        if (cancelled) return;
        setLegacyProfiles(profiles);
        if (profiles.length > 0) setLegacyProfileId(profiles[0].id);
      })
      .catch((error) => {
        // A missing/denied legacy node is not fatal; new accounts won't have it.
        console.warn('Could not read legacy profiles:', error);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser]);
  const initials = (activeProfile?.name || email || 'U')
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError('');
    setNameMessage('');
    setNameLoading(true);
    try {
      await updateAccountName(name);
      setNameMessage('Nome atualizado com sucesso.');
    } catch (error) {
      setNameError(errorMessage(error));
    } finally {
      setNameLoading(false);
    }
  };

  const handleSendVerification = async () => {
    setSecurityError('');
    setSecurityMessage('');
    setSecurityLoading(true);
    try {
      if (!auth.currentUser) throw new Error('Sessão expirada. Inicie sessão novamente.');
      await sendEmailVerification(auth.currentUser);
      setSecurityMessage('E-mail de verificação enviado. Verifique a caixa de entrada e o spam.');
    } catch (error) {
      setSecurityError(errorMessage(error));
    } finally {
      setSecurityLoading(false);
    }
  };

  const handleRefreshVerification = async () => {
    setSecurityError('');
    setSecurityMessage('');
    setSecurityLoading(true);
    try {
      if (!auth.currentUser) throw new Error('Sessão expirada. Inicie sessão novamente.');
      await auth.currentUser.reload();
      const isVerified = auth.currentUser.emailVerified;
      setVerified(isVerified);
      setSecurityMessage(isVerified ? 'E-mail verificado.' : 'O e-mail ainda não está verificado.');
    } catch (error) {
      setSecurityError(errorMessage(error));
    } finally {
      setSecurityLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    setSecurityError('');
    setSecurityMessage('');
    if (!email) {
      setSecurityError('A conta não tem um e-mail associado.');
      return;
    }
    setSecurityLoading(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setSecurityMessage('Link de recuperação enviado para ' + email + '.');
    } catch (error) {
      setSecurityError(errorMessage(error));
    } finally {
      setSecurityLoading(false);
    }
  };

  const handleExport = async () => {
    setDataError('');
    setDataMessage('');
    if (!currentUser) return;
    setDataLoading(true);
    try {
      const data = await exportUserData(currentUser.uid);
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `financas-mt-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setDataMessage('Backup exportado. O ficheiro não inclui PINs nem perfis antigos.');
    } catch (error) {
      setDataError(errorMessage(error));
    } finally {
      setDataLoading(false);
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !currentUser) return;

    if (!window.confirm(
      'Importar este ficheiro para a conta atual? Os registos são combinados por id; os do ficheiro prevalecem em caso de duplicado.'
    )) {
      return;
    }

    setDataError('');
    setDataMessage('');
    setDataLoading(true);
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const imported = await importUserData(currentUser.uid, parsed, {
        rewriteProfileId: currentUser.uid,
      });
      setDataMessage(
        imported === 0
          ? 'O ficheiro não continha registos reconhecidos.'
          : `${imported} registo(s) importado(s) com sucesso.`
      );
    } catch (error) {
      setDataError('Não foi possível importar o ficheiro. ' + errorMessage(error));
    } finally {
      setDataLoading(false);
    }
  };

  const handleLegacyExport = async () => {
    setMigrationError('');
    setMigrationMessage('');
    if (!currentUser) return;

    setMigrationLoading(true);
    try {
      const selectedProfileId = legacyProfileId === '__none__' ? null : legacyProfileId;
      const allData = await exportUserData(currentUser.uid);
      const filtered = filterUserDataByProfile(allData, selectedProfileId);
      const count = Object.values(filtered.collections).reduce(
        (total, items) => total + (items?.length ?? 0),
        0
      );

      if (count === 0) {
        setMigrationMessage('Não foram encontrados registos para esta seleção.');
        return;
      }

      const selectedProfile = legacyProfiles.find((profile) => profile.id === selectedProfileId);
      const rawLabel =
        selectedProfileId === null
          ? 'geral'
          : selectedProfile?.nickname || selectedProfile?.name || selectedProfileId;
      const safeLabel =
        rawLabel
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'perfil';

      const blob = new Blob([JSON.stringify(filtered, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `financas-mt-migracao-${safeLabel}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setMigrationMessage(
        `${count} registo(s) exportado(s). Termine sessão, entre com a nova conta do titular e importe este ficheiro em "Importar dados".`
      );
    } catch (error) {
      setMigrationError(errorMessage(error));
    } finally {
      setMigrationLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');

    if (resetConfirmation !== 'APAGAR') {
      setResetError('Escreva APAGAR para confirmar.');
      return;
    }
    if (!currentUser?.email) {
      setResetError('A conta não tem um e-mail associado.');
      return;
    }

    setResetLoading(true);
    try {
      const credential = EmailAuthProvider.credential(currentUser.email, resetPassword);
      await reauthenticateWithCredential(currentUser, credential);
      await resetDatabase(currentUser.uid);
      setIsResetOpen(false);
      setResetPassword('');
      setResetConfirmation('');
      alert('Todos os dados desta conta foram apagados.');
      window.location.reload();
    } catch (error) {
      setResetError(
        'Não foi possível confirmar a operação. Verifique a palavra-passe. ' + errorMessage(error)
      );
    } finally {
      setResetLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-text-primary">Minha Conta</h1>
          <p className="text-sm text-text-muted mt-1">
            Cada pessoa usa a sua própria conta Firebase. Os dados financeiros ficam isolados por conta.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 self-start px-3 py-1.5 rounded-full bg-success/10 border border-success/20 text-success text-xs font-semibold">
          <ShieldCheck className="w-4 h-4" />
          Conta separada
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-primary text-white flex items-center justify-center text-2xl font-bold font-display">
              {initials}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-text-primary truncate">
                {activeProfile?.name || 'Utilizador'}
              </h2>
              <p className="text-sm text-text-muted truncate">{email || 'Sem e-mail associado'}</p>
              <p className="text-xs mt-1">
                {verified ? (
                  <span className="inline-flex items-center gap-1 text-success">
                    <CheckCircle2 className="w-3.5 h-3.5" /> E-mail verificado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-warning">
                    <MailCheck className="w-3.5 h-3.5" /> E-mail por verificar
                  </span>
                )}
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveName} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-text-secondary" htmlFor="account-name">
                Nome de exibição
              </label>
              <input
                id="account-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-primary transition-colors"
                placeholder="O seu nome"
                maxLength={80}
                required
              />
            </div>

            {nameError && <p className="text-sm text-error">{nameError}</p>}
            {nameMessage && <p className="text-sm text-success">{nameMessage}</p>}

            <Button type="submit" disabled={nameLoading || name.trim() === activeProfile?.name}>
              {nameLoading ? 'A guardar...' : 'Guardar nome'}
            </Button>
          </form>
        </Card>

        <Card className="p-6">
          <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
            <UserCircle className="w-5 h-5 text-primary" />
            Segurança da conta
          </h2>
          <p className="text-sm text-text-muted mt-2">
            A palavra-passe é gerida pelo Firebase Auth. Não existe PIN local: o login é a fronteira de segurança.
          </p>

          {securityError && <p className="mt-4 text-sm text-error">{securityError}</p>}
          {securityMessage && <p className="mt-4 text-sm text-success">{securityMessage}</p>}

          <div className="mt-5 space-y-2">
            <Button
              type="button"
              variant="secondary"
              className="w-full justify-start"
              onClick={handlePasswordReset}
              disabled={securityLoading}
            >
              <MailCheck className="w-4 h-4 mr-2" />
              Enviar link de recuperação
            </Button>

            {!verified && (
              <Button
                type="button"
                variant="secondary"
                className="w-full justify-start"
                onClick={handleSendVerification}
                disabled={securityLoading}
              >
                <MailCheck className="w-4 h-4 mr-2" />
                Enviar verificação de e-mail
              </Button>
            )}

            <Button
              type="button"
              variant="secondary"
              className="w-full justify-start"
              onClick={handleRefreshVerification}
              disabled={securityLoading}
            >
              <CheckCircle2 className="w-4 h-4 mr-2" />
              Atualizar estado de verificação
            </Button>

            <Button
              type="button"
              variant="secondary"
              className="w-full justify-start"
              onClick={handleLogout}
            >
              <LogOut className="w-4 h-4 mr-2" />
              Terminar sessão
            </Button>
          </div>
        </Card>
      </div>

      <Card className="p-6">
        <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
          <Download className="w-5 h-5 text-primary" />
          Backup e migração
        </h2>
        <p className="text-sm text-text-muted mt-2 max-w-3xl">
          Exporte os dados desta conta para JSON ou importe um backup. A importação combina registos por id
          (last-write-wins), não apaga dados existentes e normaliza o <code>profileId</code> para a conta atual.
        </p>

        {dataError && <p className="mt-4 text-sm text-error">{dataError}</p>}
        {dataMessage && <p className="mt-4 text-sm text-success">{dataMessage}</p>}

        <div className="mt-5 flex flex-col sm:flex-row gap-3">
          <Button type="button" onClick={handleExport} disabled={dataLoading}>
            <Download className="w-4 h-4 mr-2" />
            {dataLoading ? 'A processar...' : 'Exportar dados (JSON)'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={dataLoading}
          >
            <Upload className="w-4 h-4 mr-2" />
            Importar dados (JSON)
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportFile}
          />
        </div>
      </Card>

      {legacyProfiles.length > 0 && (
        <Card className="p-6 border-primary/20 bg-primary/5">
          <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
            <History className="w-5 h-5 text-primary" />
            Migrar dados da conta antiga
          </h2>
          <p className="text-sm text-text-muted mt-2 max-w-3xl">
            Esta conta ainda tem perfis antigos. Exporte os registos de um titular de cada vez, termine
            sessão e importe o ficheiro na nova conta dessa pessoa. Os registos com <code>profileId</code>{' '}
            nulo aparecem em <strong>Geral</strong> e devem ser importados uma única vez.
          </p>

          {migrationError && <p className="mt-4 text-sm text-error">{migrationError}</p>}
          {migrationMessage && <p className="mt-4 text-sm text-success">{migrationMessage}</p>}

          <div className="mt-5 flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1 space-y-1.5">
              <label className="text-sm font-medium text-text-secondary" htmlFor="legacy-profile">
                Titular a exportar
              </label>
              <select
                id="legacy-profile"
                value={legacyProfileId}
                onChange={(e) => setLegacyProfileId(e.target.value)}
                className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base focus:outline-none focus:border-primary transition-colors"
              >
                <option value="__none__">Geral (sem titular)</option>
                {legacyProfiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.nickname || profile.name || profile.id}
                    {profile.name && profile.nickname ? ` (${profile.name})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <Button type="button" onClick={handleLegacyExport} disabled={migrationLoading}>
              <Download className="w-4 h-4 mr-2" />
              {migrationLoading ? 'A exportar...' : 'Exportar titular'}
            </Button>
          </div>

          <p className="text-xs text-text-muted mt-4">
            O ficheiro não inclui PINs, perfis nem comandos do Android. A importação na conta nova
            reescreve o titular para essa conta.
          </p>
        </Card>
      )}

      <Card className="p-6 border-2 border-error/20 bg-error/5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-error flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              Zona de perigo
            </h2>
            <p className="text-sm text-text-muted mt-1 max-w-2xl">
              Apaga permanentemente todas as transações, carteiras, dívidas, objetivos, orçamentos e
              recorrências desta conta. A conta de login e o e-mail mantêm-se.
            </p>
          </div>
          <Button
            type="button"
            variant="danger"
            className="whitespace-nowrap"
            onClick={() => setIsResetOpen(true)}
          >
            Apagar todos os dados
          </Button>
        </div>
      </Card>

      {isResetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border-2 border-error/50 shadow-2xl">
            <div className="flex items-center gap-3 text-error mb-4">
              <AlertTriangle className="w-8 h-8" />
              <h2 className="text-xl font-display font-bold">Confirmar eliminação</h2>
            </div>
            <p className="text-sm text-text-muted mb-5">
              Esta ação é irreversível. Confirme a sua palavra-passe e escreva <strong>APAGAR</strong>.
            </p>

            {resetError && (
              <div className="mb-4 p-3 bg-error/10 border border-error/30 rounded-lg text-sm text-error">
                {resetError}
              </div>
            )}

            <form onSubmit={handleReset} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="reset-password">
                  Palavra-passe atual
                </label>
                <input
                  id="reset-password"
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-error transition-colors"
                  placeholder="••••••••"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="reset-confirmation">
                  Escreva APAGAR
                </label>
                <input
                  id="reset-confirmation"
                  type="text"
                  value={resetConfirmation}
                  onChange={(e) => setResetConfirmation(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder-text-muted focus:outline-none focus:border-error transition-colors"
                  placeholder="APAGAR"
                  required
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setIsResetOpen(false);
                    setResetError('');
                    setResetPassword('');
                    setResetConfirmation('');
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  className="bg-error hover:bg-error/80 text-white"
                  disabled={resetLoading}
                >
                  {resetLoading ? 'A apagar...' : 'Confirmar e apagar'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
