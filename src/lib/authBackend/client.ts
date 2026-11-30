// src/lib/authBackend/client.ts
// 入口 "./client": 認証の口の画面の側の使い口(選んだ実装・差し替え口)・誤り・型。
// 選んだ実装がブラウザの SDK を使う物でも、SDK は操作を呼んだ時に初めて読む。node・firebase-admin・サーバーの物は読まない

export { getAuthClientAdapter, setAuthClientAdapterOverride } from "./clientOverride";
export {
  AuthAccountExistsError,
  AuthAccountNotFoundError,
  AuthCredentialRejectedError,
  AuthOperationUnsupportedError,
} from "./errors";
export type {
  ActionCodeInfo,
  ActionCodeOperation,
  AuthClientAdapter,
  AuthClientAppSession,
  AuthClientOperations,
  AuthClientSession,
  AuthClientSignIn,
  ChangePasswordInput,
  EmailLinkSignInInput,
  PasswordSignInInput,
  PhoneLinkChallenge,
  PhoneLinkInput,
} from "./clientAdapter";
