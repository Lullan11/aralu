import {
  getIdTokenResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebase.js';
import { collections } from './firestore.js';

// No se expone registro público. Las cuentas se crean desde una superficie administrativa segura.
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
export const signOutUser = () => signOut(auth);
export const observeAuth = (callback) => onAuthStateChanged(auth, callback);

export async function getCurrentUserProfile(user = auth.currentUser) {
  if (!user) return null;
  const snapshot = await getDoc(doc(db, collections.users, user.uid));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function getCurrentUserRole(user = auth.currentUser) {
  const profile = await getCurrentUserProfile(user);
  if (profile?.rol) return profile.rol;
  const token = await getIdTokenResult(user);
  return token.claims.rol || token.claims.role || null;
}

export function requireAuthenticatedUser(callback) {
  return observeAuth((user) => callback(user));
}
