import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { ref, onValue, set } from 'firebase/database';
import { auth, db } from '../lib/firebase';
import { UserProfile } from '../types';

interface AuthContextType {
  currentUser: User | null;
  loading: boolean;
  activeProfile: UserProfile | null;
  profiles: UserProfile[];
  selectProfile: (profile: UserProfile, pin?: string) => boolean;
  refreshProfiles: () => void;
}

const AuthContext = createContext<AuthContextType>({ 
  currentUser: null, 
  loading: true,
  activeProfile: null,
  profiles: [],
  selectProfile: () => false,
  refreshProfiles: () => {}
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    let unsubscribeAuth = () => {};
    try {
      unsubscribeAuth = onAuthStateChanged(auth, (user) => {
        setCurrentUser(user);
        if (!user) {
          setProfiles([]);
          setActiveProfile(null);
          setLoading(false);
        }
      });
    } catch (e) {
      console.error("Firebase auth initialization error:", e);
      setLoading(false);
    }
    return unsubscribeAuth;
  }, []);

  // Listen to profiles once logged in
  useEffect(() => {
    if (!currentUser) return;

    const profilesRef = ref(db, `users/${currentUser.uid}/profiles`);
    const unsubscribeProfiles = onValue(profilesRef, async (snapshot) => {
      const data = snapshot.val();
      let list: UserProfile[] = [];
      if (data) {
        list = Array.isArray(data) ? data.filter(Boolean) : Object.values(data);
      }

      let needsDbUpdate = false;
      const idMap = new Map<string, UserProfile>();

      list.forEach((p) => {
        if (!p || !p.id) return;
        if (idMap.has(p.id)) {
          needsDbUpdate = true;
        }
        idMap.set(p.id, p);
      });

      list = Array.from(idMap.values());

      // If there are no profiles yet, create a neutral default profile.
      // Never auto-delete user profiles or force a known PIN: both are
      // destructive and were a security/UX bug in the previous version.
      if (list.length === 0) {
        const defaultProfile: UserProfile = {
          id: "admin-default",
          name: "Administrador",
          nickname: "Admin",
          avatarPath: "",
          isAdmin: true,
          requirePin: false,
          pin: "",
          isDeleted: false,
          updatedAt: Date.now()
        };
        list = [defaultProfile];
        needsDbUpdate = true;
      }

      if (needsDbUpdate) {
        // Fire and forget update
        set(ref(db, `users/${currentUser.uid}/profiles`), list).catch(console.error);
      }

      // Filter out deleted items before updating UI state
      const activeProfiles = list.filter(p => !p.isDeleted);
      setProfiles(activeProfiles);

      // Determine active profile from localStorage. Never silently unlock a
      // PIN-protected profile just because it is first in the list: prefer a
      // saved profile or an unprotected one.
      const savedProfileId = localStorage.getItem('activeProfileId');
      const savedProfile = activeProfiles.find(p => p.id.toString() === savedProfileId);
      const fallbackProfile = activeProfiles.find(p => !p.requirePin) || activeProfiles[0] || null;
      const active = savedProfile || fallbackProfile;
      
      if (active) {
        setActiveProfile(active);
        localStorage.setItem('activeProfileId', active.id.toString());
      } else {
        setActiveProfile(null);
      }
      setLoading(false);
    });

    return () => unsubscribeProfiles();
  }, [currentUser]);

  const selectProfile = (profile: UserProfile, pin?: string): boolean => {
    if (profile.requirePin && profile.pin) {
      // The modal in Sidebar collects the PIN as a masked field. Returning
      // false lets the caller show an inline error instead of a browser prompt.
      if (pin === undefined || pin !== profile.pin) {
        return false;
      }
    }
    setActiveProfile(profile);
    localStorage.setItem('activeProfileId', profile.id.toString());
    // Dispatch structural layout change event to re-render all subscribers properly
    window.dispatchEvent(new Event('profile-changed'));
    return true;
  };

  const refreshProfiles = () => {
    if (!currentUser) return;
    // Just re-triggers state mapping
    const savedProfileId = localStorage.getItem('activeProfileId');
    const active = profiles.find(p => p.id.toString() === savedProfileId)
      || profiles.find(p => !p.requirePin)
      || profiles[0]
      || null;
    setActiveProfile(active);
  };

  return (
    <AuthContext.Provider value={{ currentUser, loading, activeProfile, profiles, selectProfile, refreshProfiles }}>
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
