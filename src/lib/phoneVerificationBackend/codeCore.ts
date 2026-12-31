// src/lib/phoneVerificationBackend/codeCore.ts
// サーバーがコードを作って照合する形の核: コードを作る・送る前に記録する・照らす・終わらせる。
// 記録の置き場(store)・送り方(deliver)は受け取る。文言・回数の上限・宛先の国は呼び手のドメインの物。
// 入口 "." は画面の側からも読めるので、node の部品を使わず Web Crypto だけを使う

import { isBackendNotConfiguredError } from "@/lib/errors";

import type { ConfirmedPhone, PhoneCodeStore, PhoneVerificationConfirmInput, PhoneVerificationStartInput, PhoneVerificationStartResult } from "./adapter";
import { errorName } from "./errorName";
import { PhoneVerificationFailedError, PhoneVerificationRateLimitedError, PhoneVerificationRejectedError, PhoneVerificationUnsupportedError } from "./errors";

export const PHONE_CODE_LENGTH = 6;
export const PHONE_CODE_TTL_SECONDS = 5 * 60;
/** 1 つのコードを試せる回数。5 回目が正しければ通り、5 回目の誤りから後は exhausted */
export const PHONE_CODE_MAX_TRIES = 5;

export type PhoneCodeMessage = { phoneNumber: string; code: string; expiresAt: Date };

/**
 * コードを届ける。業者が受け付けたら返り、受け付けなければ投げる。
 * 回数の上限は PhoneVerificationRateLimitedError、番号の誤りは PhoneVerificationFailedError("invalidNumber")。ほかの誤りは unavailable になる
 */
export type DeliverPhoneCode = (message: PhoneCodeMessage) => Promise<void>;

export type PhoneCodeCoreOptions = {
  /** 実装の名前(誤りとログに出す) */
  implementation: string;
  deliver: DeliverPhoneCode;
  store: PhoneCodeStore;
  now: () => number;
};

const CODE_COUNT = 10 ** PHONE_CODE_LENGTH;
/** 32 bit の乱数のうち、余りが偏らない範囲 */
const EVEN_RANGE = Math.floor(2 ** 32 / CODE_COUNT) * CODE_COUNT;

/** 000000〜999999 を同じ確率で(先頭の 0 も残す) */
export function generatePhoneCode(): string {
  const random = new Uint32Array(1);
  do {
    crypto.getRandomValues(random);
  } while (random[0] >= EVEN_RANGE);
  return String(random[0] % CODE_COUNT).padStart(PHONE_CODE_LENGTH, "0");
}

/** 違いの位置で掛かる時間が変わらない比較(どちらも同じ長さの鍵つきの hash) */
function sameDigest(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// 続きの id も混ぜる: 同じ番号・同じコードの行どうしが、hash の一致で分からない
const numberDigest = (store: PhoneCodeStore, id: string, phoneNumber: string) => store.digest(`number:${id}:${phoneNumber}`);
const codeDigest = (store: PhoneCodeStore, id: string, code: string) => store.digest(`code:${id}:${code}`);

/** 送れなかった理由を口の誤りにする。業者の誤りの文には番号・コードが入りうるので、cause を付けず作り直す */
function deliveryFailure(error: unknown): Error {
  if (error instanceof PhoneVerificationRateLimitedError) return new PhoneVerificationRateLimitedError(error.retryAt);
  if (error instanceof PhoneVerificationFailedError && error.reason === "invalidNumber") return new PhoneVerificationFailedError("invalidNumber");
  // 設定が無い誤りは env の名前だけを持つ。障害に見せず、そのまま返す
  if (isBackendNotConfiguredError(error)) return error;
  return new PhoneVerificationFailedError("unavailable");
}

export async function startPhoneCode(
  { implementation, deliver, store, now }: PhoneCodeCoreOptions,
  { userId, phoneNumber, resendAt }: PhoneVerificationStartInput,
): Promise<PhoneVerificationStartResult> {
  const id = crypto.randomUUID();
  const code = generatePhoneCode();
  const createdAt = new Date(now());
  const expiresAt = new Date(createdAt.getTime() + PHONE_CODE_TTL_SECONDS * 1000);
  await store.create({
    id,
    userId,
    numberHash: numberDigest(store, id, phoneNumber),
    codeHash: codeDigest(store, id, code),
    triesLeft: PHONE_CODE_MAX_TRIES,
    createdAt,
    expiresAt,
  });

  try {
    await deliver({ phoneNumber, code, expiresAt });
  } catch (error) {
    console.warn("[phoneVerificationBackend] failed to deliver the code", { implementation, error: errorName(error) });
    // 新しい方だけを終える。前に届いたコードは期限まで使える
    try {
      await store.end(id, new Date(now()));
    } catch (endError) {
      // この続きの id は誰にも渡らないので、終えられなくても使えない
      console.warn("[phoneVerificationBackend] failed to end the undelivered code", { implementation, error: errorName(endError) });
    }
    throw deliveryFailure(error);
  }

  await store.endOlder({ userId, createdAt }, new Date(now()));
  return { kind: "sent", challengeId: id, expiresAt: expiresAt.toISOString(), resendAt: resendAt.toISOString() };
}

export async function confirmPhoneCode(
  { implementation, store, now }: PhoneCodeCoreOptions,
  { userId, phoneNumber, proof }: PhoneVerificationConfirmInput,
): Promise<ConfirmedPhone> {
  if (proof.kind !== "code") throw new PhoneVerificationUnsupportedError(implementation, `confirm(${proof.kind})`);
  // 形の違う id を uuid の列に渡すと DB の誤りになる
  const challenge = UUID.test(proof.challengeId) ? await store.find(proof.challengeId) : null;
  if (!challenge) throw new PhoneVerificationRejectedError("invalid");
  const { id } = challenge;
  if (challenge.userId !== userId || !sameDigest(challenge.numberHash, numberDigest(store, id, phoneNumber))) {
    throw new PhoneVerificationRejectedError("mismatch");
  }
  const at = new Date(now());
  if (challenge.endedAt || challenge.expiresAt <= at) throw new PhoneVerificationRejectedError("expired");

  // 比べる前に 1 回分を取る: 同時に何本来ても、比べるのは残りの回数まで
  const triesLeft = await store.takeTry(id, at);
  if (triesLeft === null) {
    // 取れないのは、使い切ったか、読んだ後に終わったか
    const latest = await store.find(id);
    throw new PhoneVerificationRejectedError(!latest || latest.endedAt ? "expired" : "exhausted");
  }
  if (!sameDigest(challenge.codeHash, codeDigest(store, id, proof.code))) {
    throw new PhoneVerificationRejectedError(triesLeft === 0 ? "exhausted" : "invalid");
  }
  // 同時の正しい答えのうち、終わらせた 1 本だけを通す
  if (!(await store.use(id, at))) throw new PhoneVerificationRejectedError("expired");
  // 提供元にアカウントを作らないので片づける物は無い
  return { phoneNumber, discard: async () => {} };
}
