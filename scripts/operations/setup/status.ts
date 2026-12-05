// scripts/operations/setup/status.ts(pnpm ops setup status [--json])
//
// 準備の札(lib setup の増設点 setupCards)ごと・env ファイルごとに 済 / 足りない(足りない名前)/ 使わない を出す。読むだけ(何も書かない)・値は出さない。
// 読む物: 札(生成器と同じ探し方 planExtensions + 札の読み手 readSetupCard)・選択表 backend-selection.json・機能の開閉(@/featureGate/node)・
//         .env.development と .env.production(無いファイル = どの名前も入っていない)。判定の規則は ./lib.status.ts、説明は ./README.md
// 終了コード: いつも 0(読むだけ。札が読めない時は警告の行を標準エラーに出す)

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { rules } from "@/featureGate/node";

import { itemsOf, planExtensions } from "../../structure/extensions/extensions.mjs";
import { SELECTION_FILE } from "../../structure/extensions/select.mjs";
import { SETUP_CARDS_OWNER, SETUP_CARDS_POINT, readSetupCard } from "../../structure/extensions/setupCards.mjs";
import { parseEnvFile } from "../../workflow/backend-selection/lib.mjs";
import { DEFAULT_ENV_FILES } from "./lib.env";
import { cardStatuses, renderStatus, type EnvPresence, type StatusCard } from "./lib.status";

const args = process.argv.slice(2);
if (args.some((a) => a !== "--json")) {
  console.error("使い方: pnpm ops setup status [--json]");
  process.exit(1);
}
const json = args.includes("--json");
const repoRoot = path.resolve(import.meta.dirname, "../../..");

// 札(生成器と同じ探し方。fork の札も拾う)
const plan = planExtensions(repoRoot);
const items: { name: string; path: string; text: string }[] = itemsOf(plan, SETUP_CARDS_OWNER, SETUP_CARDS_POINT) ?? [];
const cards: StatusCard[] = [];
for (const item of items) {
  const read = readSetupCard(item);
  if ("problem" in read) {
    console.error(`警告: ${read.problem}(この札は出さない。pnpm check extensions が同じ物を止める)`);
    continue;
  }
  const { card } = read;
  cards.push({ name: item.name, title: card.title, need: card.need, after: card.after, env: card.env, humanOnly: card.humanOnly, guide: typeof card.guide === "string" ? card.guide : "" });
}

// 選択表(無い・読めない = どの実装も選んでいない)
let selection: Record<string, string> = {};
const selectionPath = path.join(repoRoot, SELECTION_FILE);
if (existsSync(selectionPath)) {
  try {
    const table: unknown = JSON.parse(readFileSync(selectionPath, "utf8"));
    if (typeof table === "object" && table !== null && !Array.isArray(table)) {
      selection = Object.fromEntries(Object.entries(table).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
    }
  } catch {
    console.error(`警告: ${SELECTION_FILE} が JSON として読めない(どの実装も選んでいないとして数える)`);
  }
}

// 機能の開閉(規則ごと)
const features: Record<string, boolean> = Object.fromEntries(rules.map((r) => [r.name, r.enabled()]));

// env ファイル: 名前に値が入っているかだけを持つ(値はこの外へ出さない)
const envFiles: EnvPresence[] = DEFAULT_ENV_FILES.map((file) => {
  const abs = path.join(repoRoot, file);
  const values = existsSync(abs) ? parseEnvFile(readFileSync(abs, "utf8")) : new Map<string, string>();
  const filled = new Set([...values].filter(([, value]) => value.trim() !== "").map(([name]) => name));
  return { file, isSet: (name: string) => filled.has(name) };
});

const statuses = cardStatuses(cards, { selection, features }, envFiles);
if (json) {
  console.log(JSON.stringify(statuses, null, 2));
} else {
  for (const line of renderStatus(statuses)) console.log(line);
  const missing = DEFAULT_ENV_FILES.filter((file) => !existsSync(path.join(repoRoot, file)));
  if (missing.length > 0) console.log(`\n無いファイル: ${missing.join(", ")}(pnpm ops setup env で作る)`);
  console.log("\n手順: 札の行の docs/setup/services/<札>.md(after の札を先に)");
}
