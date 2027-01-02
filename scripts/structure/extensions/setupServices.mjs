// scripts/structure/extensions/setupServices.mjs
// セットアップ定義(lib setup の増設点 setupServices)の検査: 実装の宣言の env.required とセットアップ定義の結びと、セットアップ定義そのものの形(D20)。
// セットアップ定義も宣言も構文木で読む(実行しない)。読み手は planExtensions(./extensions.mjs)で、pnpm check extensions と pnpm generate extensions が走らせる。
// - 選ぶ点の実装 "<口>.<実装>" の env.required の名前は、出るセットアップ定義(need.backend にその名前 か need.always)の env のどれかが持つ。
//   欠け = 上流の実装(Tier1 の lib か src/domains/core/ の項目)は失敗、それ以外(fork の実装)は警告
// - セットアップ定義: 字面で読める・after は在るセットアップ定義の名前・guide は docs/setup/services/<セットアップ定義の名前>.md(#見出し 可)・need.backend は在る実装の名前
// - env の項目の印: optionalIn・publicUrlIn は段(development | production)の配列、fallback は optionalIn がある時の 1 行
// - label は空でない文字列(表の採用サービスの短い名前)
// - need.connection は在る外部の提供元の名前(lib authBackend の増設点 connectionProviders の項目の名前)
// - need.messagingChannel の "<鍵>" か "<鍵>.<業者>" の鍵は在る送信チャンネル(messaging の点 messagingChannels の項目の名前)。業者の名前は字面で読めないので照らさない
// - category は区分の語彙(src/lib/setup/categories.mjs の SETUP_CATEGORIES)のどれか。無い・語彙に無いは失敗(fork も。要る区分は /order next-starter)

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { exportedInitializer, literalOf } from "../../../src/lib/districtMap/index.mjs";
import { parseCatalog } from "../../../src/lib/folderCatalog/node.mjs";
import { SETUP_CATEGORY_IDS } from "../../../src/lib/setup/node.mjs";

/** 点の持ち主と名前・項目の export */
export const SETUP_SERVICES_OWNER = "src/lib/setup";
export const SETUP_SERVICES_POINT = "setupServices";
/** 外部の提供元の点(need.connection の名前の在りか) */
export const CONNECTION_PROVIDERS_OWNER = "src/lib/authBackend";
export const CONNECTION_PROVIDERS_POINT = "connectionProviders";
/** 送信チャンネルの点(need.messagingChannel の鍵の在りか) */
export const MESSAGING_CHANNELS_OWNER = "src/domains/core/messaging";
export const MESSAGING_CHANNELS_POINT = "messagingChannels";
const SERVICE_EXPORT = "service";
/** セットアップ定義の手順の文書の置き場(セットアップ定義の名前 = ページ名、guild D7) */
const GUIDE_DIR = "docs/setup/services";
/** env ファイルの段(SetupEnvStage) */
export const SETUP_ENV_STAGES = ["development", "production"];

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
 * @typedef {{ optionalIn: string[], publicUrlIn: string[], fallback: string }} SetupEnvMark
 * @typedef {{ title: string, label: string, category: string, need: { backend: string[], feature: string[], always: boolean, connection: string[], messagingChannel: string[] }, after: string[], env: string[], envMarks: Record<string, SetupEnvMark>, markProblems: string[], humanOnly: string[], guide: unknown }} SetupServiceRead
 */

/**
 * env の 1 項目の印を読む(印が無ければ null)。形の誤りは problems へ
 * @param {string} where
 * @param {unknown} entry
 * @param {string[]} problems
 * @returns {SetupEnvMark | null}
 */
function readEnvMark(where, entry, problems) {
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return null;
  const e = /** @type {Record<string, unknown>} */ (entry);
  const stages = (/** @type {string} */ key) => {
    if (e[key] === undefined) return [];
    if (!Array.isArray(e[key]) || e[key].some((s) => !SETUP_ENV_STAGES.includes(s))) {
      problems.push(`${where}: ${key} は段の配列(${SETUP_ENV_STAGES.join(" | ")})`);
      return [];
    }
    return /** @type {string[]} */ (e[key]);
  };
  const optionalIn = stages("optionalIn");
  const publicUrlIn = stages("publicUrlIn");
  let fallback = "";
  if (e.fallback !== undefined) {
    if (typeof e.fallback !== "string" || e.fallback.trim() === "") problems.push(`${where}: fallback は 1 行の文字列`);
    else if (optionalIn.length === 0) problems.push(`${where}: fallback は optionalIn がある時だけ(値が無い段で出す注意)`);
    else fallback = e.fallback;
  }
  return optionalIn.length > 0 || publicUrlIn.length > 0 ? { optionalIn, publicUrlIn, fallback } : null;
}

/**
 * セットアップ定義の字面を読む(この検査と pnpm ops setup status が使う。title・label・category・guide 以外の欠けは空として読む。label の欠け・category の欠けと語彙の外は checkSetupServices が問題にする)
 * @param {{ name: string, path: string, text: string }} item
 * @returns {{ service: SetupServiceRead } | { problem: string }}
 */
