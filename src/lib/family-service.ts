// Firebase-side family administration: first-admin bootstrap, admin-created
// profiles/usernames, credential re-issue and admin-controlled visibility.
// Profile ids are decoupled from Firebase Auth uids so credentials can be
// re-issued (new username/password => new auth user) without losing attribution.

import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  initializeAuth,
  inMemoryPersistence,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import { get, getDatabase, ref, update } from 'firebase/database';
import { auth, db, firebaseConfig, configureAppCheck } from './firebase';
import { generateUUID } from './sync';
import {
  normalizeUsername,
  toFamilyMembers,
  toFamilyProfiles,
  usernameToEmail,
  validatePassword,
  validateProfileName,
  validateUsername,
  type FamilyVisibility,
  type VisibilityMode,
} from './family-utils';


export function translateFamilyError(
  error: unknown,
  fallback = 'Não foi possível concluir a operação. Tente novamente.'
): Error {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return new Error('Este nome de utilizador já está em uso. Escolha outro.');
    case 'auth/weak-password':
      return new Error('A palavra-passe deve ter pelo menos 8 caracteres.');
    case 'auth/invalid-email':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return new Error('Utilizador ou palavra-passe incorretos.');
    case 'auth/requires-recent-login':
      return new Error('Por segurança, termine sessão e volte a iniciar sessão antes de alterar as credenciais.');
    case 'auth/too-many-requests':
      return new Error('Demasiadas tentativas. Aguarde alguns minutos e tente novamente.');
    case 'auth/network-request-failed':
      return new Error('Falha de rede. Verifique a ligação à Internet.');
    case 'auth/operation-not-allowed':
      return new Error('O início de sessão por utilizador não está ativo no Firebase.');
    case 'PERMISSION_DENIED':
    case 'permission_denied':
      return new Error(
        'Sem permissão para concluir esta operação. Apenas o administrador da família pode fazê-lo.'
      );
    default:
      if (error instanceof Error && !code) return error;
      return new Error(fallback);
  }
}

