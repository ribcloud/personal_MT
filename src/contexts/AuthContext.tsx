import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { ref, onValue, set, get } from 'firebase/database';
import { auth, db } from '../lib/firebase';
import { UserProfile } from '../types';

interface AuthContextType {
  currentUser: User | null;
  loading: boolean;
  activeProfile: UserProfile | null;
  profiles: UserProfile[];
  selectProfile: (profile: UserProfile) => boolean;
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
      
      list.forEach(p => {
        // Soft-delete old João profile and duplicate android admin
        if (p.id === 'joao-default' || p.name === 'João Manuel' || p.nickname === 'João' || p.id === 'admin_profile' || p.name === 'Administrador' || p.nickname === 'Admin') {
          if (!p.isDeleted) {
            p.isDeleted = true;
            p.updatedAt = Date.now();
            needsDbUpdate = true;
          }
        }
        
        if (idMap.has(p.id)) {
           needsDbUpdate = true;
        }
        
        // Ensure Ribeiro Jr exists and is admin
        if (p.id === 'admin-default') {
           p.isAdmin = true;
           p.name = "Ribeiro Jr";
           p.nickname = "Ribeiro";
           p.pin = "3121";
           p.requirePin = true;
        }

        idMap.set(p.id, p);
      });
      
      list = Array.from(idMap.values());

      // If absolutely no profiles, initialize admin "Ribeiro Jr" profile
      if (list.length === 0) {
        const defaultProfile: UserProfile = {
          id: "admin-default",
          name: "Ribeiro Jr",
          nickname: "Ribeiro",
          avatarPath: "",
          isAdmin: true,
          requirePin: true,
          pin: "3121",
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

      // Determine active profile from localStorage
      const savedProfileId = localStorage.getItem('activeProfileId');
      const active = activeProfiles.find(p => p.id.toString() === savedProfileId) || activeProfiles[0] || null;
      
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

  const selectProfile = (profile: UserProfile): boolean => {
    if (profile.requirePin) {
      const enteredPin = prompt(`Insira o PIN para o perfil ${profile.nickname}:`);
      if (enteredPin !== profile.pin) {
        alert("PIN incorreto.");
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
    const active = profiles.find(p => p.id.toString() === savedProfileId) || profiles[0] || null;
    setActiveProfile(active);
  };

  return (
    <AuthContext.Provider value={{ currentUser, loading, activeProfile, profiles, selectProfile, refreshProfiles }}>
      {!loading && children}
    </AuthContext.Provider>
  );
};
