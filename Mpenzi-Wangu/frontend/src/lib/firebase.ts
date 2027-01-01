import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeAuth, getAuth } from '@firebase/auth';
import * as FirebaseAuth from '@firebase/auth';
import { getFirestore, initializeFirestore, persistentLocalCache } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: "mpenzi-wangu.firebaseapp.com",
  projectId: "mpenzi-wangu",
  storageBucket: "mpenzi-wangu.firebasestorage.app",
  messagingSenderId: "501946343426",
  appId: "1:501946343426:web:c4faf5ad6d5f1c49fdc71b",
  measurementId: "G-WM7MQVJERX"
};

// Initialize Firebase App safely
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Prevent multiple initializeAuth calls during hot reloads or multiple imports
let auth: any;
try {
  const getReactNativePersistence = (FirebaseAuth as any).getReactNativePersistence;
  const persistence = getReactNativePersistence(AsyncStorage);
  auth = initializeAuth(app, { persistence });
} catch (error) {
  auth = getAuth(app);
}

export { auth };

// Keep a local cache so the app can read and queue writes without internet.
let database: ReturnType<typeof getFirestore>;
try {
  database = initializeFirestore(app, { localCache: persistentLocalCache() });
} catch {
  database = getFirestore(app);
}
export const db = database;