function createSecondaryAuth(): { app: FirebaseApp; secondaryAuth: Auth } {
  const app = initializeApp(
    firebaseConfig,
    `provision-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  configureAppCheck(app);
  return { app, secondaryAuth: initializeAuth(app, { persistence: inMemoryPersistence }) };
}

async function cleanupSecondary(app: FirebaseApp, secondaryAuth: Auth): Promise<void> {
  await signOut(secondaryAuth).catch(() => undefined);
  await deleteApp(app).catch(() => undefined);
}

export interface BootstrapInput {
  familyName: string;
  name: string;
  username: string;
  password: string;
}

/** Create the family and its first membership in one database update. */
export async function bootstrapFamily(input: BootstrapInput): Promise<void> {
  const familyName = input.familyName.trim();
  const name = input.name.trim();
  if (familyName.length < 2) throw new Error('Indique um nome para a família.');
  const nameError = validateProfileName(name);
  if (nameError) throw nameError;
  const usernameError = validateUsername(input.username);
  if (usernameError) throw new Error(usernameError);
  const passwordError = validatePassword(input.password);
  if (passwordError) throw new Error(passwordError);

  const familyId = generateUUID();
  const username = normalizeUsername(input.username);
  const email = usernameToEmail(username);
  const now = Date.now();
  const profileId = generateUUID();
  const { app, secondaryAuth } = createSecondaryAuth();
  const secondaryDb = getDatabase(app);
  let createdUser: User | null = null;

  try {
    const credential = await createUserWithEmailAndPassword(secondaryAuth, email, input.password);
    createdUser = credential.user;
    await updateProfile(createdUser, { displayName: name });

    const profile = {
      name,
      username,
      role: 'admin',
      active: true,
      deleted: false,
      createdAt: now,
    };
    const tree = {
      meta: { name: familyName, adminUid: createdUser.uid, createdAt: now },
      members: {
        [createdUser.uid]: {
          profileId,
          role: 'admin',
          active: true,
          username,
          createdAt: now,
        },
      },
      profiles: { [profileId]: profile },
    };
    await update(ref(secondaryDb), {
      [`families/${familyId}`]: tree,
      [`userIndex/${createdUser.uid}`]: {
        familyId, profileId, role: 'admin', active: true, username, createdAt: now,
      },
    });
  } catch (error) {
    if (createdUser) await deleteUser(createdUser).catch(() => undefined);
    throw translateFamilyError(error);
  } finally {
    await cleanupSecondary(app, secondaryAuth);
  }

  // Sign in on the primary app so AuthContext picks up the new admin session.
  try {
    await signInWithEmailAndPassword(auth, email, input.password);
  } catch (error) {
    throw translateFamilyError(error, 'Família criada, mas não foi possível iniciar sessão.');
  }
}

export async function signInWithUsername(username: string, password: string): Promise<void> {
  const usernameError = username.includes('@') ? null : validateUsername(username);
  if (usernameError) throw new Error(usernameError);
  if (!password) throw new Error('Indique a palavra-passe.');
  try {
    await signInWithEmailAndPassword(auth, username.includes('@') ? username.trim() : usernameToEmail(username), password);
  } catch (error) {
    throw translateFamilyError(error);
  }
}

export interface CreateProfileInput {
  name: string;
  username: string;
  password: string;
}

export async function createFamilyProfile(input: CreateProfileInput): Promise<{ profileId: string }> {
  const { familyId } = await currentMembership();
  const name = input.name.trim();
  const nameError = validateProfileName(name);
  if (nameError) throw new Error(nameError);
  const usernameError = validateUsername(input.username);
  if (usernameError) throw new Error(usernameError);
  const passwordError = validatePassword(input.password);
  if (passwordError) throw new Error(passwordError);

  const username = normalizeUsername(input.username);
  const email = usernameToEmail(username);
  const now = Date.now();
  const profileId = generateUUID();
  const { app, secondaryAuth } = createSecondaryAuth();
  let createdUser: User | null = null;

  try {
    const credential = await createUserWithEmailAndPassword(secondaryAuth, email, input.password);
    createdUser = credential.user;
    await updateProfile(createdUser, { displayName: name });

    const updates: Record<string, unknown> = {
      [`families/${familyId}/profiles/${profileId}`]: {
        name,
        username,
        role: 'member',
        active: true,
        deleted: false,
        createdAt: now,
      },
      [`families/${familyId}/members/${createdUser.uid}`]: {
        profileId,
        role: 'member',
        active: true,
        username,
        createdAt: now,
      },
      [`userIndex/${createdUser.uid}`]: {
        familyId,
        profileId,
        role: 'member',
        active: true,
        username,
        createdAt: now,
      },
      [`families/${familyId}/visibility/${profileId}`]: {
        mode: 'restricted',
        updatedAt: now,
      },
    };
    await update(ref(db), updates);
    return { profileId };
  } catch (error) {
    if (createdUser) await deleteUser(createdUser).catch(() => undefined);
    throw translateFamilyError(error);
  } finally {
    await cleanupSecondary(app, secondaryAuth);
  }
}

async function currentMembership(requireAdmin = true) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sessão expirada. Inicie sessão novamente.');
  const snapshot = await get(ref(db, `userIndex/${user.uid}`));
  const index = snapshot.val();
  if (auth.currentUser?.uid !== user.uid || index?.active !== true ||
      typeof index.familyId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(index.familyId) ||
      typeof index.profileId !== 'string' || !index.profileId ||
      (requireAdmin && index.role !== 'admin')) {
    throw new Error('Sessão sem acesso à família.');
  }
  return { profileId: index.profileId as string, familyId: index.familyId as string };
}

export async function renameFamilyProfile(profileId: string, name: string): Promise<void> {
  const { familyId } = await currentMembership();
  const trimmed = name.trim();
  const error = validateProfileName(trimmed);
  if (error) throw new Error(error);
  try {
    await update(ref(db, `families/${familyId}/profiles/${profileId}`), {
      name: trimmed,
      updatedAt: Date.now(),
    });
  } catch (err) {
    throw translateFamilyError(err);
  }
}

async function readProfileAndMemberUids(familyId: string, profileId: string): Promise<{
  profile: Record<string, any>;
  uids: string[];
}> {
  const [profileSnapshot, membersSnapshot] = await Promise.all([
    get(ref(db, `families/${familyId}/profiles/${profileId}`)),
    get(ref(db, `families/${familyId}/members`)),
  ]);
  const profile = profileSnapshot.val();
  if (!profile || typeof profile !== 'object') {
    throw new Error('Perfil não encontrado.');
  }
  const uids = toFamilyMembers(membersSnapshot.val())
    .filter((member) => member.profileId === profileId)
    .map((member) => member.uid);
  return { profile, uids };
}

export async function setFamilyProfileActive(profileId: string, active: boolean): Promise<void> {
  const { familyId, profileId: actorProfileId } = await currentMembership();
  if (profileId === actorProfileId) {
    throw new Error('Não pode desativar o seu próprio perfil de administrador.');
  }
  const { profile, uids } = await readProfileAndMemberUids(familyId, profileId);
  if (profile.deleted === true) {
    throw new Error('Este perfil foi apagado e não pode ser reativado.');
  }
  const now = Date.now();
  const updates: Record<string, unknown> = {
    [`families/${familyId}/profiles/${profileId}/active`]: active,
    [`families/${familyId}/profiles/${profileId}/updatedAt`]: now,
  };
  for (const uid of uids) {
    updates[`families/${familyId}/members/${uid}/active`] = active;
    updates[`families/${familyId}/members/${uid}/updatedAt`] = now;
    updates[`userIndex/${uid}/active`] = active;
  }
  try {
    await update(ref(db), updates);
  } catch (err) {
    throw translateFamilyError(err);
  }
}

export async function deleteFamilyProfile(profileId: string): Promise<void> {
  const { familyId, profileId: actorProfileId } = await currentMembership();
  if (profileId === actorProfileId) {
    throw new Error('Não pode apagar o seu próprio perfil de administrador.');
  }
  const { uids } = await readProfileAndMemberUids(familyId, profileId);
  const now = Date.now();
  const updates: Record<string, unknown> = {
    [`families/${familyId}/profiles/${profileId}/active`]: false,
    [`families/${familyId}/profiles/${profileId}/deleted`]: true,
    [`families/${familyId}/profiles/${profileId}/deletedAt`]: now,
    [`families/${familyId}/profiles/${profileId}/updatedAt`]: now,
    [`families/${familyId}/visibility/${profileId}`]: null,
  };
  for (const uid of uids) {
    updates[`families/${familyId}/members/${uid}/active`] = false;
    updates[`families/${familyId}/members/${uid}/updatedAt`] = now;
    updates[`userIndex/${uid}/active`] = false;
  }
  try {
    await update(ref(db), updates);
  } catch (err) {
    throw translateFamilyError(err);
  }
}

export interface ReissueCredentialsInput {
  name: string;
  username: string;
  password: string;
}

/**
 * Issues new credentials for an existing profile. Firebase client SDKs cannot
 * delete another user's Auth account, so a new username is required and the
 * old login simply loses its userIndex (no family access). Attribution stays
 * on the same profileId.
 */
export async function reissueFamilyCredentials(
  profileId: string,
  input: ReissueCredentialsInput
): Promise<void> {
  if (!auth.currentUser) throw new Error('Sessão expirada. Inicie sessão novamente.');
  const name = input.name.trim();
  const nameError = validateProfileName(name);
  if (nameError) throw new Error(nameError);
  const usernameError = validateUsername(input.username);
  if (usernameError) throw new Error(usernameError);
  const passwordError = validatePassword(input.password);
  if (passwordError) throw new Error(passwordError);

  const { familyId, profileId: actorProfileId } = await currentMembership();
  if (profileId === actorProfileId) {
    throw new Error(
      'As credenciais do administrador não podem ser reemitidas por aqui. Use o Firebase Console.'
    );
  }
  const { profile, uids } = await readProfileAndMemberUids(familyId, profileId);
  if (profile.deleted === true) throw new Error('Este perfil foi apagado.');
  const username = normalizeUsername(input.username);
  if (username === profile.username) {
    throw new Error(
      'Para reemitir credenciais escolha um novo nome de utilizador. O nome antigo continua reservado no Firebase Auth.'
    );
  }
  const email = usernameToEmail(username);
  const active = profile.active === true;
  const now = Date.now();
  const { app, secondaryAuth } = createSecondaryAuth();
  let createdUser: User | null = null;

  try {
    const credential = await createUserWithEmailAndPassword(secondaryAuth, email, input.password);
    createdUser = credential.user;
    await updateProfile(createdUser, { displayName: name });

    const updates: Record<string, unknown> = {
      [`families/${familyId}/profiles/${profileId}`]: {
        ...profile,
        name,
        username,
        active,
        updatedAt: now,
      },
      [`families/${familyId}/members/${createdUser.uid}`]: {
        profileId,
        role: profile.role === 'admin' ? 'admin' : 'member',
        active,
        username,
        createdAt: now,
      },
      [`userIndex/${createdUser.uid}`]: {
        familyId,
        profileId,
        role: profile.role === 'admin' ? 'admin' : 'member',
        active,
        username,
        createdAt: now,
      },
    };
    for (const oldUid of uids) {
      updates[`families/${familyId}/members/${oldUid}`] = null;
      updates[`userIndex/${oldUid}`] = null;
    }
    await update(ref(db), updates);
  } catch (error) {
    if (createdUser) await deleteUser(createdUser).catch(() => undefined);
    throw translateFamilyError(error);
  } finally {
    await cleanupSecondary(app, secondaryAuth);
  }
}


export interface AdminCredentialsInput {
  familyName: string;
  name: string;
  username: string;
  currentPassword: string;
  newPassword: string;
}

/**
 * Admin self-service: updates the admin's own Auth credentials and profile data
 * in place (keeps the same uid/profileId so all history stays attributed).
 */
export async function updateAdminCredentials(input: AdminCredentialsInput): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sessão expirada. Inicie sessão novamente.');
  if (!user.email) throw new Error('A sessão não tem e-mail associado.');

  const familyName = input.familyName.trim();
  if (familyName.length < 2) throw new Error('Indique um nome para a família.');
  const name = input.name.trim();
  const nameError = validateProfileName(name);
  if (nameError) throw new Error(nameError);
  const usernameError = validateUsername(input.username);
  if (usernameError) throw new Error(usernameError);
  if (!input.currentPassword) throw new Error('Indique a palavra-passe atual.');
  if (input.newPassword) {
    const passwordError = validatePassword(input.newPassword);
    if (passwordError) throw new Error(passwordError);
  }

  const { familyId, profileId } = await currentMembership();
  const profileSnapshot = await get(ref(db, `families/${familyId}/profiles/${profileId}`));
  if (!profileSnapshot.exists()) throw new Error('Perfil de administrador não encontrado.');

  const normalized = normalizeUsername(input.username);
  const email = user.email.endsWith('@familia.financasmt.app') ? usernameToEmail(normalized) : user.email;
  const finalPassword = input.newPassword || input.currentPassword;
  const finalPasswordError = user.email.toLowerCase() !== email ? validatePassword(finalPassword) : null;
  if (finalPasswordError) throw new Error(finalPasswordError);
  const now = Date.now();

  try {
    const credential = EmailAuthProvider.credential(user.email, input.currentPassword);
    await reauthenticateWithCredential(user, credential);
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';
    if (
      code === 'auth/wrong-password' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/invalid-login-credentials'
    ) {
      throw new Error('Palavra-passe atual incorreta.');
    }
    throw translateFamilyError(error);
  }

  const needsNewAuth = user.email.toLowerCase() !== email;
  if (needsNewAuth) {
    // This Firebase project requires e-mail verification before updateEmail(),
    // which is impossible for synthetic family usernames. Reissue the admin
    // auth account instead, keeping the same profileId/history.
    const { app, secondaryAuth } = createSecondaryAuth();
    let createdUser: User | null = null;
    try {
      const credential = await createUserWithEmailAndPassword(secondaryAuth, email, finalPassword);
      createdUser = credential.user;
      await updateProfile(createdUser, { displayName: name });
      const newUid = createdUser.uid;
      const updates: Record<string, unknown> = {
        [`families/${familyId}/meta/name`]: familyName,
        [`families/${familyId}/meta/adminUid`]: newUid,
        [`families/${familyId}/profiles/${profileId}/name`]: name,
        [`families/${familyId}/profiles/${profileId}/username`]: normalized,
        [`families/${familyId}/profiles/${profileId}/updatedAt`]: now,
        [`families/${familyId}/members/${newUid}`]: {
          profileId,
          role: 'admin',
          active: true,
          username: normalized,
          createdAt: now,
        },
        [`userIndex/${newUid}`]: {
          familyId,
          profileId,
          role: 'admin',
          active: true,
          username: normalized,
          createdAt: now,
        },
        [`families/${familyId}/members/${user.uid}`]: null,
        [`userIndex/${user.uid}`]: null,
      };
      await update(ref(db), updates);
    } catch (error) {
      if (createdUser) await deleteUser(createdUser).catch(() => undefined);
      throw translateFamilyError(error);
    } finally {
      await cleanupSecondary(app, secondaryAuth);
    }
    try {
      await signOut(auth);
      await signInWithEmailAndPassword(auth, email, finalPassword);
    } catch (error) {
      throw translateFamilyError(
        error,
        'Credenciais alteradas, mas não foi possível renovar a sessão. Inicie sessão com os novos dados.'
      );
    }
    return;
  }

  try {
    if (input.newPassword) {
      await updatePassword(user, input.newPassword);
    }
    await updateProfile(user, { displayName: name });
  } catch (error) {
    throw translateFamilyError(error);
  }

  const updates: Record<string, unknown> = {
    [`families/${familyId}/meta/name`]: familyName,
    [`families/${familyId}/profiles/${profileId}/name`]: name,
    [`families/${familyId}/profiles/${profileId}/username`]: normalized,
    [`families/${familyId}/profiles/${profileId}/updatedAt`]: now,
    [`families/${familyId}/members/${user.uid}/username`]: normalized,
    [`families/${familyId}/members/${user.uid}/updatedAt`]: now,
    [`userIndex/${user.uid}/username`]: normalized,
    [`userIndex/${user.uid}/updatedAt`]: now,
  };
  try {
    await update(ref(db), updates);
  } catch (error) {
    throw translateFamilyError(error);
  }
}

export async function setProfileVisibility(
  profileId: string,
  mode: VisibilityMode,
  selectedProfileIds: string[],
  _actorProfileId?: string
): Promise<void> {
  const { familyId } = await currentMembership();
  const profileIds: Record<string, true> = {};
  if (mode === 'restricted') {
    for (const id of selectedProfileIds) {
      if (id && id !== profileId) profileIds[id] = true;
    }
  }
  try {
    await update(ref(db, `families/${familyId}/visibility/${profileId}`), {
      mode,
      profileIds: mode === 'restricted' ? profileIds : null,
      updatedAt: Date.now(),
    });
  } catch (error) {
    throw translateFamilyError(error);
  }
}

export async function getFamilyProfilesOnce() {
  const { familyId } = await currentMembership(false);
  const snapshot = await get(ref(db, `families/${familyId}/profiles`));
  return toFamilyProfiles(snapshot.val());
}

export type { FamilyVisibility };
