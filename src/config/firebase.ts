
import { initializeApp, getApp, getApps } from "firebase/app";
import * as AuthModule from "firebase/auth";
import type { Auth } from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

const firebaseConfig = {
  apiKey: "AIzaSyBJ6i51RFkrAqYlafIxLlTZ4aat2Buot5k",
  authDomain: "akademikdiluygulamasi.firebaseapp.com",
  projectId: "akademikdiluygulamasi",
  storageBucket: "akademikdiluygulamasi.firebasestorage.app",
  messagingSenderId: "84029265790",
  appId: "1:84029265790:web:5fb22d89a46e7ecd6d452f",
  measurementId: "G-N2MLF1SEDH",
};

const app = getApps().length === 0
  ? initializeApp(firebaseConfig)
  : getApp();

const { initializeAuth, getAuth } = AuthModule;

const getReactNativePersistence = (
  AuthModule as any
).getReactNativePersistence;

let auth: Auth;

try {
  if (typeof getReactNativePersistence === "function") {
    auth = initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } else {
    auth = getAuth(app);
  }
} catch (error: any) {
  if (error.code === "auth/already-initialized") {
    auth = getAuth(app);
  } else {
    throw error;
  }
}

const db = getFirestore(app);
const storage = getStorage(app);
const functions = getFunctions(app, "us-central1");

export { app, auth, db, storage, functions };
export default app;
