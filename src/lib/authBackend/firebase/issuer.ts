// src/lib/authBackend/firebase/issuer.ts
// Firebase のアカウントの身元の発行元の字面。SDK も env も読まない(Firebase の鍵を外した後も使える)

/** Firebase Auth の ID トークンの iss の頭(後ろは projectId) */
const FIREBASE_ISSUER_PREFIX = "https://securetoken.google.com/";

/** そのプロジェクトのアカウントの発行元 */
export function firebaseAccountIssuer(projectId: string): string {
  return `${FIREBASE_ISSUER_PREFIX}${projectId}`;
}

/** Firebase のアカウントの発行元か(どの projectId でも) */
export function isFirebaseAccountIssuer(issuer: string): boolean {
  return issuer.startsWith(FIREBASE_ISSUER_PREFIX);
}
