// scripts/operations/setup/env.ts
//
// env ファイルの初期生成 (pnpm ops setup env [ファイル名] [--offline])。引数なし = .env.development と .env.production の 2 つ(env の規則)。
// 冪等: 対象ファイルが既に存在すれば上書きしない。作った秘密の鍵 (下の 4) のうち、無いか空の鍵だけを足す
//       (値の入った鍵・APP_BASE_URL・ほかの行は触らない。新しい鍵が増えた後の取り込みで打てば足りない鍵が入る)。
//
// やること:
//   1. .env.example → .env.development と .env.production (引数で 1 つに絞れる) のコピー
//   2. 段階の印 APP_ENV をファイル名に合わせて書く (.env.staging* → staging / .env.production* → production / ほか → development。@/lib/appEnv)
//   3. 最小構成で dev サーバーを起動するのに必要な値を埋める
//      - APP_BASE_URL     = http://localhost:3000 (開発だけ。ほかの段のファイルには手元の URL を写さず空にする。本番の URL は人が決める)
//      - AUTH_JWT_SECRET  = ランダム 32 バイト (base64)
//      - ENCRYPTION_KEY   = ランダム 32 バイト (hex 64 文字)
//      - MESSAGING_UNSUBSCRIBE_SECRET = ランダム 32 バイト (base64url。ワンクリックの配信停止の署名)
//      - CRON_SECRET      = ランダム 32 バイト (base64url。定期処理の呼び出しの Bearer。本番の値は pnpm live が Vercel に足す)
//      .env.example 側で既に値が入っている行は触らない (空の行だけ埋める)
//   4. 残りの設定の案内 (足りない物の一覧は pnpm ops setup status)
//
// 本番の段のファイル(.env.production*)と Vercel: リンクした checkout では作る前に Vercel の本番の環境変数の名前を読み(名前だけ。lib.vercel.mjs の
//   readVercelProductionNames)、Vercel にある名前の秘密は作らない(空の行のまま。本番に効くのは Vercel の値で、デプロイの揃えは空の鍵を足さない)。
//   名前を読めない時(CLI なし・未ログイン・ネット無し)は本番の秘密を 1 つも作らず理由を出す(D52)。--offline = Vercel を読まずに今まで通り作る。
//   リンクの無い checkout・開発のファイルは今まで通り
//
// 生成した秘密値は表示しない (ターミナルログに残さないため)。

import { existsSync } from "node:fs";
import path from "node:path";

import { readVercelProductionNames, vercelLinkFiles } from "../vercel/lib.vercel.mjs";
import { createEnvFile, DEFAULT_ENV_FILES, GENERATED_SECRETS, isEnvFileName, stageOf } from "./lib.env";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const args = process.argv.slice(2);
const offline = args.includes("--offline");
const positional = args.filter((a) => !a.startsWith("--"));
if (args.some((a) => a.startsWith("--") && a !== "--offline") || positional.length > 1) {
  console.error("使い方: pnpm ops setup env [ファイル名] [--offline]");
  process.exit(1);
}
const names = positional[0] ? [positional[0]] : [...DEFAULT_ENV_FILES];
for (const name of names) {
  if (!isEnvFileName(name)) {
    console.error(`✗ 対象ファイル名は .env または .env.<name> の形式で指定してください: ${name}`);
    process.exit(1);
  }
}

console.log("=== env: init ===\n");

if (!existsSync(path.join(repoRoot, ".env.example"))) {
  console.error("✗ .env.example が見つかりません");
  process.exit(1);
}

// 本番の段で作らない秘密の鍵(Vercel にある名前。読めない時は全部)。リンクが無い・--offline = 何も飛ばさない
const linked = vercelLinkFiles(repoRoot).length > 0;
let vercelRead: ReturnType<typeof readVercelProductionNames> | null = null;
const readOnce = () => (vercelRead ??= readVercelProductionNames({ root: repoRoot }));
const skipOf = (read: ReturnType<typeof readVercelProductionNames>): Set<string> =>
  new Set(GENERATED_SECRETS.map((s) => s.key).filter((key) => !("names" in read) || read.names.has(key)));

/** 作らなかった鍵の行(Vercel にある名前 / 読めない時は理由 1 行と --offline の案内) */
const skippedLines = (name: string, read: ReturnType<typeof readVercelProductionNames>, skipped: readonly string[]): string[] => {
  if (skipped.length === 0) return [];
  if ("names" in read) return skipped.map((key) => `  ${key.padEnd(16)} Vercel の本番にあるので作らない`);
  return [`  ${skipped.join(", ")} を作らない: Vercel の本番の名前を読めない(${read.unread})。作るなら pnpm ops setup env ${name} --offline`];
};

for (const name of names) {
  const read = linked && !offline && stageOf(name) === "production" ? readOnce() : null;
  const result = createEnvFile(repoRoot, name, read ? skipOf(read) : undefined);
  const skipped = read ? skippedLines(name, read, result.skipped) : [];
  if (!result.created) {
    if (result.added.length === 0) {
      console.log(`✓ ${name} は既に存在します (足りない鍵なし。再生成する場合は削除してから実行)`);
    } else {
      console.log(`✓ ${name} は既に存在するので、足りない鍵だけ足しました (値の入った鍵は触らない)`);
      for (const key of result.added) console.log(`  ${key.padEnd(16)} 生成値を追加`);
    }
    for (const line of skipped) console.log(line);
    continue;
  }
  console.log(`✓ ${name} を作成しました`);
  console.log(`  ${"APP_ENV".padEnd(16)} ${result.stage} (ファイル名から)`);
  for (const [key, r] of Object.entries(result.results)) {
    const label = r === "kept" ? ".env.example の値を維持" : r === "appended" ? "末尾に追記" : "生成値を設定";
    console.log(`  ${key.padEnd(16)} ${label}`);
  }
  for (const line of skipped) console.log(line);
  console.log("");
}

console.log(`env の規則: .env.development と .env.production を必ず置き(リリース前でも)、開発と本番は別の DB にする。
書く道具は既定で開発に向き、本番は --env production と確認(scripts/runner/guard/README.md)。
この状態で pnpm dev が起動します (Firebase / DB 未接続)。
足りない物は pnpm ops setup status がセットアップ定義ごとに出します(読むだけ・値は出さない)。主な物:
  - DATABASE_URL                 Neon 等の接続文字列 → pnpm db:push(本番は別の DB / ブランチ)
  - NEXT_PUBLIC_FIREBASE_*       Firebase Auth / Firestore
  - MY_SERVICE_ACCOUNT_KEY       Firebase Admin SDK
  - STORAGE_PUBLIC_BUCKET / STORAGE_PRIVATE_BUCKET
                                 ファイル保存のバケットと公開 URL → pnpm ops storage setup が書く (scripts/operations/storage/README.md)
  - .env.production の APP_BASE_URL と、/splice で埋める本番の値(Vercel に無い名前は pnpm live が足す)
手順: docs/setup/services/ (セットアップ定義ごとのページ: firebase.md / gcpServiceAccount.md / gcs.md / neon.md ほか)
`);
