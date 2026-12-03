// scripts/operations/db/push.ts
//
// pnpm db:push の本体。schemaRegistry を実 DB に反映する（drizzle-kit push の代わり）。
// drizzle-kit の CLI ではなく drizzle-kit/api の pushSchema を使うのは、スキーマゲート
// （機能を閉じる規則 src/featureGate/rules/ で無効な機能のテーブルを push 対象から外す）をコード側・DB 側の両方に掛けるため。
// CLI はスキーマファイルの export をそのまま拾うので、コード側から外せない。
//
// 実行:
//   pnpm db:push                                        # 開発(.env.development)
//   pnpm db:push -- --env production                    # 本番(確認あり。非対話は方針と人の 1 回分の許可 dep。共通の守り scripts/runner/guard)
//   ... --force                                         # データ消失を伴う文も確認なしで実行
//   ... --hints '<json>' | --hints-file <path>          # 作成か改名かの問いに前もって答える(drizzle-kit 1.0 の hints と同じ形、lib.hints.ts)
//
// 挙動は drizzle-kit push に合わせる:
// - 実行する SQL を表示してから実行する（差分が無ければ何もしない）
// - テーブル / 列の rename 判定は drizzle-kit の対話プロンプトがそのまま出る(TTY のない実行では出た時点で説明して exit 1、
//   答えは選ばない、DB は変えない。見張りは lib.promptStop.ts で db:push:check と同じ)。--hints / --hints-file で前もって渡した
//   答えのある問いは出ない(patch の pushSchema の 6 つ目の引数 wrapResolver に lib.hints.ts を渡す、D504)。答えの無い問いは今どおり止まる
// - データ消失を伴う文（DROP / truncate / 型変更）を含むときは y/N で確認する（--force で省略）。TTY のない実行では問わずに中止し、
//   --force で打ち直す形を出す(exit 1、DB は変えない。lib.push.ts)
//
// 詳細: scripts/structure/registry/README.md
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

import { guardEntry } from "../../runner/guard";
import { type Hint, hintResolvers, parseHints } from "./lib.hints";
import { dataLossStep, dataLossStopMessage } from "./lib.push";
import { stopOnPromptWithoutTty } from "./lib.promptStop";

// 共通の守り: 向き先(既定は開発)・段階の印・本番の確認
const { envFile, stage, rest } = guardEntry({ write: true, db: true, what: "pnpm db:push" });

const force = process.argv.includes("--force");

/** --hints '<json>' / --hints-file <path>(--x=v の形も)。両方 = 使い方の誤り */
const flagValue = (name: string): string | undefined => {
  const argv = process.argv;
  const i = argv.indexOf(name);
  if (i >= 0) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(`${name}=`));
  return eq?.slice(name.length + 1);
};
const readHints = (): Hint[] => {
  const inline = flagValue("--hints");
  const file = flagValue("--hints-file");
  if (inline !== undefined && file !== undefined) throw new Error("--hints と --hints-file はどちらか 1 つ");
  if (inline !== undefined) return parseHints(inline, "inline");
  if (file !== undefined) return parseHints(readFileSync(file, "utf8"), file);
  return [];
};

const confirm = async (question: string): Promise<boolean> => {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`${question} [y/N] `);
    return answer.trim().toLowerCase() === "y";
  } finally {
    rl.close();
  }
};

const main = async () => {
  let hints: Hint[];
  try {
    hints = readHints();
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return 2;
  }
  const databaseUrl = (process.env.DATABASE_URL ?? "").trim();
  if (!databaseUrl) {
    console.error(`DATABASE_URL が未設定です (${envFile})。`);
    return 2;
  }

  // env ロード後に読み込む (schemaRegistry 側の import が env に依存しないよう動的 import)
  const [{ default: postgres }, { drizzle }, { pushSchema }, schema, { rules, gatedSchema }] =
    await Promise.all([
      import("postgres"),
      import("drizzle-orm/postgres-js"),
      import("drizzle-kit/api"),
      import("@/registry/schemaRegistry"),
      import("@/featureGate/node"),
    ]);

  const gate = gatedSchema(schema, rules);

  const client = postgres(databaseUrl, { prepare: false, max: 1 });
  const db = drizzle(client);

  const answers = hintResolvers(hints);
  stopOnPromptWithoutTty("push");
  try {
    // 6 つ目の引数は patch が足した wrapResolver(patches/drizzle-kit@0.31.8.patch、d.ts も同じ patch で足した)
    const result = await pushSchema(gate.imports, db, undefined, gate.tablesFilter, undefined, answers.wrap);
    for (const h of answers.unused()) console.log(`--hints: どの問いにも当たらなかった答え ${JSON.stringify(h)}`);
    const statements: string[] = result.statementsToExecute;

    console.log("");
    console.log(`対象: ${envFile}`);
    if (gate.gatedTables.length > 0) {
      console.log(`FeatureGate によるスキップ: ${gate.gatedTables.length} テーブル`);
    }
    if (statements.length === 0) {
      console.log("差分なし: 何も実行しません。");
      return 0;
    }

    console.log(`実行する SQL (${statements.length} 文):`);
    for (const s of statements) console.log(`  ${s}`);
    for (const w of result.warnings as string[]) console.log(w);

    const step = dataLossStep({ hasDataLoss: result.hasDataLoss, force, interactive: Boolean(process.stdin.isTTY) });
    if (step === "stop") {
      console.log(dataLossStopMessage(stage, rest));
      return 1;
    }
    if (step === "ask") {
      console.log("");
      console.log("注意: データ消失を伴う文を含みます。");
      if (!(await confirm("実行しますか？"))) {
        console.log("中止しました。DB は変更していません。");
        return 1;
      }
    }

    await result.apply();
    console.log("完了しました。");
    return 0;
  } finally {
    await client.end();
  }
};

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error("db:push 失敗:", err);
    process.exit(2);
  });
