// Lazy Firebase bootstrap. The SDK is dynamic-imported so demo mode
// (no VITE_FIREBASE_* env vars) never loads or needs it, and the build
// succeeds with no Firebase config present.
const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

export const hasFirebaseConfig = () =>
  Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

let cached = null;
/** @returns {Promise<{app, auth, db, authMod, fsMod}>} */
export function getFirebase() {
  if (!cached) {
    cached = (async () => {
      if (!hasFirebaseConfig()) throw new Error('Firebase env vars are not set (demo mode).');
      const [appMod, authMod, fsMod] = await Promise.all([
        import('firebase/app'), import('firebase/auth'), import('firebase/firestore'),
      ]);
      const app = appMod.initializeApp(firebaseConfig);
      return { app, auth: authMod.getAuth(app), db: fsMod.getFirestore(app), authMod, fsMod };
    })();
  }
  return cached;
}
