import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RecoveryEmail } from '../components/RecoveryEmail';
import { signOut } from 'firebase/auth';
import { onValue, ref } from 'firebase/database';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Card, Button } from '../components/ui';
import { auth, db } from '../lib/firebase';
import {
  exportUserData,
  importUserData,
  resetDatabase,
} from '../lib/api';
import {
  normalizeVisibility,
  profileLabel,
  profilesById,
  visibilitySummary,
  type FamilyProfile,
  type FamilyVisibility,
} from '../lib/family-utils';
import {
  createFamilyProfile,
  deleteFamilyProfile,
  reissueFamilyCredentials,
  renameFamilyProfile,
  setFamilyProfileActive,
  setProfileVisibility,
  translateFamilyError,
  updateAdminCredentials,
} from '../lib/family-service';

function errorMessage(error: unknown): string {
  return translateFamilyError(error).message;
}

function initialsOf(name: string): string {
  return (name || 'U')
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function VisibilityEditor({
  target,
  profiles,
  value,
  actorProfileId,
}: {
  target: FamilyProfile;
  profiles: FamilyProfile[];
  value: FamilyVisibility;
  actorProfileId: string;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const candidates = profiles.filter((item) => item.id !== target.id && !item.deleted);
  const selectedIds = Object.entries(value.profileIds ?? {})
    .filter(([, checked]) => checked === true)
    .map(([id]) => id);

  const apply = async (mode: 'all' | 'restricted', ids: string[]) => {
    setSaving(true);
    setError('');
    try {
      await setProfileVisibility(target.id, mode, ids, actorProfileId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggle = (profileId: string) => {
    const next = new Set(selectedIds);
    if (next.has(profileId)) next.delete(profileId);
    else next.add(profileId);
    void apply('restricted', [...next]);
  };

  return (
    <div className="mt-3 pt-3 border-t border-border-subtle space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted uppercase tracking-wide">
          <Eye className="w-3.5 h-3.5 text-accent" />
          Visibilidade
        </span>
        <select
          value={value.mode}
          disabled={saving}
          onChange={(e) => {
            const mode = e.target.value === 'all' ? 'all' : 'restricted';
            void apply(mode, mode === 'restricted' ? selectedIds : []);
          }}
          className="bg-surface-variant border border-border-subtle rounded-lg px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent"
          aria-label={`Visibilidade de ${target.name}`}
        >
          <option value="restricted">Apenas perfis selecionados</option>
          <option value="all">Toda a família</option>
        </select>
        {saving && <span className="text-[11px] text-text-muted">A guardar...</span>}
      </div>
      {value.mode === 'restricted' && (
        <div className="flex flex-wrap gap-2">
          {candidates.length === 0 ? (
            <span className="text-xs text-text-muted">Ainda não há outros perfis.</span>
          ) : (
            candidates.map((item) => {
              const checked = selectedIds.includes(item.id);
              return (
                <label
                  key={item.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                    checked
                      ? 'border-accent/50 bg-primary/20 text-text-primary'
                      : 'border-border-subtle bg-surface-variant text-text-muted hover:text-text-primary'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={saving}
                    onChange={() => toggle(item.id)}
                    className="accent-primary"
                  />
                  {item.name}
                  {item.role === 'admin' ? ' (admin)' : ''}
                </label>
              );
            })
          )}
        </div>
      )}
      <p className="text-[11px] text-text-muted">
        Os registos do próprio perfil são sempre visíveis. O administrador vê toda a família.
      </p>
      {error && <p className="text-xs text-error-text">{error}</p>}
    </div>
  );
}

export default function Account() {
  const {
    currentUser,
    profile,
    profiles,
    isAdmin,
    viewerProfileId,
    allowedActorProfileIds,
    visibility,
    familyName,
    familyId,
  } = useAuth();

  const [allVisibility, setAllVisibility] = useState<Record<string, FamilyVisibility>>({});
  const [pageMessage, setPageMessage] = useState('');
  const [pageError, setPageError] = useState('');

  // Create profile modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newConfirm, setNewConfirm] = useState('');
  const [createError, setCreateError] = useState('');
  const [createLoading, setCreateLoading] = useState(false);

  // Rename inline
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [rowError, setRowError] = useState('');

  // Reissue credentials modal
  const [reissueProfile, setReissueProfile] = useState<FamilyProfile | null>(null);
  const [reissueName, setReissueName] = useState('');
  const [reissueUsername, setReissueUsername] = useState('');
  const [reissuePassword, setReissuePassword] = useState('');
  const [reissueConfirm, setReissueConfirm] = useState('');
  const [reissueError, setReissueError] = useState('');
  const [reissueLoading, setReissueLoading] = useState(false);

  // Own admin credentials modal
  const [adminCredsOpen, setAdminCredsOpen] = useState(false);
  const [adminFamilyName, setAdminFamilyName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminCurrentPassword, setAdminCurrentPassword] = useState('');
  const [adminNewPassword, setAdminNewPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [adminCredsError, setAdminCredsError] = useState('');
  const [adminCredsLoading, setAdminCredsLoading] = useState(false);

  // Backup / reset
  const [dataLoading, setDataLoading] = useState(false);
  const [dataMessage, setDataMessage] = useState('');
  const [dataError, setDataError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmation, setResetConfirmation] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    setAllVisibility({});
    if (!isAdmin || !familyId) return;
    const unsubscribe = onValue(ref(db, `families/${familyId}/visibility`), (snapshot) => {
      const raw = snapshot.val();
      const map: Record<string, FamilyVisibility> = {};
      if (raw && typeof raw === 'object') {
        for (const [id, value] of Object.entries(raw)) {
          map[id] = normalizeVisibility(value);
        }
      }
      setAllVisibility(map);
    });
    return unsubscribe;
  }, [isAdmin, familyId]);

  const profileMap = useMemo(() => profilesById(profiles), [profiles]);
  const activeProfiles = profiles.filter((item) => !item.deleted);
  const visibleProfiles = activeProfiles.filter((item) =>
    allowedActorProfileIds.includes(item.id)
  );

  const openCreate = () => {
    setNewName('');
    setNewUsername('');
    setNewPassword('');
    setNewConfirm('');
    setCreateError('');
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    if (newPassword.length < 6) {
      setCreateError('A palavra-passe deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword !== newConfirm) {
      setCreateError('As palavras-passe não coincidem.');
      return;
    }
    setCreateLoading(true);
    try {
      await createFamilyProfile({ name: newName, username: newUsername, password: newPassword });
      setCreateOpen(false);
      setPageError('');
      setPageMessage('Perfil criado. Já pode entrar com o novo utilizador.');
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreateLoading(false);
    }
  };

  const startRename = (item: FamilyProfile) => {
    setRenameId(item.id);
    setRenameValue(item.name);
    setRowError('');
  };

  const handleRename = async (profileId: string) => {
    setRowError('');
    try {
      await renameFamilyProfile(profileId, renameValue);
      setRenameId(null);
    } catch (err) {
      setRowError(errorMessage(err));
    }
  };

  const handleToggleActive = async (item: FamilyProfile, active: boolean) => {
    setRowError('');
    setPageMessage('');
    setPageError('');
    if (!active && !window.confirm(`Desativar o perfil "${item.name}"? O acesso deste utilizador fica bloqueado.`)) {
      return;
    }
    try {
      await setFamilyProfileActive(item.id, active);
      setPageMessage(active ? `Perfil "${item.name}" reativado.` : `Perfil "${item.name}" desativado.`);
    } catch (err) {
      setRowError(errorMessage(err));
    }
  };

  const handleDelete = async (item: FamilyProfile) => {
    setRowError('');
    setPageMessage('');
    setPageError('');
    if (
      !window.confirm(
        `Apagar o perfil "${item.name}"? O acesso é bloqueado e o histórico mantém-se atribuído a este perfil.`
      )
    ) {
      return;
    }
    try {
      await deleteFamilyProfile(item.id);
      setPageMessage(`Perfil "${item.name}" apagado.`);
    } catch (err) {
      setRowError(errorMessage(err));
    }
  };

  const openReissue = (item: FamilyProfile) => {
    setReissueProfile(item);
    setReissueName(item.name);
    setReissueUsername('');
    setReissuePassword('');
    setReissueConfirm('');
    setReissueError('');
  };

  const handleReissue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reissueProfile) return;
    setReissueError('');
    if (reissuePassword.length < 6) {
      setReissueError('A palavra-passe deve ter pelo menos 6 caracteres.');
      return;
    }
    if (reissuePassword !== reissueConfirm) {
      setReissueError('As palavras-passe não coincidem.');
      return;
    }
    setReissueLoading(true);
    try {
      await reissueFamilyCredentials(reissueProfile.id, {
        name: reissueName,
        username: reissueUsername,
        password: reissuePassword,
      });
      setPageMessage(
        `Credenciais reemitidas para "${reissueName}". O utilizador antigo deixa de ter acesso.`
      );
      setPageError('');
      setReissueProfile(null);
    } catch (err) {
      setReissueError(errorMessage(err));
    } finally {
      setReissueLoading(false);
    }
  };

  const openAdminCredentials = () => {
    setAdminFamilyName(familyName);
    setAdminName(profile?.name ?? '');
    setAdminUsername(profile?.username ?? '');
    setAdminCurrentPassword('');
    setAdminNewPassword('');
    setAdminConfirmPassword('');
    setAdminCredsError('');
    setAdminCredsOpen(true);
  };

  const handleAdminCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminCredsError('');
    if (adminNewPassword && adminNewPassword.length < 6) {
      setAdminCredsError('A nova palavra-passe deve ter pelo menos 6 caracteres.');
      return;
    }
    if (adminNewPassword !== adminConfirmPassword) {
      setAdminCredsError('As palavras-passe não coincidem.');
      return;
    }
    setAdminCredsLoading(true);
    try {
      await updateAdminCredentials({
        familyName: adminFamilyName,
        name: adminName,
        username: adminUsername,
        currentPassword: adminCurrentPassword,
        newPassword: adminNewPassword,
      });
      setAdminCredsOpen(false);
      setPageError('');
      setPageMessage('Credenciais do administrador atualizadas. Use os novos dados no próximo início de sessão.');
    } catch (err) {
      setAdminCredsError(errorMessage(err));
    } finally {
      setAdminCredsLoading(false);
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
      link.download = `financas-mt-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setDataMessage(
        isAdmin
          ? 'Backup da família exportado.'
          : 'Backup dos registos visíveis para o seu perfil exportado.'
      );
    } catch (error) {
      setDataError(errorMessage(error));
    } finally {
      setDataLoading(false);
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !currentUser || !isAdmin) return;
    if (
      !window.confirm(
        'Importar este ficheiro para a família? Os registos são combinados por id; os do ficheiro prevalecem em duplicados.'
      )
    ) {
      return;
    }
    setDataError('');
    setDataMessage('');
    setDataLoading(true);
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const imported = await importUserData(currentUser.uid, parsed, {
        rewriteProfileId: viewerProfileId ?? undefined,
      });
      setDataMessage(
        imported === 0
          ? 'O ficheiro não continha registos reconhecidos.'
          : `${imported} registo(s) importado(s).`
      );
    } catch (error) {
      setDataError('Não foi possível importar o ficheiro. ' + errorMessage(error));
    } finally {
      setDataLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    if (resetConfirmation !== 'APAGAR') {
      setResetError('Escreva APAGAR para confirmar.');
      return;
    }
    if (!currentUser) return;
    setResetLoading(true);
    try {
      await resetDatabase(currentUser.uid);
      setResetOpen(false);
      setResetConfirmation('');
      setDataMessage('Todos os dados financeiros da família foram apagados.');
      setDataError('');
    } catch (error) {
      setResetError(errorMessage(error));
    } finally {
      setResetLoading(false);
    }
  };

  if (!profile || !currentUser) return null;

  const ownVisibilityText = isAdmin
    ? 'Toda a família (administrador)'
    : visibilitySummary({
        role: 'member',
        viewerProfileId: profile.id,
        visibility,
        profiles,
      });

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-text-primary">Conta e Família</h1>
          <p className="text-sm text-text-muted mt-1">
            {familyName} · espaço financeiro partilhado com visibilidade controlada pelo administrador.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 self-start px-3 py-1.5 rounded-full bg-success/10 border border-success/20 text-success-text text-xs font-semibold">
          <ShieldCheck className="w-4 h-4" />
          {isAdmin ? 'Administrador' : 'Membro'}
        </span>
      </div>

      {isAdmin && <RecoveryEmail />}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-primary text-white flex items-center justify-center text-2xl font-bold font-display">
              {initialsOf(profile.name)}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-text-primary truncate">{profile.name}</h2>
              <p className="text-sm text-text-muted truncate">@{profile.username}</p>
              <p className="text-xs text-text-muted mt-1">Perfil: {profile.id.slice(0, 8)}…</p>
            </div>
          </div>

          <div className="mt-5 p-3 rounded-xl bg-surface-variant border border-border-subtle">
            <p className="text-xs uppercase tracking-wide text-text-muted font-semibold flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-accent" />
              Visibilidade do seu perfil
            </p>
            <p className="text-sm text-text-primary mt-1">{ownVisibilityText}</p>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {visibleProfiles.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface border border-border-subtle text-xs text-text-muted"
              >
                {item.name}
                {item.role === 'admin' ? ' (admin)' : ''}
              </span>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {isAdmin && (
              <Button
                type="button"
                variant="secondary"
                onClick={openAdminCredentials}
              >
                <KeyRound className="w-4 h-4 mr-2" />
                Alterar credenciais
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={() => void signOut(auth)}
            >
              <LogOut className="w-4 h-4 mr-2" />
              Terminar sessão
            </Button>
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-accent" />
            Como funciona o acesso
          </h2>
          <ul className="mt-3 space-y-2.5 text-sm text-text-muted">
            <li>
              • O administrador cria e remove perfis, atribui utilizador e palavra-passe e define
              quem cada membro pode ver.
            </li>
            <li>
              • Cada membro regista as suas transações; só pode editar ou apagar as suas próprias
              transações durante 1 hora.
            </li>
            <li>
              • Transferências entre carteiras, dívidas, objetivos, orçamentos e recorrências ficam
              disponíveis a todos os membros.
            </li>
            <li>
              • Carteiras são criadas e apagadas apenas pelo administrador; o saldo é sempre
              calculado a partir das operações visíveis.
            </li>
          </ul>
          <p className="mt-4 text-xs text-text-muted">
            Se confirmou um e-mail pessoal, use-o para iniciar sessão.
            Não há PIN local nem login por e-mail.
          </p>
        </Card>
      </div>

      {pageMessage && (
        <div className="p-3 rounded-xl bg-success/10 border border-success/20 text-sm text-success-text flex items-center gap-2" role="status">
          <CheckCircle2 className="w-4 h-4" />
          {pageMessage}
        </div>
      )}
      {pageError && (
        <div className="p-3 rounded-xl bg-error/10 border border-error/20 text-sm text-error-text flex items-center gap-2" role="alert">
          <AlertTriangle className="w-4 h-4" />
          {pageError}
        </div>
      )}

      {isAdmin && (
        <Card className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
                <Users className="w-5 h-5 text-accent" />
                Perfis da família
              </h2>
              <p className="text-sm text-text-muted mt-1">
                Crie credenciais, desative ou apague perfis e controle a visibilidade de cada um.
              </p>
            </div>
            <Button type="button" onClick={openCreate} className="whitespace-nowrap">
              <Plus className="w-4 h-4 mr-2" />
              Novo perfil
            </Button>
          </div>

          {rowError && <p className="mt-4 text-sm text-error-text">{rowError}</p>}

          <div className="mt-5 space-y-3">
            {profiles.map((item) => {
              const isOwn = item.id === profile.id;
              const value = allVisibility[item.id] ?? normalizeVisibility(null);
              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-xl border ${
                    item.deleted
                      ? 'border-border-subtle bg-surface/40 opacity-70'
                      : 'border-border-subtle bg-surface/70'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0">
                      {renameId === item.id ? (
                        <form
                          className="flex flex-wrap items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRename(item.id);
                          }}
                        >
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            maxLength={80}
                            className="bg-surface-variant border border-border-subtle rounded-lg px-3 py-1.5 text-sm text-text-primary focus:outline-none focus:border-accent"
                            aria-label="Novo nome do perfil"
                            required
                          />
                          <Button type="submit" className="px-3 py-1.5 text-xs">
                            Guardar
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-3 py-1.5 text-xs"
                            onClick={() => setRenameId(null)}
                          >
                            Cancelar
                          </Button>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-text-primary">{item.name}</p>
                          <span className="text-xs text-text-muted">@{item.username || '—'}</span>
                          <span
                            className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                              item.role === 'admin'
                                ? 'text-accent border-accent/40 bg-primary/10'
                                : 'text-text-muted border-border-subtle bg-surface-variant'
                            }`}
                          >
                            {item.role === 'admin' ? 'Admin' : 'Membro'}
                          </span>
                          {item.deleted ? (
                            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border text-error-text border-error/40 bg-error/10">
                              Apagado
                            </span>
                          ) : item.active ? (
                            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border text-success-text border-success/40 bg-success/10">
                              Ativo
                            </span>
                          ) : (
                            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border text-warning-text border-warning/40 bg-warning/10">
                              Desativado
                            </span>
                          )}
                          {isOwn && (
                            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border text-text-muted border-border-subtle">
                              Você
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {!item.deleted && renameId !== item.id && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => startRename(item)}
                          className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-surface-variant text-text-muted hover:text-text-primary border border-border-subtle"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Renomear
                        </button>
                        {isOwn && item.role === 'admin' && (
                          <button
                            type="button"
                            onClick={openAdminCredentials}
                            className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-info/15 text-info-text hover:bg-info/25 border border-info/20"
                          >
                            <KeyRound className="w-3.5 h-3.5" /> Alterar credenciais
                          </button>
                        )}
                        {!isOwn && item.role !== 'admin' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openReissue(item)}
                              className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-info/15 text-info-text hover:bg-info/25 border border-info/20"
                            >
                              <KeyRound className="w-3.5 h-3.5" /> Reemitir credenciais
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(item, !item.active)}
                              className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-warning/15 text-warning-text hover:bg-warning/25 border border-warning/20"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              {item.active ? 'Desativar' : 'Reativar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(item)}
                              className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-error/15 text-error-text hover:bg-error/25 border border-error/20"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Apagar
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {!item.deleted && item.role !== 'admin' && (
                    <VisibilityEditor
                      target={item}
                      profiles={profiles}
                      value={value}
                      actorProfileId={profile.id}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
          <Download className="w-5 h-5 text-accent" />
          Backup dos dados
        </h2>
        <p className="text-sm text-text-muted mt-2 max-w-3xl">
          {isAdmin
            ? 'Exporte ou importe um backup JSON de toda a família. A importação combina registos por id e atribui os registos importados ao seu perfil.'
            : 'Exporte um backup JSON dos registos visíveis para o seu perfil.'}
        </p>

        {dataError && <p className="mt-4 text-sm text-error-text">{dataError}</p>}
        {dataMessage && <p className="mt-4 text-sm text-success-text">{dataMessage}</p>}

        <div className="mt-5 flex flex-col sm:flex-row gap-3">
          <Button type="button" onClick={handleExport} disabled={dataLoading}>
            <Download className="w-4 h-4 mr-2" />
            {dataLoading ? 'A processar...' : 'Exportar dados (JSON)'}
          </Button>
          {isAdmin && (
            <>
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
            </>
          )}
        </div>
      </Card>

      {isAdmin && (
        <Card className="p-6 border-2 border-error/20 bg-error/5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-error-text flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" />
                Zona de perigo
              </h2>
              <p className="text-sm text-text-muted mt-1 max-w-2xl">
                Apaga permanentemente todas as transações, carteiras, dívidas, objetivos,
                orçamentos e recorrências da família. Os perfis e credenciais mantêm-se.
              </p>
            </div>
            <Button
              type="button"
              variant="danger"
              className="whitespace-nowrap"
              onClick={() => {
                setResetOpen(true);
                setResetError('');
                setResetConfirmation('');
              }}
            >
              Apagar todos os dados
            </Button>
          </div>
        </Card>
      )}

      {/* Create profile modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-border-subtle bg-surface shadow-2xl">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="text-xl font-display font-semibold text-text-primary flex items-center gap-2">
                  <UserCog className="w-5 h-5 text-accent" />
                  Novo perfil
                </h2>
                <p className="text-xs text-text-muted mt-1">
                  O utilizador e a palavra-passe definidos aqui são as credenciais de entrada.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-variant"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="new-name">Nome do perfil</label>
                <input
                  id="new-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  placeholder="Ex: Maria Silva"
                  maxLength={80}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="new-username">Nome de utilizador</label>
                <input
                  id="new-username"
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  placeholder="ex: maria.silva"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="new-password">Palavra-passe inicial</label>
                <input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="new-confirm">Confirmar palavra-passe</label>
                <input
                  id="new-confirm"
                  type="password"
                  value={newConfirm}
                  onChange={(e) => setNewConfirm(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  placeholder="Repita a palavra-passe"
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
              {createError && <p className="text-sm text-error-text">{createError}</p>}
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={createLoading}>
                  {createLoading ? 'A criar...' : 'Criar perfil'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Reissue credentials modal */}
      {reissueProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-border-subtle bg-surface shadow-2xl">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="text-xl font-display font-semibold text-text-primary flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-accent" />
                  Reemitir credenciais
                </h2>
                <p className="text-xs text-text-muted mt-1">
                  Novas credenciais para "{reissueProfile.name}". O utilizador antigo (@
                  {reissueProfile.username}) deixa de ter acesso e o novo nome fica associado ao
                  mesmo perfil e histórico.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReissueProfile(null)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-variant"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReissue} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="reissue-name">Nome do perfil</label>
                <input
                  id="reissue-name"
                  type="text"
                  value={reissueName}
                  onChange={(e) => setReissueName(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  maxLength={80}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="reissue-username">Novo nome de utilizador</label>
                <input
                  id="reissue-username"
                  type="text"
                  value={reissueUsername}
                  onChange={(e) => setReissueUsername(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  placeholder="Tem de ser diferente do antigo"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="reissue-password">Nova palavra-passe</label>
                <input
                  id="reissue-password"
                  type="password"
                  value={reissuePassword}
                  onChange={(e) => setReissuePassword(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="reissue-confirm">Confirmar palavra-passe</label>
                <input
                  id="reissue-confirm"
                  type="password"
                  value={reissueConfirm}
                  onChange={(e) => setReissueConfirm(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
              {reissueError && <p className="text-sm text-error-text">{reissueError}</p>}
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="secondary" onClick={() => setReissueProfile(null)}>Cancelar</Button>
                <Button type="submit" disabled={reissueLoading}>
                  {reissueLoading ? 'A reemitir...' : 'Reemitir credenciais'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Own admin credentials modal */}
      {adminCredsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border border-border-subtle bg-surface shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="text-xl font-display font-semibold text-text-primary flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-accent" />
                  Credenciais do administrador
                </h2>
                <p className="text-xs text-text-muted mt-1">
                  Atualize o nome da família, o nome do perfil, o utilizador ou a palavra-passe.
                  Se alterar o nome de utilizador, o nome antigo fica reservado no Firebase Auth e
                  não pode ser reutilizado; use os novos dados no próximo início de sessão.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdminCredsOpen(false)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-variant"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAdminCredentials} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="admin-family">Nome da família</label>
                <input
                  id="admin-family"
                  type="text"
                  value={adminFamilyName}
                  onChange={(e) => setAdminFamilyName(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  maxLength={80}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="admin-name">Nome do administrador</label>
                <input
                  id="admin-name"
                  type="text"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  maxLength={80}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="admin-username">Nome de utilizador</label>
                <input
                  id="admin-username"
                  type="text"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="admin-current-password">Palavra-passe atual</label>
                <input
                  id="admin-current-password"
                  type="password"
                  value={adminCurrentPassword}
                  onChange={(e) => setAdminCurrentPassword(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  autoComplete="current-password"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="admin-new-password">Nova palavra-passe</label>
                <input
                  id="admin-new-password"
                  type="password"
                  value={adminNewPassword}
                  onChange={(e) => setAdminNewPassword(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  placeholder="Deixe vazio para manter a atual"
                  autoComplete="new-password"
                  minLength={6}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="admin-confirm-password">Confirmar nova palavra-passe</label>
                <input
                  id="admin-confirm-password"
                  type="password"
                  value={adminConfirmPassword}
                  onChange={(e) => setAdminConfirmPassword(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-xl px-4 py-2.5 text-text-primary focus:outline-none focus:border-accent"
                  placeholder="Repita a nova palavra-passe"
                  autoComplete="new-password"
                />
              </div>
              {adminCredsError && <p className="text-sm text-error-text">{adminCredsError}</p>}
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="secondary" onClick={() => setAdminCredsOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={adminCredsLoading}>
                  {adminCredsLoading ? 'A guardar...' : 'Guardar alterações'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Reset confirmation modal */}
      {resetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 border-2 border-error/50 shadow-2xl">
            <div className="flex items-center gap-3 text-error-text mb-4">
              <AlertTriangle className="w-8 h-8" />
              <h2 className="text-xl font-display font-bold text-text-primary">Confirmar eliminação</h2>
            </div>
            <p className="text-sm text-text-muted mb-5">
              Esta ação é irreversível. Escreva <strong>APAGAR</strong> para limpar todos os dados
              financeiros da família.
            </p>
            {resetError && (
              <div className="mb-4 p-3 bg-error/10 border border-error/30 rounded-lg text-sm text-error-text">
                {resetError}
              </div>
            )}
            <form onSubmit={handleReset} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-secondary" htmlFor="reset-confirmation">Escreva APAGAR</label>
                <input
                  id="reset-confirmation"
                  type="text"
                  value={resetConfirmation}
                  onChange={(e) => setResetConfirmation(e.target.value)}
                  className="w-full bg-surface-variant border border-border-subtle rounded-lg px-4 py-2.5 text-text-base placeholder:text-text-muted focus:outline-none focus:border-error transition-colors"
                  placeholder="APAGAR"
                  required
                />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setResetOpen(false)}>Cancelar</Button>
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