export function readSetupService(item) {
  const initializer = exportedInitializer(item.path, item.text, SERVICE_EXPORT);
  if (!initializer) return { problem: `${item.path}: export const ${SERVICE_EXPORT} が無い(セットアップ定義は SetupService の字面)` };
  const read = literalOf(initializer);
  if (read.problem !== undefined) return { problem: `${item.path}: ${SERVICE_EXPORT}: ${read.problem}` };
  const v = read.value;
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { problem: `${item.path}: ${SERVICE_EXPORT} は SetupService の object` };
  const need = typeof v.need === "object" && v.need !== null && !Array.isArray(v.need) ? v.need : {};
  const strings = (/** @type {unknown} */ list) => (Array.isArray(list) ? list.filter((x) => typeof x === "string") : []);
  const envTable = typeof v.env === "object" && v.env !== null && !Array.isArray(v.env) ? v.env : {};
  const env = Object.keys(envTable);
  /** @type {Record<string, SetupEnvMark>} */
  const envMarks = {};
  /** @type {string[]} */
  const markProblems = [];
  for (const name of env) {
    const mark = readEnvMark(`${item.path}: env.${name}`, envTable[name], markProblems);
    if (mark) envMarks[name] = mark;
  }
  return {
    service: {
      title: typeof v.title === "string" ? v.title : "",
      label: typeof v.label === "string" ? v.label.trim() : "",
      category: typeof v.category === "string" ? v.category : "",
      need: { backend: strings(need.backend), feature: strings(need.feature), always: need.always === true, connection: strings(need.connection), messagingChannel: strings(need.messagingChannel) },
      after: strings(v.after),
      env,
      envMarks,
      markProblems,
      humanOnly: strings(v.humanOnly),
      guide: v.guide,
    },
  };
}

/**
 * セットアップ定義と実装の宣言を照らす
 * @param {{
 *   implementations: { key: string, path: string, envRequired: readonly string[] }[],
 *   services: { name: string, path: string, text: string }[],
 *   isUpstream: (path: string) => boolean,
 *   providers?: readonly string[],
 *   channels?: readonly string[],
 * }} input implementations = 選ぶ点の項目(key = "<口>.<実装>")、services = 点 setupServices の項目、providers = 外部の提供元の項目の名前(点 connectionProviders。無い = need.connection を照らさない)、channels = 送信チャンネルの項目の名前(点 messagingChannels。無い = need.messagingChannel を照らさない)
 * @returns {{ problems: string[], warnings: string[] }}
 */
export function checkSetupServices({ implementations, services, isUpstream, providers, channels }) {
  /** @type {string[]} */
  const problems = [];
  /** @type {string[]} */
  const warnings = [];
  /** @type {Map<string, { path: string, service: SetupServiceRead }>} */
  const read = new Map();
  for (const item of services) {
    const r = readSetupService(item);
    if ("problem" in r) problems.push(r.problem);
    else read.set(item.name, { path: item.path, service: r.service });
  }
  const keys = new Set(implementations.map((i) => i.key));
  const guide = (/** @type {string} */ name) => new RegExp(`^${GUIDE_DIR}/${name}\\.md(#[^#\\s]+)?$`);
  for (const [name, { path, service }] of read) {
    problems.push(...service.markProblems);
    if (service.label === "") problems.push(`${path}: label が無い(表の採用サービスに出す短い名前、例 "Resend")`);
    if (!SETUP_CATEGORY_IDS.includes(/** @type {never} */ (service.category))) problems.push(`${path}: category ${service.category === "" ? "が無い" : `の ${service.category} は区分の語彙に無い`}(${SETUP_CATEGORY_IDS.join(" | ")}。語彙 src/lib/setup/categories.mjs、要る区分は /order next-starter)`);
    for (const after of service.after) if (!read.has(after)) problems.push(`${path}: after の ${after} は無いセットアップ定義(セットアップ定義の名前 = <持ち主>/plugs/setupServices/<名前>.ts のファイル名)`);
    if (typeof service.guide !== "string" || !guide(name).test(service.guide)) problems.push(`${path}: guide は ${GUIDE_DIR}/${name}.md(#見出し 可。セットアップ定義の名前 = ページ名)`);
    if (providers) for (const provider of service.need.connection) if (!providers.includes(provider)) problems.push(`${path}: need.connection の ${provider} は在る外部の提供元でない(lib authBackend の増設点 connectionProviders の項目の名前。在る提供元: ${[...providers].sort().join(", ")})`);
    if (channels) for (const name of service.need.messagingChannel) if (!channels.includes(name.split(".")[0])) problems.push(`${path}: need.messagingChannel の ${name} は在る送信チャンネルでない("<鍵>" か "<鍵>.<業者>"。鍵 = messaging の増設点 messagingChannels の項目の名前。在る送信チャンネル: ${[...channels].sort().join(", ")})`);
    for (const key of service.need.backend) if (!keys.has(key)) problems.push(`${path}: need.backend の ${key} は在る実装でない("<口>.<実装>" = 選ぶ点の select.port と項目の名前。在る実装: ${[...keys].sort().join(", ")})`);
  }
  for (const impl of implementations) {
    if (impl.envRequired.length === 0) continue;
    const covering = [...read.values()].filter(({ service }) => service.need.always || service.need.backend.includes(impl.key));
    const held = new Set(covering.flatMap(({ service }) => service.env));
    const missing = impl.envRequired.filter((env) => !held.has(env));
    if (missing.length === 0) continue;
    const message = `${impl.path}: env.required の ${missing.join(", ")} を持つセットアップ定義が無い(need.backend に "${impl.key}" か need.always のセットアップ定義の env に書く。lib setup の増設点 setupServices)`;
    if (isUpstream(impl.path)) problems.push(message);
    else warnings.push(message);
  }
  return { problems, warnings };
}
