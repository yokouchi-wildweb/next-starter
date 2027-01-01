// src/lib/passwordHash/hash.ts
//
// パスワードのハッシュ。作るのは Argon2id(PHC の文字列、強さは値の中)、照合は値に書かれた強さで行う。
// 古い形(salt:key の scrypt)と Firebase から持ち込んだ形(./firebaseScrypt.ts)は照合だけ。形と上限の説明は README「API」

import * as nodeCrypto from "crypto";
import { promisify } from "util";

import { deriveFirebaseScrypt, parseFirebaseScryptHash, type FirebaseScryptHash, type FirebaseScryptKeys } from "./firebaseScrypt";

/** ハッシュの方式の名前 */
export type PasswordHashMethod = "argon2id" | "scrypt" | "firebase-scrypt";

/** 今作るハッシュの強さ(memory は KiB)。上げると、低い値で作ったハッシュは needsRehash が true になる */
const CURRENT = { memory: 19_456, passes: 2, lanes: 1, saltBytes: 16, digestBytes: 32 } as const;

/** 照合で受ける値の範囲。外の値は計算せずに「知らない形」とする(保存の値で資源を使い切らせない) */
const LIMITS = {
  maxMemory: 65_536,
  maxPasses: 4,
  maxLanes: 4,
  /** Argon2 の決まり: 記憶は並列の数の 8 倍以上 */
  minMemoryPerLane: 8,
  minSaltBytes: 8,
  maxSaltBytes: 64,
  minDigestBytes: 16,
  maxDigestBytes: 64,
} as const;

const ARGON2ID_FORM = /^\$argon2id\$v=19\$m=(\d{1,9}),t=(\d{1,9}),p=(\d{1,9})\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/** 古い形: salt(16 バイトの hex。文字列のまま鍵の計算に使う): key(64 バイトの hex) */
const SCRYPT_FORM = /^([0-9a-f]{32}):([0-9a-f]{128})$/;
const SCRYPT_KEY_BYTES = 64;

type Argon2Parameters = {
  message: string;
  nonce: Buffer;
  parallelism: number;
  tagLength: number;
  memory: number;
  passes: number;
};
type Argon2 = (
  algorithm: "argon2id",
  parameters: Argon2Parameters,
  callback: (error: Error | null, derivedKey: Buffer) => void,
) => void;

type Argon2idHash = { method: "argon2id"; memory: number; passes: number; lanes: number; salt: Buffer; digest: Buffer };
type ScryptHash = { method: "scrypt"; salt: string; digest: Buffer };

const scrypt = promisify(nodeCrypto.scrypt) as (password: string, salt: string, keyLength: number) => Promise<Buffer>;

/** Node の crypto.argon2(24.7 以上)。入っている @types/node に型が無いので、使う形だけをここで宣言する */
function argon2id(parameters: Argon2Parameters): Promise<Buffer> {
  const { argon2 } = nodeCrypto as unknown as { argon2?: Argon2 };
  if (!argon2) {
    throw new Error(`passwordHash: crypto.argon2 がありません(Node 24.7 以上が必要、今は ${process.version})`);
  }
  return new Promise((resolve, reject) => {
    argon2("argon2id", parameters, (error, derivedKey) => (error ? reject(error) : resolve(derivedKey)));
  });
}

const toBase64 = (value: Buffer): string => value.toString("base64").replace(/=+$/, "");

/** 正しい詰め物なしの base64 だけを読む。崩れた値は null */
function fromBase64(value: string): Buffer | null {
  const decoded = Buffer.from(value, "base64");
  return toBase64(decoded) === value ? decoded : null;
}

const within = (value: number, min: number, max: number): boolean => value >= min && value <= max;

