// テストのファイルごとの時間の記録(D373。pnpm test の入口 scripts/runner/test/run.mjs が --import で全部の子に付ける)。
// 働くのは node --test が 1 ファイルごとに起動する子の中だけで(印 = env NODE_TEST_CONTEXT)、env TEST_FILE_TIMES がある時だけ
// (入口が全体の実行の時に一時フォルダの中のファイルを名指す)。プロセスが終わる時('exit')に 1 行 { file, ms } をそのファイルへ足す。
// ms = プロセスの起動からの時間(performance.now()、読み込みも含む。ファイルは重なって回るので、終わりどうしの差では量れない)。
// 書けなかった時は何もしない(記録は出すだけで、テストの答えを変えない)。kill されたファイルは 'exit' が来ないので一覧に出ない
import { appendFileSync } from "node:fs";

const out = process.env.TEST_FILE_TIMES;

if (process.env.NODE_TEST_CONTEXT && out) {
  const file = process.argv[1] ?? "(不明)";
  process.on("exit", () => {
    try {
      appendFileSync(out, `${JSON.stringify({ file, ms: Math.round(performance.now()) })}\n`);
    } catch {
      // 記録だけの物: 書けなくてもテストは落とさない
    }
  });
}
