// src/lib/authBackend/server.ts
// 入口 "./server": 認証の口の使い口(選んだ実装・差し替え口)・自前の操作(選択に依らずいつも、D20)・口の状態(server の点と画面の側の点 authClient)・誤り

export { getAuthAdapter, setAuthAdapterOverride } from "./override";
export { createLocalAuthOperations } from "./local/operations";
export { authBackendStatus } from "./backendStatus";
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
  CreateEmailLinkInput,
  EmailLinkKind,
  LocalCredentialRecord,
  LocalCredentialStore,
  UpdateAccountInput,
  VerifiedCredential,
  AuthMethod,
} from "./adapter";
export { AUTH_METHODS, LOCAL_AUTH_ISSUER } from "./adapter";
