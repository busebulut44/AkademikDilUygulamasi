
import { initializeApp, getApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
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

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, "us-central1");

export default app;
