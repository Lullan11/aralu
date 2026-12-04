import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where
} from 'firebase/firestore';
import { db } from '../config/firebase.js';

export const collections = Object.freeze({
  users: 'usuarios',
  funds: 'fondos',
  photos: 'fotografias',
  experiences: 'experiencias',
  qrDownloads: 'descargas_qr',
  audit: 'auditoria'
});

export function saveUserProfile(uid, data) {
  return setDoc(doc(db, collections.users, uid), {
    ...data,
    updatedAt: serverTimestamp()
  }, { merge: true });
}

export function createFund(data) {
  return addDoc(collection(db, collections.funds), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export function createPhoto(data) {
  return addDoc(collection(db, collections.photos), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export function createExperience(data) {
  return addDoc(collection(db, collections.experiences), {
    ...data,
    createdAt: serverTimestamp()
  });
}

export function recordQrDownload(data) {
  return addDoc(collection(db, collections.qrDownloads), {
    ...data,
    createdAt: serverTimestamp()
  });
}

export function createPublicDownload(token, data) {
  return setDoc(doc(db, collections.qrDownloads, token), {
    ...data,
    publico: true,
    createdAt: serverTimestamp()
  });
}

export async function getPublicDownload(token) {
  const snapshot = await getDoc(doc(db, collections.qrDownloads, token));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export function recordAudit(data) {
  return addDoc(collection(db, collections.audit), {
    ...data,
    createdAt: serverTimestamp()
  });
}

export async function listCollection(collectionName, sortField = 'createdAt') {
  const snapshot = await getDocs(query(collection(db, collectionName), orderBy(sortField, 'desc')));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export async function listPhotosByDocument(documento) {
  const snapshot = await getDocs(query(collection(db, collections.photos), where('documento', '==', documento)));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
}

export async function listPhotosWithoutOwner() {
  const snapshot = await getDocs(query(collection(db, collections.photos), where('sinDueno', '==', true)));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
}

export function updateDocument(collectionName, id, data) {
  return setDoc(doc(db, collectionName, id), {
    ...data,
    updatedAt: serverTimestamp()
  }, { merge: true });
}
