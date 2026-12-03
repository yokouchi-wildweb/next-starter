// src/lib/authBackend/adapter.ts
// 認証の口(選ぶ点 auth)の実装が持つ形と、操作が受け渡す値の型。
// 口が扱うのは「自社の資格」(メールとパスワード・メールリンク、D22)だけ。外部の提供元(ログイン・つなぐ用途)は増設点 connectionProviders の物で、ここに無い

import type { BackendAdapter } from "@/lib/backends";

/** 提供元の側のアカウント(提供元の id = accountId。今の users.provider_uid に当たる) */
/** 提供元のアカウントにつないだ外部の提供元の 1 つ(Firebase の providerData。providerId = google.com 等、uid = その提供元の id(Google の sub)) */
export type AuthLinkedProvider = { providerId: string; uid: string };

export type AuthAccount = {
  accountId: string;
  email: string | null;
  phoneNumber: string | null;
  disabled: boolean;
  /** つないだ外部の提供元(自前の実装は [])。身元の表の埋め戻しが Google の身元を作るのに読む(D102) */
  linkedProviders: AuthLinkedProvider[];
  /**
   * メールとパスワードでログインできるか(Firebase = providerData に password、自前 = パスワードの資格がある)。
   * パスワードを持つ人の判断はこれだけを読む(つないだ外部の提供元の有無では決めない)
   */
  hasPassword: boolean;
};

export type CreateAccountInput = {
  email: string;
  password: string;
  displayName?: string;
};

/** 渡した欄だけを変える。phoneNumber: null = 電話番号を外す */
export type UpdateAccountInput = {
  email?: string;
  password?: string;
  displayName?: string;
  phoneNumber?: string | null;
  disabled?: boolean;
};

/**
 * 照合する資格
 * - idToken: 画面の側で提供元にログインして得たトークン(Firebase の ID トークン等)。失効・無効化も拒む
 * - password: メールとパスワード(サーバーで照合する実装だけ)
 */
export type AuthCredential =
  | { kind: "idToken"; token: string }
  | { kind: "password"; email: string; password: string };

/**
 * 認証の手段の短い名前(セッションのクレーム amr の語彙。RFC 8176 の考えに倣う)
 * pwd = パスワード / link = メールのリンク / sms = 電話の確認コード / oauth = 外部の提供元のログイン / token = 発行済みのトークン(カスタムトークン等)
 */
export const AUTH_METHODS = ["pwd", "link", "sms", "oauth", "token"] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];

/** 自前(local)の資格の発行者の文字列(セッションのクレーム idn.iss。予約) */
export const LOCAL_AUTH_ISSUER = "local";

/**
 * 照合できた資格が示す身元。authTime = 提供元でログインした時刻(秒)、分からなければ null。
 * issuer = 身元の発行者(提供元のトークンの iss をそのまま。Firebase = https://securetoken.google.com/<projectId>、自前 = "local")、
 * (issuer, accountId) が身元の一意の鍵。method = その資格を得た手段(分からなければ null)
 */
export type VerifiedCredential = {
  accountId: string;
  email: string | null;
  phoneNumber: string | null;
  authTime: number | null;
  issuer: string;
  method: AuthMethod | null;
};

/** メールに載せるリンクの種類: signIn = メールリンクでのログイン / passwordReset / changeEmail = 新しいアドレスの確認 */
export type EmailLinkKind = "signIn" | "passwordReset" | "changeEmail";

export type CreateEmailLinkInput = {
  kind: EmailLinkKind;
  email: string;
  /** changeEmail だけ: 新しいアドレス */
  newEmail?: string;
  /** リンクを踏んだ後に戻る URL */
  continueUrl: string;
};

/** 口の操作。どの実装を選んでも呼び手は同じ操作を呼ぶ */
export type AuthOperations = {
  /** 同じメールのアカウントが在れば AuthAccountExistsError */
  createAccount(input: CreateAccountInput): Promise<{ accountId: string }>;
  /** 在らなければ AuthAccountNotFoundError。メール・電話のぶつかりは AuthAccountExistsError */
  updateAccount(accountId: string, input: UpdateAccountInput): Promise<void>;
  /** 在らなくても成功する(何度呼んでも同じ) */
  deleteAccount(accountId: string): Promise<void>;
  /** 在らなければ null */
  getAccount(accountId: string): Promise<AuthAccount | null>;
  /** 在らなければ null */
  findAccountByEmail(email: string): Promise<AuthAccount | null>;
  /** 通らなければ AuthCredentialRejectedError、実装が扱わない種類は AuthOperationUnsupportedError */
  verifyCredential(credential: AuthCredential): Promise<VerifiedCredential>;
  /**
   * この実装のアカウントの身元の発行元(セッションのクレーム idn.iss と同じ字面)。Firebase = https://securetoken.google.com/<projectId>、自前 = "local"。
   * 未設定は投げる(Firebase の projectId が無い時も)
   */
  accountIssuer(): string;
  /** 提供元の側のログインを失効させる(提供元のトークンを持たない実装では何もしない)。在らなくても成功する */
  revokeSessions(accountId: string): Promise<void>;
  /** リンクの URL を返す(送るのは呼び手)。扱わない実装は AuthOperationUnsupportedError */
  createEmailLink(input: CreateEmailLinkInput): Promise<string>;
};

/** 自前(local)の資格の記録。持ち主は呼び手(ドメインの表) */
export type LocalCredentialRecord = {
  accountId: string;
  email: string;
  /** @/lib/passwordHash の形(salt:key)。未設定 = null */
  passwordHash: string | null;
  displayName: string | null;
  phoneNumber: string | null;
  disabled: boolean;
};

/**
 * 自前の資格の読み書き。呼び手が自分の TX に束ねて渡す(D2: lib は DB を持たない)。
 * create は accountId を決めて返す。メールのぶつかりは呼び手の表の決まりで AuthAccountExistsError を投げてよい
 */
export type LocalCredentialStore = {
  findByEmail(email: string): Promise<LocalCredentialRecord | null>;
  findById(accountId: string): Promise<LocalCredentialRecord | null>;
  create(record: Omit<LocalCredentialRecord, "accountId">): Promise<{ accountId: string }>;
  update(accountId: string, patch: Partial<Omit<LocalCredentialRecord, "accountId">>): Promise<void>;
  delete(accountId: string): Promise<void>;
};

/**
 * 認証の口の実装(<lib>/plugs/auth/<名前>.ts の export const adapter)。
 * bind = 呼び手が自前の資格の読み書きを渡して操作を得る、ただ 1 つの道(D2)。自前の資格を読まない実装は store を使わない
 */
export type AuthAdapter = BackendAdapter & {
  bind(store: LocalCredentialStore): AuthOperations;
};
