// src/lib/authBackend/points.ts
// 型だけの入口: この地区の点の約束の型だけを出す。差す側の項目はここだけを型として読む(値は無い)。点の宣言: ./extensionPoints.ts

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
} from "./adapter";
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
