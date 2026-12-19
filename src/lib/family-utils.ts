// Pure helpers for the family model (profiles, usernames, visibility,
// transaction edit window). No Firebase/DOM imports so they can be unit-tested.

export type FamilyRole = 'admin' | 'member';
export type VisibilityMode = 'all' | 'restricted';

export interface FamilyProfile {
  id: string;
  name: string;
  username: string;
  role: FamilyRole;
  active: boolean;
  deleted?: boolean;
  createdAt: number;
  updatedAt?: number;
}

export interface FamilyMember {
  uid: string;
  profileId: string;
  role: FamilyRole;
  active: boolean;
  username: string;
  createdAt: number;
  updatedAt?: number;
}

export interface FamilyMeta {
  name: string;
  adminUid: string;
  createdAt: number;
}

export interface FamilyVisibility {
  mode: VisibilityMode;
  profileIds: Record<string, boolean>;
}

export interface FamilySessionInfo {
  uid: string;
  familyId: string;
  familyName: string;
  profileId: string;
  profileName: string;
  username: string;
  role: FamilyRole;
  visibilityMode: VisibilityMode;
  allowedActorProfileIds: string[];
}

export const FAMILY_ID = 'principal';
export const USERNAME_DOMAIN = 'familia.financasmt.app';
export const MIN_PASSWORD_LENGTH = 6;
export const TRANSACTION_EDIT_WINDOW_MS = 60 * 60 * 1000;

export const CONFIG_OP_TYPES = [
  'wallet.create',
  'wallet.delete',
  'system.reset',
] as const;

export const MEMBER_OP_TYPES = [
  'expense.create',
  'expense.update',
  'expense.delete',
  'income.create',
  'income.update',
  'income.delete',
  'transfer',
  'debt.create',
  'debt.update',
  'debt.delete',
  'debt.amortize',
  'goal.create',
  'goal.update',
  'goal.delete',
  'goal.deposit',
  'recurring.create',
  'recurring.update',
  'recurring.delete',
  'budget.create',
  'budget.update',
  'budget.delete',
] as const;

const CONFIG_OP_SET = new Set<string>(CONFIG_OP_TYPES);
const MEMBER_OP_SET = new Set<string>(MEMBER_OP_TYPES);

export function isConfigOpType(type: string): boolean {
  return CONFIG_OP_SET.has(type);
}

export function isMemberOpType(type: string): boolean {
  return MEMBER_OP_SET.has(type);
}

/** Admin-only ops: config ops plus snapshot.merge, which is stored in the admin's own ops path. */
export function isAdminOnlyOpType(type: string): boolean {
  return isConfigOpType(type) || type === 'snapshot.merge';
}

