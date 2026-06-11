import { initializeApp, getApps } from "firebase/app";
import { getDatabase } from "firebase/database";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyCtqrC6La8tkfxmFOqX-tsboyzECSh0_Zs",
  authDomain: "personalfineceapp.firebaseapp.com",
  databaseURL: "https://personalfineceapp-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "personalfineceapp",
  storageBucket: "personalfineceapp.firebasestorage.app",
  messagingSenderId: "321516502203",
  appId: "1:321516502203:web:52f49927c06bb1d9627d9e"
};

// Initialize Firebase
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];

// Use Realtime Database matching the Android app architecture
export const db = getDatabase(app);
export const auth = getAuth(app);
