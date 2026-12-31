// src/lib/phoneVerificationBackend/adapter.ts
// 電話番号の確認の口(鍵 phoneVerification)の実装が持つ形と、操作が受け渡す値の型。
// 口の単位 = コードを送り、照合し、確かめた番号を返すまで。パスワードの持ち方(口 auth)とは独立で、番号をアカウントに結ばない。
// 送る側で 2 つの形があり、どちらも同じ型に収まる:
// - 提供元が送って照合する(firebase): start = { kind: "client" }、証し = 提供元のトークン
// - サーバーがコードを作って照合し、送信だけを業者に頼む: start = { kind: "sent" }、証し = challengeId とコード。実装は ./codeSender.ts の道具で作る

import type { BackendAdapter } from "@/lib/backends";

export type PhoneVerificationStartInput = {
  /** 番号を確かめる本人(ログイン中の利用者) */
  userId: string;
  /** E.164 の形(+81…) */
  phoneNumber: string;
  /** 送る人の IP。分からなければ null */
  ip: string | null;
  /** 同じ番号へもう一度送れるようになる時刻(送る間隔は呼び手が決める)。コードを送った結果の resendAt にそのまま返る */
  resendAt: Date;
};

/**
 * 始めた結果。HTTP で画面へそのまま返せる形(時刻は ISO 文字列)
 * - client: 画面の側の提供元の SDK がコードを送る(サーバーはまだ何も送っていない)
 * - sent: サーバーがコードを送った。expiresAt = コードの期限、resendAt = 送り直せる時刻
 */
export type PhoneVerificationStartResult =
  | { kind: "client" }
  | { kind: "sent"; challengeId: string; expiresAt: string; resendAt: string };

/** 画面の側が得る証し。token = 提供元が照合して出したトークン、code = サーバーが照合するコード */
export type PhoneVerificationProof =
  | { kind: "token"; token: string }
  | { kind: "code"; challengeId: string; code: string };

export type PhoneVerificationConfirmInput = {
  userId: string;
  /** 画面が確かめたと言う番号(E.164)。証しの番号と違えば mismatch で拒む */
  phoneNumber: string;
  proof: PhoneVerificationProof;
};

export type PhoneVerificationDiscardInput = {
  /** 提供元のアカウントがアプリの利用者の物か(accountId = users.id か、身元の行がある)。true なら消さない */
  isAppAccount(accountId: string): Promise<boolean>;
};

export type ConfirmedPhone = {
  /** 確かめた番号(E.164) */
  phoneNumber: string;
  /**
   * 確認のために提供元に出来た一時のアカウントを片づける。呼び手が自分の書き込みを終えた後に、成功でも失敗でも呼ぶ。
   * 投げない(失敗はログだけ)。一時のアカウントを作らない実装では何もしない。何度呼んでもよい
   */
  discard(input: PhoneVerificationDiscardInput): Promise<void>;
};

/** サーバーが照らすコードの 1 件。番号もコードも digest を通した値だけを持つ */
export type PhoneCodeRecord = {
  /** 続きの id(UUID) */
  id: string;
  userId: string;
  numberHash: string;
  codeHash: string;
  triesLeft: number;
  createdAt: Date;
  expiresAt: Date;
  /** 使った・送れなかった・新しいコードに替わった時刻。null = 生きている */
  endedAt: Date | null;
};

/**
 * サーバーが照らすコードの置き場。呼び手のドメインが表と秘密の上に作って bind に渡す(lib は表も秘密も知らない)。
 * takeTry と use は、それぞれ条件つきの 1 文の書き込みで行う(読んでから書くと、同時の要求が回数の上限と 1 回限りをすり抜ける)
 */