export function normalizeUsername(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

/** Returns an error message, or null when the username is valid (already normalized). */
export function validateUsername(raw: string): string | null {
  const username = normalizeUsername(raw);
  if (!username) return 'Indique um nome de utilizador.';
  if (username.length < 3 || username.length > 24) {
    return 'O utilizador deve ter entre 3 e 24 caracteres.';
  }
  if (!/^[a-z0-9._-]+$/.test(username)) {
    return 'O utilizador só pode ter letras, números, ponto, hífen ou underscore.';
  }
  if (username.startsWith('.') || username.endsWith('.') || username.includes('..')) {
    return 'O utilizador não pode começar, terminar ou ter pontos seguidos.';
  }
  return null;
}

export function usernameToEmail(username: string): string {
  return `${normalizeUsername(username)}@${USERNAME_DOMAIN}`;
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toFamilyProfiles(raw: unknown): FamilyProfile[] {
  if (!isRecord(raw)) return [];
  const list: FamilyProfile[] = [];
  for (const [id, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue;
    const role: FamilyRole = value.role === 'admin' ? 'admin' : 'member';
    if (typeof value.name !== 'string' || !value.name.trim()) continue;
    list.push({
      id,
      name: value.name,
      username: typeof value.username === 'string' ? value.username : '',
      role,
      active: value.active === true,
      deleted: value.deleted === true,
      createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
      updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : undefined,
    });
  }
  return list.sort((a, b) => {
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.name.localeCompare(b.name, 'pt');
  });
}

export function toFamilyMembers(raw: unknown): FamilyMember[] {
  if (!isRecord(raw)) return [];
  const list: FamilyMember[] = [];
  for (const [uid, value] of Object.entries(raw)) {
    if (!isRecord(value) || typeof value.profileId !== 'string') continue;
    list.push({
      uid,
      profileId: value.profileId,
      role: value.role === 'admin' ? 'admin' : 'member',
      active: value.active === true,
      username: typeof value.username === 'string' ? value.username : '',
      createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
      updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : undefined,
    });
  }
  return list.sort((a, b) => a.createdAt - b.createdAt);
}

export function normalizeVisibility(raw: unknown): FamilyVisibility {
  if (!isRecord(raw)) return { mode: 'restricted', profileIds: {} };
  const mode: VisibilityMode = raw.mode === 'all' ? 'all' : 'restricted';
  const profileIds: Record<string, boolean> = {};
  if (isRecord(raw.profileIds)) {
    for (const [id, value] of Object.entries(raw.profileIds)) {
      if (value === true) profileIds[id] = true;
    }
  }
  return { mode, profileIds };
}

/**
 * Profiles whose operations a viewer may read. Admin and mode "all" see every
 * profile (including inactive ones, so history stays visible). Restricted
 * profiles always see themselves plus the profiles selected by the admin.
 */
export function resolveAllowedActorIds(input: {
  role: FamilyRole;
  viewerProfileId: string;
  visibility: FamilyVisibility | null | undefined;
  allProfileIds: string[];
}): string[] {
  const all = new Set(input.allProfileIds.filter(Boolean));
  if (input.viewerProfileId) all.add(input.viewerProfileId);
  if (input.role === 'admin' || !input.visibility || input.visibility.mode === 'all') {
    return [...all];
  }
  const allowed = new Set<string>();
  if (input.viewerProfileId) allowed.add(input.viewerProfileId);
  for (const [id, value] of Object.entries(input.visibility.profileIds ?? {})) {
    if (value === true && all.has(id)) allowed.add(id);
  }
  return [...allowed];
}

export function visibilitySummary(input: {
  role: FamilyRole;
  viewerProfileId: string;
  visibility: FamilyVisibility | null | undefined;
  profiles: FamilyProfile[];
}): string {
  if (input.role === 'admin') return 'Toda a família';
  const visibility = normalizeVisibility(input.visibility);
  if (visibility.mode === 'all') return 'Toda a família';
  const names = input.profiles
    .filter((p) => p.id !== input.viewerProfileId && visibility.profileIds[p.id] === true)
    .map((p) => p.name)
    .filter(Boolean);
  if (names.length === 0) return 'Apenas os seus registos';
  return `Os seus + ${names.join(', ')}`;
}

export function validatePassword(password: string): string | null {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return `A palavra-passe deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  return null;
}

export function validateProfileName(name: string): string | null {
  const trimmed = String(name ?? '').trim();
  if (trimmed.length < 2) return 'Indique um nome com pelo menos 2 caracteres.';
  if (trimmed.length > 80) return 'O nome deve ter menos de 80 caracteres.';
  return null;
}

export interface TransactionOriginInfo {
  type: string;
  actorProfileId: string | null;
  clientTs: number;
}

export function checkTransactionMutable(
  viewerProfileId: string | null,
  origin: TransactionOriginInfo | null,
  now: number,
  viewerRole: FamilyRole = 'member'
): { allowed: boolean; reason: string | null } {
  if (!viewerProfileId) {
    return { allowed: false, reason: 'Sessão inválida.' };
  }
  if (!origin) {
    return {
      allowed: false,
      reason: 'Não foi possível confirmar a autoria desta transação.',
    };
  }
  if (origin.type === 'transfer') {
    if (viewerRole === 'admin') return { allowed: true, reason: null };
    return {
      allowed: false,
      reason:
        'Apenas o administrador pode editar ou apagar transferências entre carteiras.',
    };
  }
  if (!origin.actorProfileId || origin.actorProfileId !== viewerProfileId) {
    return {
      allowed: false,
      reason: 'Só pode editar ou apagar as suas próprias transações.',
    };
  }
  if (!Number.isFinite(origin.clientTs)) {
    return { allowed: false, reason: 'Data de criação inválida.' };
  }
  if (now - origin.clientTs > TRANSACTION_EDIT_WINDOW_MS) {
    return {
      allowed: false,
      reason: 'O prazo de 1 hora para editar ou apagar esta transação expirou.',
    };
  }
  return { allowed: true, reason: null };
}


export function profilesById(profiles: FamilyProfile[]): Record<string, FamilyProfile> {
  const map: Record<string, FamilyProfile> = {};
  for (const profile of profiles) map[profile.id] = profile;
  return map;
}

export function profileLabel(
  map: Record<string, FamilyProfile>,
  profileId: string | null | undefined
): string {
  if (!profileId) return 'Sem perfil';
  return map[profileId]?.name || 'Perfil removido';
}