/** 保存の値を読む。知らない形・崩れた値・範囲の外の値は null */
function parseHash(hash: string | null | undefined): Argon2idHash | ScryptHash | FirebaseScryptHash | null {
  if (!hash) return null;

  const old = SCRYPT_FORM.exec(hash);
  if (old) return { method: "scrypt", salt: old[1], digest: Buffer.from(old[2], "hex") };

  const phc = ARGON2ID_FORM.exec(hash);
  if (!phc) return parseFirebaseScryptHash(hash);
  const [memory, passes, lanes] = [Number(phc[1]), Number(phc[2]), Number(phc[3])];
  const salt = fromBase64(phc[4]);
  const digest = fromBase64(phc[5]);
  if (
    !salt ||
    !digest ||
    !within(lanes, 1, LIMITS.maxLanes) ||
    !within(passes, 1, LIMITS.maxPasses) ||
    !within(memory, LIMITS.minMemoryPerLane * lanes, LIMITS.maxMemory) ||
    !within(salt.length, LIMITS.minSaltBytes, LIMITS.maxSaltBytes) ||
    !within(digest.length, LIMITS.minDigestBytes, LIMITS.maxDigestBytes)
  ) {
    return null;
  }
  return { method: "argon2id", memory, passes, lanes, salt, digest };
}

/**
 * パスワードを Argon2id でハッシュ化する。
 */
export const hashPassword = async (password: string): Promise<string> => {
  const salt = nodeCrypto.randomBytes(CURRENT.saltBytes);
  const digest = await argon2id({
    message: password,
    nonce: salt,
    parallelism: CURRENT.lanes,
    tagLength: CURRENT.digestBytes,
    memory: CURRENT.memory,
    passes: CURRENT.passes,
  });
  return `$argon2id$v=19$m=${CURRENT.memory},t=${CURRENT.passes},p=${CURRENT.lanes}$${toBase64(salt)}$${toBase64(digest)}`;
};

/**
 * 任意の項目のハッシュ化(生成した schema の fieldType password が使う)。undefined = undefined(書かない)、null と空文字 = null(消す)
 */
export const hashPasswordPreservingNullish = async (value: string | null | undefined): Promise<string | null | undefined> => {
  if (value === undefined) return undefined;
  return value ? hashPassword(value) : null;
};

/** 保存の値の方式と強さで、パスワードから digest を作る */
function derive(
  password: string,
  stored: Argon2idHash | ScryptHash | FirebaseScryptHash,
  firebaseKeys: FirebaseScryptKeys | undefined,
): Promise<Buffer> {
  if (stored.method === "scrypt") return scrypt(password, stored.salt, SCRYPT_KEY_BYTES);
  if (stored.method === "firebase-scrypt") return deriveFirebaseScrypt(password, stored, firebaseKeys);
  return argon2id({
    message: password,
    nonce: stored.salt,
    parallelism: stored.lanes,
    tagLength: stored.digest.length,
    memory: stored.memory,
    passes: stored.passes,
  });
}

/**
 * ハッシュ化済みパスワードと平文パスワードを照合する。未設定・崩れた値・知らない形は false。
 * 計算そのものの失敗(古い Node・記憶の不足)は投げる: false にすると、正しいパスワードの人が誤りと数えられてロックされる。
 * firebaseKeys = Firebase から持ち込んだ形だけが使うプロジェクトの鍵。その形で鍵が無い・違う時も同じ理由で投げる(FirebaseScryptKeysError)
 */
export const verifyPassword = async (
  password: string,
  hashedPassword: string | null | undefined,
  firebaseKeys?: FirebaseScryptKeys,
): Promise<boolean> => {
  const stored = parseHash(hashedPassword);
  if (!stored) return false;
  return nodeCrypto.timingSafeEqual(await derive(password, stored, firebaseKeys), stored.digest);
};

/** ハッシュの方式。知らない形は null */
export const passwordHashMethodOf = (hash: string | null | undefined): PasswordHashMethod | null =>
  parseHash(hash)?.method ?? null;

/** 今の強さで作り直すべきか(古い形・Firebase の形、または今の値のどれかより弱い)。知らない形は false */
export const needsRehash = (hash: string | null | undefined): boolean => {
  const stored = parseHash(hash);
  if (!stored) return false;
  if (stored.method !== "argon2id") return true;
  return (
    stored.memory < CURRENT.memory ||
    stored.passes < CURRENT.passes ||
    stored.lanes < CURRENT.lanes ||
    stored.salt.length < CURRENT.saltBytes ||
    stored.digest.length < CURRENT.digestBytes
  );
};
