// src/lib/authBackend/clientAdapter.ts
// 認証の口の画面の側(選ぶ点 authClient)の実装が持つ形と、操作が受け渡す値の型。
// 口が扱うのは「自社の資格」(メールとパスワード・メールリンク・電話番号の確認)と、サーバーが発行したトークンでのログインだけ。
// 外部の提供元でのログインの開始(OAuth 等)はここに無い

import type { BackendAdapter } from "@/lib/backends";

/** 画面の側で今ログインしている提供元のアカウント(accountId = 提供元の id。サーバーの側の AuthAccount.accountId と同じ物) */
export type AuthClientSession = {
  accountId: string;
  email: string | null;
  phoneNumber: string | null;
};

/**
 * ログインの結果
 * - idToken: サーバーの verifyCredential({ kind: "idToken" }) に渡してアプリのセッションを作るトークン。
 *   null = 実装がもうアプリのセッションを作った(local。渡すトークンは無い)
 * - app: 実装がアプリのセッションの操作でログインした時、その操作が返した結果 R(呼び手の物をそのまま通す)。
 *   提供元でログインした時は null(R の既定 never = いつも null)
 */
export type AuthClientSignIn<R = never> = {
  session: AuthClientSession;
  idToken: string | null;
  app: R | null;
};

export type PasswordSignInInput = {
  email: string;
  password: string;
};

/** アクションコード(メールのリンクに付く確認のコード)の種類 */
export type ActionCodeOperation = "passwordReset" | "changeEmail" | "signIn" | "verifyEmail" | "other";

/** アクションコードが示すこと。changeEmail では email = 新しいアドレス、previousEmail = 変更前 */
export type ActionCodeInfo = {
  operation: ActionCodeOperation;
  email: string | null;
  previousEmail: string | null;
};

export type ChangePasswordInput = {
  /** 今のアカウントのメール(今のパスワードで本人を確かめ直す) */
  email: string;
  currentPassword: string;
  newPassword: string;
};

export type EmailLinkSignInInput = {
  email: string;
  /** 踏んだリンクの URL */
  url: string;
};

/**
 * 電話番号を今のアカウントに結ぶ
 * - mode: add = まだ無い電話番号を足す / replace = 今の電話番号を外して付け替える
 * - challengeContainer: 提供元の人の確認(reCAPTCHA 等)を置く要素か、その id。見えない確認なら空の要素でよい
 */
export type PhoneLinkInput = {
  /** E.164 の形(+81…) */
  phoneNumber: string;
  mode: "add" | "replace";
  challengeContainer: string | HTMLElement;
  /** 人の確認(reCAPTCHA 等)の有効期限が切れた時に呼ぶ(任意)。呼ばれたら確認のコードを送り直す */
  onChallengeExpired?: () => void;
};

/** 確認のコードを送った後の続き。confirm でコードを照らして結ぶ。clear で人の確認の部品を片づける(何度呼んでもよい) */
export type PhoneLinkChallenge = {
  confirm(code: string): Promise<AuthClientSignIn>;
  clear(): void;
};

/**
 * 画面の側の口の操作。どの実装を選んでも呼び手は同じ操作を呼ぶ。扱わない操作は AuthOperationUnsupportedError。
 * R = bind で渡したアプリのセッションの操作のログインの結果(signInWithPassword の app で返る)
 */
export type AuthClientOperations<R = never> = {
  /** 誤り・在らない・無効化されたアカウントは AuthCredentialRejectedError */
  signInWithPassword(input: PasswordSignInInput): Promise<AuthClientSignIn<R>>;
  /** サーバーが発行したトークン(Firebase のカスタムトークン等)で提供元にログインする。通らなければ AuthCredentialRejectedError */
  signInWithToken(token: string): Promise<AuthClientSession>;
  /** ログインしていなくても成功する */
  signOut(): Promise<void>;
  /** 今のログインの変わり目を聞く。listener は今の状態ですぐ 1 回呼ばれる。戻り値 = 聞くのをやめる */
  observeSession(listener: (session: AuthClientSession | null) => void): () => void;
  /** 今のログインのトークン(ログインしていなければ null)。refresh: true = 提供元から読み直して新しいトークンを得る */
  getIdToken(options?: { refresh?: boolean }): Promise<string | null>;
  /** パスワードの再設定のコードを確かめ、対象のメールを返す。無効・期限切れは AuthCredentialRejectedError */
  verifyPasswordResetCode(code: string): Promise<string>;
  /** 無効・期限切れのコードは AuthCredentialRejectedError */
  confirmPasswordReset(code: string, newPassword: string): Promise<void>;
  /** 無効・期限切れのコードは AuthCredentialRejectedError */
  checkActionCode(code: string): Promise<ActionCodeInfo>;
  /** コードを適用する(メールの変更の確定など)。無効・期限切れは AuthCredentialRejectedError */
  applyActionCode(code: string): Promise<void>;
  /** URL がメールリンクでのログインのリンクか(同期、通信しない) */
  isEmailSignInLink(url: string): boolean;
  /** メールリンクでログインする。リンクでない・無効は AuthCredentialRejectedError */
  signInWithEmailLink(input: EmailLinkSignInInput): Promise<AuthClientSignIn>;
  /** 今のパスワードで確かめ直してから変える。今のパスワードの誤りは AuthCredentialRejectedError */
  changePassword(input: ChangePasswordInput): Promise<void>;
  /** 確認のコードを送る。番号が別のアカウントで使われていれば(送る時か confirm で)AuthAccountExistsError("phoneNumber") */
  linkPhoneNumber(input: PhoneLinkInput): Promise<PhoneLinkChallenge>;
};

/**
 * アプリのセッションの操作。呼び手(ドメインの services/client)が渡す(lib はアプリのルートを知らない)。
 * 提供元のトークンを持たない実装(local)が、ログイン・ログアウトをアプリのセッションで行うのに使う。
 * R = ログインの結果のうち呼び手が要る物(lib は中を見ず、AuthClientSignIn.app でそのまま返す)
 */
export type AuthClientAppSession<R = void> = {
  /** アプリにパスワードでログインし、セッションを作る。資格の誤りは AuthCredentialRejectedError で投げる */
  signInWithPassword(input: PasswordSignInInput): Promise<{ session: AuthClientSession; result: R }>;
  /** アプリのセッションを終える */
  signOut(): Promise<void>;
};

/**
 * 画面の側の口の実装(<lib>/plugs/authClient/<名前>.ts の export const adapter)。
 * bind = 呼び手がアプリのセッションの操作を渡して操作を得る、ただ 1 つの道。アプリのセッションを使わない実装(firebase)は無視する
 */
export type AuthClientAdapter = BackendAdapter & {
  bind<R>(app: AuthClientAppSession<R>): AuthClientOperations<R>;
};
