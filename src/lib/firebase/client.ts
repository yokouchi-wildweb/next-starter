// src/lib/firebase/client.ts
// 入口 "./client": ブラウザの Firebase SDK(読み込むと app を初期化する)。app・auth・fstore・Analytics(根の layout が描く常駐の FirebaseAnalytics も)・Auth のアクションコード・メールリンク。
export { app, auth, fstore, isFirebaseClientConfigured } from "./client/app";
export { firebaseClientNotConfigured } from "./client/notConfigured";
export { getFirebaseAnalytics, trackEvent, trackPageView } from "./client/analytics";
export { FirebaseAnalytics } from "./client/FirebaseAnalytics";
