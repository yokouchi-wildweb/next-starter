// src/lib/authBackend/server.ts
// 入口 "./server": 自前のパスワードの照合・発行元の見分け・身元の言葉・誤り・
// 提供元の項目の型(読み手は生成物 src/wiring/authBackend.ts の connectionProviderRegistry)

export { verifyOwnPassword } from "./local/verifyOwnPassword";
export { firebaseAccountIssuer } from "./firebase/issuer";
export { accountBaseOf, type AccountBase } from "./accountBase";
export { AuthCredentialRejectedError } from "./errors";
export { AUTH_METHODS, LOCAL_AUTH_ISSUER, type AuthMethod, type VerifiedCredential } from "./identity";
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
