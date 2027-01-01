// src/lib/passwordHash/firebaseScrypt.ts
//
// Firebase Authentication から持ち込んだハッシュ(Firebase の改変 scrypt)の形・鍵・計算。照合だけで、新しいパスワードには使わない。
// 計算の一次情報: https://github.com/firebase/scrypt の lib/scryptenc/scryptenc.c
//   scrypt(パスワード, 塩 + 区切り, N = 2^memCost, r = rounds, p = 1, 64 バイト)の先頭 32 バイトを鍵に、署名鍵を AES-256-CTR(初期値 0)で暗号化した物
// 鍵はプロジェクトごと。呼び手が渡し、ここは env も設定も読まない。保存の値は鍵そのものではなく指紋だけを持つ。説明は README「Firebase のハッシュ」

import * as nodeCrypto from "crypto";
import { promisify } from "util";

/** プロジェクトの鍵 4 つ(Firebase コンソールの「パスワード ハッシュのパラメータ」)。env の字面のまま渡せる。空・undefined = 無い */
export type FirebaseScryptKeys = {
  /** base64 か base64url */
  signerKey: string | undefined;
  /** base64 か base64url */
  saltSeparator: string | undefined;
  rounds: string | number | undefined;
  memCost: string | number | undefined;
};

/** 誤りの文に出す env の名前(上流の上書き src/config/lib/firebase.config.ts が読む名前) */
const ENV_NAMES = {
  signerKey: "FIREBASE_PASSWORD_HASH_SIGNER_KEY",
  saltSeparator: "FIREBASE_PASSWORD_HASH_SALT_SEPARATOR",
  rounds: "FIREBASE_PASSWORD_HASH_ROUNDS",
  memCost: "FIREBASE_PASSWORD_HASH_MEM_COST",
} as const satisfies Record<keyof FirebaseScryptKeys, string>;
const KEY_NAMES = Object.keys(ENV_NAMES) as (keyof FirebaseScryptKeys)[];

/** missing = 空の物がある / broken = 読めない・範囲の外 / mismatch = 保存の値を作った鍵と違う */
export type FirebaseScryptKeysProblem = "missing" | "broken" | "mismatch";

const PROBLEM_TEXTS: Record<FirebaseScryptKeysProblem, string> = {
  missing: "が空です",
  broken: "の値を読めません",
  mismatch: "が、保存のハッシュを作った Firebase のプロジェクトの鍵と違います",
};

/**
 * Firebase のハッシュを照らす鍵の誤り(こちらの設定の誤り。パスワード違いではない)。文は env の名前だけで、値は持たない。
 * 利用者に見せない: DomainError ではないので、ルートは一般の障害の文で答える
 */
export class FirebaseScryptKeysError extends Error {
  constructor(
    readonly problem: FirebaseScryptKeysProblem,
    fields: readonly (keyof FirebaseScryptKeys)[] = KEY_NAMES,
  ) {
    super(`passwordHash: Firebase のハッシュの鍵 ${fields.map((field) => ENV_NAMES[field]).join("・")} ${PROBLEM_TEXTS[problem]}`);
    this.name = "FirebaseScryptKeysError";
  }
}

/**
 * 受ける値の範囲。rounds と memCost は Firebase が受け付ける範囲
 * (https://firebase.google.com/docs/reference/admin/python/firebase_admin.auth の UserImportHash.scrypt)
 */
const LIMITS = {
  maxRounds: 8,
  maxMemCost: 14,
  maxSaltBytes: 64,
  maxSeparatorBytes: 64,
  /** digest は署名鍵と同じ長さ(Firebase の鍵は 64 バイト) */
  minDigestBytes: 16,
  maxDigestBytes: 128,
} as const;

/** scrypt が使ってよい記憶。上限の強さ(128 × 2^14 × 8 = 16 MiB)が通る大きさ */
const MAX_MEMORY_BYTES = 32 * 1024 * 1024;
const FINGERPRINT_BYTES = 8;

/** k = 鍵の指紋。salt・digest は詰め物なしの base64 */
const FORM = /^\$firebase-scrypt\$m=(\d{1,3}),r=(\d{1,3}),k=([A-Za-z0-9+/]{11})\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export type FirebaseScryptHash = {
  method: "firebase-scrypt";
  memCost: number;
  rounds: number;
  fingerprint: string;
  salt: Buffer;
  digest: Buffer;
};
type ProjectKeys = { signerKey: Buffer; saltSeparator: Buffer; rounds: number; memCost: number; fingerprint: string };

const scrypt = promisify(nodeCrypto.scrypt) as (
  password: string,
  salt: Buffer,
  keyLength: number,
  options: nodeCrypto.ScryptOptions,
) => Promise<Buffer>;

const toBase64 = (value: Buffer): string => value.toString("base64").replace(/=+$/, "");

/** base64 と base64url のどちらも読む(詰め物は有っても無くてもよい)。崩れた値は null */
function readBase64(value: string): Buffer | null {
  const plain = value.replace(/-/g, "+").replace(/_/g, "/").replace(/={1,2}$/, "");
  const decoded = Buffer.from(plain, "base64");
  return toBase64(decoded) === plain ? decoded : null;
}

const within = (value: number, min: number, max: number): boolean => Number.isInteger(value) && value >= min && value <= max;
const sized = (value: Buffer | null, min: number, max: number): value is Buffer => value !== null && within(value.length, min, max);

