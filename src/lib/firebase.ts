import { initializeApp, getApps } from "firebase/app";
import { getDatabase } from "firebase/database";
import { getAuth } from "firebase/auth";

// A configuração web do Firebase é pública por design. As variáveis de ambiente
// permitem apontar para outro projeto; os valores abaixo mantêm o projeto atual
// a funcionar enquanto a migração para .env é feita.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyCtqrC6La8tkfxmFOqX-tsboyzECSh0_Zs",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "personalfineceapp.firebaseapp.com",
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    "https://personalfineceapp-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "personalfineceapp",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "personalfineceapp.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "321516502203",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:321516502203:web:52f49927c06bb1d9627d9e",
};

// Initialize Firebase
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];

// Use Realtime Database matching the Android app architecture
export const db = getDatabase(app);
export const auth = getAuth(app);
