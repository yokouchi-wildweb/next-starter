// scripts/structure/user-menu/check.ts — 段階の入口(pnpm check user-menu。段階 ship、extensions と routes の後)
// 利用者側の枠のメニュー(ヘッダー・ボトムナビ・フッター・ロゴ・ログアウトの後・差した項目)の行き先にページが無ければ止める。既定の値も fork の上書きも見る。
// 段階 build に乗せない: ページをこれから作る項目で、デプロイの build を止めない。仕組み: src/app/(user)/_layout/README.md

import { readRoutePaths } from "../routes/pages";
import { isPublicFile, readMenuTargets } from "./collect";
import { checkUserMenu } from "./inspect";

const targets = readMenuTargets();
const problems = checkUserMenu(targets, readRoutePaths(), isPublicFile);
if (problems.length > 0) {
  console.error(
    `✗ user-menu: ${problems.length} 件\n${problems.map((p) => `  - ${p}`).join("\n")}\n` +
      "  直し方: ページを作る(作った後に pnpm generate routes)か、項目を外す。既定の項目は src/config/layout/ の上書きで配列ごと置き換える",
  );
  process.exit(1);
}
console.log(`✓ user-menu OK(行き先 ${targets.length})`);