/** 鍵 4 つを読む。空・崩れた値は、その env の名前を言って投げる */
function readKeys(keys: FirebaseScryptKeys | undefined): ProjectKeys {
  const text = (field: keyof FirebaseScryptKeys) => String(keys?.[field] ?? "").trim();
  const missing = KEY_NAMES.filter((field) => text(field) === "");
  if (missing.length > 0) throw new FirebaseScryptKeysError("missing", missing);

  const signerKey = readBase64(text("signerKey"));
  const saltSeparator = readBase64(text("saltSeparator"));
  const [rounds, memCost] = [Number(text("rounds")), Number(text("memCost"))];
  const broken: (keyof FirebaseScryptKeys)[] = [];
  if (!sized(signerKey, LIMITS.minDigestBytes, LIMITS.maxDigestBytes)) broken.push("signerKey");
  if (!sized(saltSeparator, 1, LIMITS.maxSeparatorBytes)) broken.push("saltSeparator");
  if (!within(rounds, 1, LIMITS.maxRounds)) broken.push("rounds");
  if (!within(memCost, 1, LIMITS.maxMemCost)) broken.push("memCost");
  if (broken.length > 0 || !signerKey || !saltSeparator) throw new FirebaseScryptKeysError("broken", broken);

  // 読んだ後の値から作るので、base64 と base64url の書き方の違いでは変わらない
  const canonical = JSON.stringify(["firebase-scrypt", toBase64(signerKey), toBase64(saltSeparator), rounds, memCost]);
  const fingerprint = toBase64(nodeCrypto.createHash("sha256").update(canonical).digest().subarray(0, FINGERPRINT_BYTES));
  return { signerKey, saltSeparator, rounds, memCost, fingerprint };
}

/**
 * 鍵 4 つが使えるか・プロジェクトの物と同じかを、計算の前に確かめる。使えて同じなら null、ほかは投げずに誤りを返す
 * (空・読めない・違う env の名前つき)。base64 と base64url の書き方の違いは同じとみなす。
 * project を省くと読めるかだけを見る。project 自体が崩れていれば投げる(先に 1 つで確かめる)
 */
export function firebaseScryptKeysProblem(keys: FirebaseScryptKeys, project?: FirebaseScryptKeys): FirebaseScryptKeysError | null {
  let own: ProjectKeys;
  try {
    own = readKeys(keys);
  } catch (error) {
    if (error instanceof FirebaseScryptKeysError) return error;
    throw error;
  }
  if (!project) return null;
  const theirs = readKeys(project);
  const differs = (field: keyof FirebaseScryptKeys): boolean => {
    const [a, b] = [own[field], theirs[field]];
    return Buffer.isBuffer(a) && Buffer.isBuffer(b) ? !a.equals(b) : a !== b;
  };
  const different = KEY_NAMES.filter(differs);
  return different.length > 0 ? new FirebaseScryptKeysError("mismatch", different) : null;
}

/** 保存の値を読む。ほかの形・崩れた値・範囲の外の値は null */
export function parseFirebaseScryptHash(hash: string): FirebaseScryptHash | null {
  const form = FORM.exec(hash);
  if (!form) return null;
  const [memCost, rounds] = [Number(form[1]), Number(form[2])];
  const salt = readBase64(form[4]);
  const digest = readBase64(form[5]);
  if (
    !within(memCost, 1, LIMITS.maxMemCost) ||
    !within(rounds, 1, LIMITS.maxRounds) ||
    !sized(salt, 1, LIMITS.maxSaltBytes) ||
    !sized(digest, LIMITS.minDigestBytes, LIMITS.maxDigestBytes)
  ) {
    return null;
  }
  return { method: "firebase-scrypt", memCost, rounds, fingerprint: form[3], salt, digest };
}

/** パスワードから digest を作る。鍵が無い・読めない・保存の値を作った物と違う時は投げる(違う鍵では、正しいパスワードも合わない) */
export async function deriveFirebaseScrypt(
  password: string,
  stored: FirebaseScryptHash,
  keys: FirebaseScryptKeys | undefined,
): Promise<Buffer> {
  const project = readKeys(keys);
  if (project.fingerprint !== stored.fingerprint || project.signerKey.length !== stored.digest.length) {
    throw new FirebaseScryptKeysError("mismatch");
  }
  const derived = await scrypt(password, Buffer.concat([stored.salt, project.saltSeparator]), 64, {
    N: 2 ** stored.memCost,
    r: stored.rounds,
    p: 1,
    maxmem: MAX_MEMORY_BYTES,
  });
  const cipher = nodeCrypto.createCipheriv("aes-256-ctr", derived.subarray(0, 32), Buffer.alloc(16));
  return Buffer.concat([cipher.update(project.signerKey), cipher.final()]);
}

/**
 * Firebase から読んだ塩とハッシュ(base64 か base64url)を、保存の値にする(持ち込みの道具が使う)。
 * 崩れた値は投げる(文に値を入れない)。鍵の誤りは FirebaseScryptKeysError
 */
export function makeFirebaseScryptHash(source: { salt: string; hash: string }, keys: FirebaseScryptKeys): string {
  const project = readKeys(keys);
  const salt = readBase64(source.salt);
  const digest = readBase64(source.hash);
  if (!sized(salt, 1, LIMITS.maxSaltBytes)) {
    throw new Error("passwordHash: Firebase の塩を読めません(空・base64 でない・長さが範囲の外)");
  }
  if (!digest || digest.length !== project.signerKey.length) {
    throw new Error("passwordHash: Firebase のハッシュを読めません(空・base64 でない・長さが署名鍵と違う)");
  }
  return `$firebase-scrypt$m=${project.memCost},r=${project.rounds},k=${project.fingerprint}$${toBase64(salt)}$${toBase64(digest)}`;
}
