// scripts/operations/setup/lib.passwordKeys.ts — pnpm ops setup firebase-password-keys の本体(firebase-password-keys.ts が読み手と守りを渡す。テストは代役を渡す)
// Firebase から読んだパスワードのハッシュの鍵 4 つを env のファイルに書く。書き手は lib.envFile.mjs の writeEnvValue(1 つ)。
// 順: ファイルを確かめる → 鍵を読む → 違う名前だけを選ぶ → 書く物がある時だけ守り → 書く。断る時・書く物が無い時は本番の許可を使わない。
// 値は出さない: 報告の行は名前と「書いた / そのまま」だけ

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import type { FirebaseProjectPasswordHashKeys } from "@/lib/firebase/server";

import { parseEnvFile } from "../../workflow/backend-selection/lib.mjs";
import { writeEnvValue } from "./lib.envFile.mjs";

/** 書く env の名前(上流の上書き src/config/lib/firebase.config.ts の passwordHashKeys が読む名前) */
export const PASSWORD_KEY_NAMES = {
  signerKey: "FIREBASE_PASSWORD_HASH_SIGNER_KEY",
  saltSeparator: "FIREBASE_PASSWORD_HASH_SALT_SEPARATOR",
  rounds: "FIREBASE_PASSWORD_HASH_ROUNDS",
  memCost: "FIREBASE_PASSWORD_HASH_MEM_COST",
} as const satisfies Record<keyof FirebaseProjectPasswordHashKeys, string>;
const NAMES = Object.values(PASSWORD_KEY_NAMES);

const LABEL = "firebase-password-keys";
const NOTHING = "何も書いていません";

/** 同じ名の行の数(writeEnvValue が置き換える行と同じ見分け方) */
const linesOf = (text: string, name: string): number => text.split("\n").filter((line) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=`).test(line)).length;

/** 終わりの案内(何も書かなかった時も): 値が効くまでに人がすること */
const closingLines = (stage: string): string[] => [
  "次に: 動いているサーバーは、立て直すまで新しい値を読みません",
  stage === "production"
    ? "次に: この道具が書くのは手元のファイルだけです。Vercel には pnpm live がデプロイの前に、まだ無い名前を足します(値を入れ替える時は pnpm ops vercel env-add)"
    : `次に: 本番の env は別です。本番の値は --env production を付けてもう一度(今回は ${stage} だけ。Vercel にも書いていません)`,
];

export type PasswordKeysResult = { code: 0 | 1; lines: string[] };

export async function writePasswordKeys({
  root,
  envFile,
  stage,
  readKeys,
  confirmWrite,
}: {
  root: string;
  /** 書くファイル(守りが決めた .env.<段階>) */
  envFile: string;
  stage: string;
  readKeys: () => Promise<FirebaseProjectPasswordHashKeys>;
  /** 書く直前に 1 回だけ呼ぶ守り。通さない時は戻らない(投げるか終わる) */
  confirmWrite: () => void;
}): Promise<PasswordKeysResult> {
  const refuse = (reason: string): PasswordKeysResult => ({ code: 1, lines: [`${LABEL}: ${reason}。${NOTHING}`] });
  const file = path.resolve(root, envFile);
  if (!existsSync(file)) return refuse(`${envFile} がありません(pnpm ops setup env ${envFile} で作る)`);
  const text = readFileSync(file, "utf8");
  const current = parseEnvFile(text);
  if (current.get("APP_ENV") !== stage) return refuse(`${envFile} の段階の印 APP_ENV が ${stage} ではありません`);
  const doubled = NAMES.filter((name) => linesOf(text, name) > 1);
  if (doubled.length > 0) return refuse(`${envFile} に同じ名の行が 2 つ以上あります(${doubled.join(", ")})。1 つにしてからもう一度打つ`);

  const keys = await readKeys();
  const wanted = (Object.keys(PASSWORD_KEY_NAMES) as (keyof typeof PASSWORD_KEY_NAMES)[]).map((key) => ({ name: PASSWORD_KEY_NAMES[key], value: String(keys[key]) }));
  const differs = new Set(wanted.filter(({ name, value }) => current.get(name) !== value).map(({ name }) => name));
  if (differs.size > 0) {
    confirmWrite();
    for (const { name, value } of wanted) if (differs.has(name)) writeEnvValue(file, name, value);
  }

  const lines = NAMES.map((name) => `${LABEL}: ${name} ${differs.has(name) ? `を ${envFile} に書きました` : `は ${envFile} のまま(もう合っている)`}`);
  const localFile = `${envFile}.local`;
  const local = existsSync(path.resolve(root, localFile)) ? parseEnvFile(readFileSync(path.resolve(root, localFile), "utf8")) : new Map<string, string>();
  const shadowed = NAMES.filter((name) => local.has(name));
  if (shadowed.length > 0) lines.push(`注意: ${localFile} にも ${shadowed.join(", ")} があり、そちらが勝ちます(触っていません)`);
  lines.push(...closingLines(stage));
  return { code: 0, lines };
}
