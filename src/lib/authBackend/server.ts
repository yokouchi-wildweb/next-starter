// src/lib/authBackend/server.ts
// 入口 "./server": 認証の口の使い口(選んだ実装・差し替え口)・自前の操作と照合(選択に依らずいつも、D20)・口の状態(server の点と画面の側の点 authClient)・発行元の見分け・誤り・
// 提供元の項目の型(読み手は生成物 src/wiring/authBackend.ts の connectionProviderRegistry)

export { getAuthAdapter, setAuthAdapterOverride } from "./override";
export { createLocalAuthOperations } from "./local/operations";
export { verifyOwnPassword } from "./local/verifyOwnPassword";
export { authBackendStatus } from "./backendStatus";
export { firebaseAccountIssuer } from "./firebase/issuer";
export { accountBaseOf, type AccountBase } from "./accountBase";
export { authClientBackendStatus } from "./clientBackendStatus";
export {
  AuthAccountExistsError,
  AuthAccountNotFoundError,
  AuthCredentialRejectedError,
  AuthOperationUnsupportedError,
} from "./errors";
export type {
  AuthAccount,
  AuthAdapter,
  AuthCredential,
  AuthOperations,
  CreateAccountInput,
  LocalCredentialRecord,
  LocalCredentialStore,
  UpdateAccountInput,
  VerifiedCredential,
  AuthMethod,
} from "./adapter";
export type {
  ConnectionEvent,
  ConnectionIdentity,
  ConnectionKey,
  ConnectionProof,
  ConnectionProvider,
  ConnectionProviderItem,
  ConnectionRequest,
  ConnectionVerifyInput,
  ConnectionWebhook,
} from "./connectionProviders/types";
export type { ConnectionProviderRegistry } from "./connectionProviders/registry";
export { LOGIN_USE } from "./connectionProviders/types";
export { AUTH_METHODS, LOCAL_AUTH_ISSUER } from "./adapter";
