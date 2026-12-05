// scripts/structure/extensions/setupCards.mjs
// 準備の札(lib setup の増設点 setupCards)の検査: 実装の宣言の env.required と札の結びと、札そのものの形(D20)。
// 札も宣言も構文木で読む(実行しない)。読み手は planExtensions(./extensions.mjs)で、pnpm check extensions と pnpm generate extensions が走らせる。
// - 選ぶ点の実装 "<口>.<実装>" の env.required の名前は、出る札(need.backend にその名前 か need.always)の env のどれかが持つ。
//   欠け = 上流の実装(Tier1 の lib か src/domains/core/ の項目)は失敗、それ以外(fork の実装)は警告
// - 札: 字面で読める・after は在る札の名前・guide は docs/setup/services/<札の名前>.md(#見出し 可)・need.backend は在る実装の名前

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { exportedInitializer, literalOf } from "../../../src/lib/districtMap/index.mjs";
import { parseCatalog } from "../../../src/lib/folderCatalog/node.mjs";

/** 点の持ち主と名前・項目の export */
export const SETUP_CARDS_OWNER = "src/lib/setup";
export const SETUP_CARDS_POINT = "setupCards";
const CARD_EXPORT = "card";
/** 札の手順の文書の置き場(札の名前 = ページ名、guild D7) */
const GUIDE_DIR = "docs/setup/services";

/**
 * 項目の path が上流(Tier1)の物か: src/lib/CATALOG.md の最初の節(Tier1 の節)の lib の中か、src/domains/core/ の中
 * @param {string} repoRoot
 * @returns {(path: string) => boolean}
 */
export function upstreamJudge(repoRoot) {
  let libs = [];
  try {
    const { sections } = parseCatalog(readFileSync(join(repoRoot, "src/lib/CATALOG.md"), "utf8"));
    libs = (sections[0]?.entries ?? []).map((e) => `${e.path.replace(/\/+$/, "")}/`);
  } catch {
    libs = [];
  }
  return (path) => path.startsWith("src/domains/core/") || libs.some((dir) => path.startsWith(dir));
}

/**
 * @typedef {{ title: string, need: { backend: string[], feature: string[], always: boolean }, after: string[], env: string[], humanOnly: string[], guide: unknown }} SetupCardRead
 */

/**
 * 札の字面を読む(この検査と pnpm ops setup status が使う。title・guide 以外の欠けは空として読む)
 * @param {{ name: string, path: string, text: string }} item
 * @returns {{ card: SetupCardRead } | { problem: string }}
 */
export function readSetupCard(item) {
  const initializer = exportedInitializer(item.path, item.text, CARD_EXPORT);
  if (!initializer) return { problem: `${item.path}: export const ${CARD_EXPORT} が無い(札は SetupCard の字面)` };
  const read = literalOf(initializer);
  if (read.problem !== undefined) return { problem: `${item.path}: ${CARD_EXPORT}: ${read.problem}` };
  const v = read.value;
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { problem: `${item.path}: ${CARD_EXPORT} は SetupCard の object` };
  const need = typeof v.need === "object" && v.need !== null && !Array.isArray(v.need) ? v.need : {};
  const strings = (/** @type {unknown} */ list) => (Array.isArray(list) ? list.filter((x) => typeof x === "string") : []);
  const env = typeof v.env === "object" && v.env !== null && !Array.isArray(v.env) ? Object.keys(v.env) : [];
  return {
    card: {
      title: typeof v.title === "string" ? v.title : "",
      need: { backend: strings(need.backend), feature: strings(need.feature), always: need.always === true },
      after: strings(v.after),
      env,
      humanOnly: strings(v.humanOnly),
      guide: v.guide,
    },
  };
}

/**
 * 札と実装の宣言を照らす
 * @param {{
 *   implementations: { key: string, path: string, envRequired: readonly string[] }[],
 *   cards: { name: string, path: string, text: string }[],
 *   isUpstream: (path: string) => boolean,
 * }} input implementations = 選ぶ点の項目(key = "<口>.<実装>")、cards = 点 setupCards の項目
 * @returns {{ problems: string[], warnings: string[] }}
 */
export function checkSetupCards({ implementations, cards, isUpstream }) {
  /** @type {string[]} */
  const problems = [];
  /** @type {string[]} */
  const warnings = [];
  /** @type {Map<string, { path: string, card: SetupCardRead }>} */
  const read = new Map();
  for (const item of cards) {
    const r = readSetupCard(item);
    if ("problem" in r) problems.push(r.problem);
    else read.set(item.name, { path: item.path, card: r.card });
  }
  const keys = new Set(implementations.map((i) => i.key));
  const guide = (/** @type {string} */ name) => new RegExp(`^${GUIDE_DIR}/${name}\\.md(#[^#\\s]+)?$`);
  for (const [name, { path, card }] of read) {
    for (const after of card.after) if (!read.has(after)) problems.push(`${path}: after の ${after} は無い札(札の名前 = <持ち主>/plugs/setupCards/<名前>.ts のファイル名)`);
    if (typeof card.guide !== "string" || !guide(name).test(card.guide)) problems.push(`${path}: guide は ${GUIDE_DIR}/${name}.md(#見出し 可。札の名前 = ページ名)`);
    for (const key of card.need.backend) if (!keys.has(key)) problems.push(`${path}: need.backend の ${key} は在る実装でない("<口>.<実装>" = 選ぶ点の select.port と項目の名前。在る実装: ${[...keys].sort().join(", ")})`);
  }
  for (const impl of implementations) {
    if (impl.envRequired.length === 0) continue;
    const covering = [...read.values()].filter(({ card }) => card.need.always || card.need.backend.includes(impl.key));
    const held = new Set(covering.flatMap(({ card }) => card.env));
    const missing = impl.envRequired.filter((env) => !held.has(env));
    if (missing.length === 0) continue;
    const message = `${impl.path}: env.required の ${missing.join(", ")} を持つ札が無い(need.backend に "${impl.key}" か need.always の札の env に書く。lib setup の増設点 setupCards)`;
    if (isUpstream(impl.path)) problems.push(message);
    else warnings.push(message);
  }
  return { problems, warnings };
}
