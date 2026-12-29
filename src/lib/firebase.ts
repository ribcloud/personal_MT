import { initializeApp, getApps } from "firebase/app";
import { getDatabase } from "firebase/database";
import { initializeAuth, indexedDBLocalPersistence, inMemoryPersistence } from "firebase/auth";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import type { FirebaseApp } from "firebase/app";

export function configureAppCheck(app: FirebaseApp) {
  const siteKey = import.meta.env.VITE_APP_CHECK_SITE_KEY;
  if (siteKey) initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
}

// The SaaS client must never fall back to the original family's project.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
// Initialize Firebase
const app = getApps().find(item => item.name === "[DEFAULT]") ?? initializeApp(firebaseConfig);
configureAppCheck(app);

// Use Realtime Database matching the Android app architecture
export const db = getDatabase(app);
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, inMemoryPersistence] });
