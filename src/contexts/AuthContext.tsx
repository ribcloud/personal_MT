import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged, updateProfile } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { AccountProfile } from '../types';

interface AuthContextType {
  currentUser: User | null;
  loading: boolean;
  /**
   * The signed-in Firebase account, represented with the AccountProfile shape
   * so existing screens can keep using profileId/name/nickname.
   * With one Firebase account per person there is no profile switching and
   * no local PIN: the account itself is the security boundary.
   */
  activeProfile: AccountProfile | null;
  updateAccountName: (name: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  currentUser: null,
  loading: true,
  activeProfile: null,
  updateAccountName: async () => {},
});

export const useAuth = () => useContext(AuthContext);

function fallbackName(user: User | null): string {
  const display = user?.displayName?.trim();
  if (display) return display;
  const emailPrefix = user?.email?.split('@')[0]?.trim();
  return emailPrefix || 'Utilizador';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [accountName, setAccountName] = useState('');

  useEffect(() => {
    let unsubscribeAuth = () => {};
    try {
      unsubscribeAuth = onAuthStateChanged(auth, (user) => {
        setCurrentUser(user);
        setAccountName(user?.displayName?.trim() || '');
        setLoading(false);
      });
    } catch (e) {
      console.error('Firebase auth initialization error:', e);
      setLoading(false);
    }
    return unsubscribeAuth;
  }, []);

  const updateAccountName = async (name: string): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sessão expirada. Inicie sessão novamente.');
    const trimmed = name.trim();
    if (!trimmed) throw new Error('O nome não pode estar vazio.');
    if (trimmed.length > 80) throw new Error('O nome deve ter menos de 80 caracteres.');
    await updateProfile(user, { displayName: trimmed });
    setAccountName(trimmed);
  };

  const activeProfile = useMemo<AccountProfile | null>(() => {
    if (!currentUser) return null;
    const name = accountName || fallbackName(currentUser);
    return {
      id: currentUser.uid,
      name,
      nickname: name.split(/\s+/)[0] || name,
      avatarPath: currentUser.photoURL || '',
      isAdmin: true,
    };
  }, [currentUser, accountName]);

  return (
    <AuthContext.Provider value={{ currentUser, loading, activeProfile, updateAccountName }}>
      {loading ? (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background text-text-primary" role="status" aria-live="polite">
          <div className="w-10 h-10 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
          <p className="text-sm text-text-muted">A carregar a sua conta...</p>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};
