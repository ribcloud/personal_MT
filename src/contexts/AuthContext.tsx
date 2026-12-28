import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import { onValue, ref } from 'firebase/database';
import { auth, db } from '../lib/firebase';
import { AccountProfile } from '../types';
import { clearSyncSession, setSyncSession } from '../lib/sync';
import { renameFamilyProfile } from '../lib/family-service';
import { runDueRecurringAutoLaunch } from '../lib/recurring';
import {
  normalizeVisibility,
  resolveAllowedActorIds,
  toFamilyProfiles,
  type FamilyProfile,
  type FamilyVisibility,
  type FamilyRole,
} from '../lib/family-utils';

interface UserIndex {
  uid: string;
  familyId: string;
  profileId: string;
  role: FamilyRole;
  active: boolean;
  username: string;
}

interface AuthContextType {
  currentUser: User | null;
  loading: boolean;
  accessError: string | null;
  clearAccessError: () => void;
  familyId: string | null;
  familyName: string;
  profile: FamilyProfile | null;
  profiles: FamilyProfile[];
  isAdmin: boolean;
  viewerProfileId: string | null;
  allowedActorProfileIds: string[];
  visibility: FamilyVisibility;
  /**
   * Compatibility shape used by screens: the family profile (not the Firebase
   * account) is the active identity for attribution and permissions.
   */
  activeProfile: AccountProfile | null;
  updateAccountName: (name: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  currentUser: null,
  loading: true,
  accessError: null,
  clearAccessError: () => {},
  familyId: null,
  familyName: 'Família',
  profile: null,
  profiles: [],
  isAdmin: false,
  viewerProfileId: null,
  allowedActorProfileIds: [],
  visibility: { mode: 'restricted', profileIds: {} },
  activeProfile: null,
  updateAccountName: async () => {},
});