export type PhoneCodeStore = {
  /** サーバーの秘密を使う鍵つきの hash。番号もコードも桁が少なく、鍵の無い hash では総当たりで元が分かる。いつも同じ長さの文字列を返す */
  digest(value: string): string;
  create(record: Omit<PhoneCodeRecord, "endedAt">): Promise<void>;
  find(id: string): Promise<PhoneCodeRecord | null>;
  /** 生きていて回数が残る時だけ 1 回分を取り、残りの回数を返す。取れなければ null */
  takeTry(id: string, now: Date): Promise<number | null>;
  /** 生きている時だけ終わらせる。true = この呼び出しが終わらせた */
  use(id: string, now: Date): Promise<boolean>;
  end(id: string, now: Date): Promise<void>;
  /** その利用者の、createdAt より前に作った物を全部終わらせる */
  endOlder(target: { userId: string; createdAt: Date }, now: Date): Promise<void>;
};

export type PhoneVerificationOperations = {
  /** 送れる回数を超えた時は PhoneVerificationRateLimitedError、サーバーから送れなかった時は PhoneVerificationFailedError */
  start(input: PhoneVerificationStartInput): Promise<PhoneVerificationStartResult>;
  /**
   * 証しを照らす。通らなければ PhoneVerificationRejectedError、試せる回数を超えた時は PhoneVerificationRateLimitedError、
   * 扱わない種類の証しは PhoneVerificationUnsupportedError
   */
  confirm(input: PhoneVerificationConfirmInput): Promise<ConfirmedPhone>;
};

/**
 * サーバーの側の実装(<lib>/plugs/phoneVerification/<名前>.ts の export const adapter)。bind が操作を得るただ 1 つの道。
 * store を読み書きするのは、サーバーがコードを照合する形の実装だけ(firebase は触らない)
 */
export type PhoneVerificationAdapter = BackendAdapter & {
  bind(store: PhoneCodeStore): PhoneVerificationOperations;
};

export type PhoneVerificationClientStartInput = {
  /** E.164 の形(+81…) */
  phoneNumber: string;
  /** 提供元の人の確認(reCAPTCHA 等)を置く要素か、その id。使わない実装は無視する */
  container: string | HTMLElement;
  /** 人の確認の有効期限が切れた時に呼ぶ(任意)。呼ばれたら送り直す */
  onChallengeExpired?: () => void;
};

/**
 * コードを送った後の続き。
 * 呼び手は画面を離れる時(unmount)に必ず clear を呼ぶ: コードの誤り・通信の失敗の後は、もう一度試すために提供元の部品を残しているので、呼ばないと残り続ける
 */
export type PhoneVerificationChallenge = {
  /**
   * コードから証しを得る。証しはサーバーの confirm に渡す。
   * PhoneVerificationRejectedError の reason が invalid(コードの誤り)なら同じ続きで打ち直せ、
   * PhoneVerificationFailedError の reason が network(通信の失敗)なら同じ続きで試し直せる。
   * それ以外の失敗・成功・clear の後は続きが終わり、呼べば expired で拒む(送り直す)
   */
  confirm(code: string): Promise<PhoneVerificationProof>;
  /** 提供元の部品を片づける。何度呼んでもよい */
  clear(): void;
};

/**
 * 画面の側の操作の失敗は、どの実装でも PhoneVerificationRejectedError・PhoneVerificationRateLimitedError・
 * PhoneVerificationFailedError・PhoneVerificationUnsupportedError のどれかか、requestCode が投げた誤りそのまま
 */
export type PhoneVerificationClientOperations = {
  /** コードを送る。どの実装も先に requestCode を呼ぶ(呼び手のサーバーの回数の上限・宛先の国の決まりが送る前に効く) */
  start(input: PhoneVerificationClientStartInput): Promise<PhoneVerificationChallenge>;
};

/** 呼び手(ドメインの services/client)が渡すサーバーの操作(lib はアプリのルートを知らない) */
export type PhoneVerificationClientServer = {
  /** サーバーの start を呼び、結果をそのまま返す。投げた誤りは start からそのまま出る */
  requestCode(phoneNumber: string): Promise<PhoneVerificationStartResult>;
};

/** 画面の側の実装(<lib>/plugs/phoneVerificationClient/<名前>.ts の export const adapter)。bind が操作を得るただ 1 つの道 */
export type PhoneVerificationClientAdapter = BackendAdapter & {
  bind(server: PhoneVerificationClientServer): PhoneVerificationClientOperations;
};