export const useAuth = () => useContext(AuthContext);

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [index, setIndex] = useState<UserIndex | null>(null);
  const [profiles, setProfiles] = useState<FamilyProfile[]>([]);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [familyName, setFamilyName] = useState('Família');
  const [metaLoaded, setMetaLoaded] = useState(false);
  const [visibilityRaw, setVisibilityRaw] = useState<unknown>(null);
  const [visibilityLoaded, setVisibilityLoaded] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [appliedSessionKey, setAppliedSessionKey] = useState<string | null>(null);

  const clearAccessError = useCallback(() => setAccessError(null), []);

  const denyAccess = useCallback((message: string) => {
    setAccessError(message);
    setIndex(null);
    setProfiles([]);
    setProfilesLoaded(false);
    setMetaLoaded(false);
    setVisibilityRaw(null);
    setVisibilityLoaded(false);
    if (auth.currentUser) void signOut(auth).catch(() => undefined);
  }, []);

  useEffect(() => {
    let unsubscribe = () => {};
    try {
      unsubscribe = onAuthStateChanged(auth, (user) => {
        setCurrentUser(user);
        setAuthChecked(true);
        if (!user) {
          setIndex(null);
          setProfiles([]);
          setProfilesLoaded(false);
          setMetaLoaded(false);
          setVisibilityRaw(null);
          setVisibilityLoaded(false);
        }
      });
    } catch (error) {
      console.error('Firebase auth initialization error:', error);
      setAuthChecked(true);
    }
    return unsubscribe;
  }, []);

  // Resolve the family membership from userIndex/{uid}. Deactivated or
  // re-issued credentials lose their index and are signed out immediately.
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    const uid = currentUser.uid;
    setIndex(null);
    setProfiles([]);
    setProfilesLoaded(false);
    setMetaLoaded(false);
    setVisibilityRaw(null);
    setVisibilityLoaded(false);

    const unsubscribe = onValue(
      ref(db, `userIndex/${uid}`),
      (snapshot) => {
        if (!active) return;
        const raw = snapshot.val();
        if (
          !isRecord(raw) ||
          raw.active !== true ||
          typeof raw.familyId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(raw.familyId) ||
          typeof raw.profileId !== 'string' ||
          !raw.profileId
        ) {
          denyAccess('A sua conta não tem acesso ativo à família. Contacte o administrador.');
          return;
        }
        setIndex({
          uid,
          familyId: raw.familyId,
          profileId: raw.profileId,
          role: raw.role === 'admin' ? 'admin' : 'member',
          active: true,
          username: typeof raw.username === 'string' ? raw.username : '',
        });
      },
      () => {
        if (!active) return;
        denyAccess('Não foi possível validar o seu acesso à família.');
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [currentUser, denyAccess]);

  // Family data needed to render the session: profiles, name and visibility.
  const familyId = index?.familyId ?? null;
  const viewerProfileId = index?.profileId ?? null;

  useEffect(() => {
    if (!currentUser || !familyId || !viewerProfileId) return;
    let active = true;

    const unsubProfiles = onValue(
      ref(db, `families/${familyId}/profiles`),
      (snapshot) => {
        if (!active) return;
        setProfiles(toFamilyProfiles(snapshot.val()));
        setProfilesLoaded(true);
      },
      () => {
        if (active) denyAccess('Não foi possível carregar os perfis da família.');
      }
    );

    const unsubMeta = onValue(
      ref(db, `families/${familyId}/meta`),
      (snapshot) => {
        if (!active) return;
        const raw = snapshot.val();
        setFamilyName(
          isRecord(raw) && typeof raw.name === 'string' && raw.name.trim()
            ? raw.name
            : 'Família'
        );
        setMetaLoaded(true);
      },
      () => {
        if (active) denyAccess('Não foi possível carregar os dados da família.');
      }
    );

    const unsubVisibility = onValue(
      ref(db, `families/${familyId}/visibility/${viewerProfileId}`),
      (snapshot) => {
        if (!active) return;
        setVisibilityRaw(snapshot.val());
        setVisibilityLoaded(true);
      },
      () => {
        if (active) denyAccess('Não foi possível carregar as regras de visibilidade.');
      }
    );

    return () => {
      active = false;
      unsubProfiles();
      unsubMeta();
      unsubVisibility();
    };
  }, [currentUser, familyId, viewerProfileId, denyAccess]);

  const profile = useMemo<FamilyProfile | null>(() => {
    if (!viewerProfileId || !profilesLoaded) return null;
    return profiles.find((item) => item.id === viewerProfileId) ?? null;
  }, [profiles, profilesLoaded, viewerProfileId]);

  // If the admin deactivates or deletes this profile, drop the session.
  useEffect(() => {
    if (!currentUser || !index || !profilesLoaded) return;
    if (!profile || profile.active !== true || profile.deleted === true) {
      denyAccess('O seu perfil foi desativado ou removido. Contacte o administrador.');
    }
  }, [currentUser, index, profilesLoaded, profile, denyAccess]);

  const isAdmin = profile?.role === 'admin' || index?.role === 'admin';
  const visibility = useMemo(
    () =>
      visibilityRaw === null || visibilityRaw === undefined
        ? { mode: 'restricted' as const, profileIds: {} }
        : normalizeVisibility(visibilityRaw),
    [visibilityRaw]
  );

  const allowedActorProfileIds = useMemo<string[]>(() => {
    if (!viewerProfileId) return [];
    if (isAdmin) return profiles.map((item) => item.id);
    const activeProfiles = profiles.filter((item) => !item.deleted).map((item) => item.id);
    return resolveAllowedActorIds({
      role: 'member',
      viewerProfileId,
      visibility: { mode: visibility.mode, profileIds: visibility.profileIds },
      allProfileIds: activeProfiles,
    });
  }, [isAdmin, profiles, viewerProfileId, visibility]);

  const allowedKey = allowedActorProfileIds.join('|');
  const sessionReady = Boolean(
    currentUser &&
      index &&
      profile &&
      profile.active === true &&
      profile.deleted !== true &&
      profilesLoaded &&
      metaLoaded &&
      visibilityLoaded
  );

  const sessionKey =
    currentUser && index ? `${currentUser.uid}|${index.familyId}|${index.profileId}` : null;

  useEffect(() => {
    if (!sessionReady || !currentUser || !index || !sessionKey) return;
    setSyncSession({
      uid: currentUser.uid,
      familyId: index.familyId,
      profileId: index.profileId,
      role: index.role,
      allowedActorProfileIds,
    });
    setAppliedSessionKey(sessionKey);
  }, [
    sessionReady,
    currentUser,
    index,
    sessionKey,
    allowedKey,
    allowedActorProfileIds,
  ]);

  useEffect(() => {
    if (!currentUser || !appliedSessionKey || appliedSessionKey !== sessionKey) return;
    const uid = currentUser.uid;
    const run = () => {
      runDueRecurringAutoLaunch(uid).catch((err) => {
        console.error('Falha ao lançar recorrentes automáticos:', err);
      });
    };
    run();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') run();
    };
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', run);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentUser, appliedSessionKey, sessionKey]);

  useEffect(() => {
    if (!currentUser) return;
    const uid = currentUser.uid;
    return () => clearSyncSession(uid);
  }, [currentUser]);

  const updateAccountName = useCallback(
    async (name: string): Promise<void> => {
      if (!profile) throw new Error('Sessão inválida.');
      if (profile.role !== 'admin') {
        throw new Error('Apenas o administrador pode alterar o nome dos perfis.');
      }
      await renameFamilyProfile(profile.id, name);
    },
    [profile]
  );

  const activeProfile = useMemo<AccountProfile | null>(() => {
    if (!profile) return null;
    const nickname = profile.name.trim().split(/\s+/)[0] || profile.name;
    return {
      id: profile.id,
      name: profile.name,
      nickname,
      avatarPath: '',
      isAdmin: profile.role === 'admin',
    };
  }, [profile]);

  const loading =
    !authChecked ||
    Boolean(
      currentUser && (!sessionReady || !sessionKey || appliedSessionKey !== sessionKey)
    );

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        loading,
        accessError,
        clearAccessError,
        familyId,
        familyName,
        profile,
        profiles,
        isAdmin,
        viewerProfileId,
        allowedActorProfileIds,
        visibility,
        activeProfile,
        updateAccountName,
      }}
    >
      {loading ? (
        <div
          className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background text-text-primary"
          role="status"
          aria-live="polite"
        >
          <div className="w-10 h-10 rounded-full border-4 border-accent/30 border-t-accent animate-spin" />
          <p className="text-sm text-text-muted">A carregar a sua conta...</p>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};
