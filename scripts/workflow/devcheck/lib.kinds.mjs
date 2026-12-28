// scripts/workflow/devcheck/lib.kinds.mjs
//
// 種類と方針の唯一の置き場(素の ESM)。devcheck の命令(lib.ts が型を付けて出し直す)と、許可のフック(lib.grant.mjs、
// tsx なしの node で毎回動く)の両方がここを読む。別の対応表を作らない。
// - KINDS: やることの種類と打つコマンドの形(上流のコード。スキーマ push・本番は種類に無い)
// - HOOK_KINDS: 許可のフックだけが使う種類(devcheck の候補には出ない)。peer = pnpm workflow peer の送る・読む口
//   (検査 pnpm test・pnpm check は種類でも方針の鍵でもない: フックが鍵なしで通す出荷の道具の中の命令、回す所は checks_in_ship、lib.grant.mjs)
// - 方針: リポ直下の repo.json の agent.* の鍵(種類・peer・全体のスイッチ enabled・危険な 3 つと入口)。種類と既定値はこのファイル(上流のコード)
// 規則と使い方: scripts/workflow/devcheck/README.md

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export class DevcheckError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "DevcheckError";
  }
}

/**
 * やることの種類と打つコマンドの形。スキーマの push(db:push)・本番(--env production / --confirm)は種類に無い(D51・D58)。
 * DB に書く種類は guard を通る入口(pnpm ops db inspect query: 書く入口として guard を通り、既定は開発、本番は確認が要る)を
 * --env を付けずに使う。command: null = 命令ではなくエージェントが道具で行う / writes = 何かを書くか(DB・ファイル・プロセス)
 */
export const KINDS = {
  server: { what: "開発サーバーを立てる(動いていれば使う)", command: "pnpm workflow dev-tab run", writes: true },
  browser: { what: "動いているアプリをブラウザで見る(Playwright MCP、エージェントが行う)", command: null, writes: false },
  login: { what: "確認用の管理者を用意してログイン情報を得る", command: "pnpm workflow dev-admin run", writes: true },
  "db-write": { what: "開発の DB に行を書く(作った行は片付けで消す)", command: 'pnpm ops db inspect query "<SQL>"', writes: true },
  "db-delete": { what: "開発の DB の行を消す", command: 'pnpm ops db inspect query "<SQL>"', writes: true },
  "env-add": { what: "開発の env(.env.development)に値を足す(値は表示しない)", command: null, writes: true },
};

export const KIND_NAMES = Object.keys(KINDS);

/**
 * 許可のフックだけの種類(devcheck の計画の候補には出さない)と人が打つ命令の形(null = エージェントの道具)。方針の鍵は持つ
 * (fork が off にできる)
 */
export const HOOK_COMMANDS = { peer: null };
export const HOOK_KINDS = Object.keys(HOOK_COMMANDS);

/** 方針の鍵 = 種類 + フックだけの種類 */
export const POLICY_KEYS = [...KIND_NAMES, ...HOOK_KINDS];

export const POLICY_VALUES = ["auto", "manual", "off"];

/**
 * 危険な 3 つ(D115・D116)。値は off | manual だけ(auto・知らない値は off とみなす)、書いていなければ manual(D265)。
 * 入口の命令(repo.json の agent.entries.<種類>、entryKeyOf)は fork が差し替えられる。"-" = 上流の入口なし(fork が自分の命令を書く)
 * - db_push = 開発の DB の反映だけ / env_production = 本番の env を書く / deploy = 本番へ出す(本番の DB の反映も、agent.entries.deploy_db)
 * - env_production の入口は checkout の .env.production に書く(<名前>... はエージェントが埋める、1 つ以上。値は標準入力か --value-file、2 つ以上は NAME=値 の行)。
 *   Vercel の本番の env は入口に数えず pnpm ops vercel env-* が自分で方針と許可を読む(env-add の本番は .env.production にも書く)
 */
export const DANGER_KINDS = {
  db_push: { what: "開発の DB にスキーマを反映する", entries: { entry: "pnpm db:push" } },
  env_production: { what: "本番の env(.env.production)を書く", entries: { entry: "pnpm ops setup env-production <名前>..." } },
  deploy: { what: "本番へ出す(本番の DB の反映を含む)", entries: { entry: "pnpm live", db_entry: "pnpm db:push -- --env production" } },
};
export const DANGER_NAMES = Object.keys(DANGER_KINDS);
export const DANGER_VALUES = ["off", "manual"];

/**
 * 別のタブへの打ち込み(/intervene、D411)。値は危険な 3 つと同じ読み: off | manual だけ(auto・知らない値は off)、書いていなければ
 * manual、agent.enabled false も off。manual = 人の /allow itv(か言葉の許可)の 1 回分の許可で 1 回だけ打つ。許可を使うのは
 * pnpm workflow agent-terminal type 自身(宛先が決まった時)で、許可のフックの 1 回分の許可の道・devcheck danger には入れない
 */
export const INTERVENE_KINDS = {
  intervene: { what: "別のタブの入力欄に 1 行打つ(/intervene)", command: "pnpm workflow agent-terminal type <宛先> -- <打つ文字>" },
};
export const INTERVENE_NAMES = Object.keys(INTERVENE_KINDS);

/**
 * 打つための呼び名(スイッチ名、D126)。/allow <スイッチ名…> と devcheck allow / danger が使う。種類 ↔ repo.json の鍵は policyKeyOf
 */
export const SWITCHES = {
  sv: "server",
  br: "browser",
  lg: "login",
  dw: "db-write",
  dd: "db-delete",
  ea: "env-add",
  pr: "peer",
  dbp: "db_push",
  evp: "env_production",
  dep: "deploy",
  itv: "intervene",
};
/** 種類 → スイッチ名 */
export const switchOf = (kind) => Object.keys(SWITCHES).find((sw) => SWITCHES[sw] === kind) ?? null;

/** 方針の全体のスイッチ(D103)。false = 全部の種類(peer・危険な 3 つも)を off とみなす(種類ごとの値より強い)。無い = true */
export const POLICY_SWITCH = "enabled";

/** 方針の置き場: リポ直下の repo.json の agent.* の鍵(読み手は src/lib/forkOwnership/forkIds.mjs の parseRepoJson) */
export const POLICY_FILE = "repo.json";
export const AGENT_PREFIX = "agent.";

/** 種類の名前 → repo.json の鍵(db-write → agent.db_write) */
export const policyKeyOf = (kind) => `${AGENT_PREFIX}${kind.replace(/-/g, "_")}`;

/**
 * 入口の repo.json の鍵(D312): entry → agent.entries.<種類>、db_entry → agent.entries.<種類>_db(deploy_db)
 * @param {string} d 危険な種類 @param {string} e DANGER_KINDS[d].entries の名前
 */
export const entryKeyOf = (d, e) => `${AGENT_PREFIX}entries.${e === "entry" ? d : `${d}_${e.replace(/_entry$/, "")}`}`;

/** 宣言した鍵の全部(種類・peer・全体のスイッチ・危険な 3 つと入口) */
export const declaredAgentKeys = () => [
  ...POLICY_KEYS.map(policyKeyOf),
  `${AGENT_PREFIX}${POLICY_SWITCH}`,
  ...DANGER_NAMES.flatMap((d) => [policyKeyOf(d), ...Object.keys(DANGER_KINDS[d].entries).map((e) => entryKeyOf(d, e))]),
  ...INTERVENE_NAMES.map(policyKeyOf),
];

/**
 * repo.json の値 → 効いている方針。通常の種類は auto | manual | off(書いていなければ manual、誤りは DevcheckError)、
 * enabled は真偽値(既定 true、誤りは DevcheckError)、危険な 3 つと intervene は off | manual(書いていなければ manual、知らない値は off)、入口は文字列(既定は上流の命令)。
 * 書いていない時に manual なのは、方針を書いていない fork で何も人の確認なしに走らせないため(D265)。自動にするのは repo.json(/repo-config)
 * 宣言に無い agent.* の鍵は DevcheckError
 * @param {Record<string, string | boolean>} values
 * @returns {{ policy: Record<string, string>, entries: Record<string, Record<string, string>>, enabled: boolean }}
 */
export const agentPolicyOf = (values) => {
  const declared = declaredAgentKeys();
  for (const key of Object.keys(values)) {
    if (key.startsWith(AGENT_PREFIX) && !declared.includes(key)) throw new DevcheckError(`${POLICY_FILE}: 宣言に無い鍵 ${key}(使える鍵 = ${declared.join(" / ")})`);
  }
  const enabledRaw = values[`${AGENT_PREFIX}${POLICY_SWITCH}`];
  if (enabledRaw !== undefined && typeof enabledRaw !== "boolean") throw new DevcheckError(`${POLICY_FILE}: ${AGENT_PREFIX}${POLICY_SWITCH} の値 ${JSON.stringify(enabledRaw)} は true / false のどちらか`);
  const enabled = enabledRaw !== false;
  /** @type {Record<string, string>} */
  const policy = {};
  for (const kind of POLICY_KEYS) {
    const key = policyKeyOf(kind);
    const raw = values[key] ?? "manual";
    if (!POLICY_VALUES.includes(/** @type {string} */ (raw))) throw new DevcheckError(`${POLICY_FILE}: ${key} の値 ${JSON.stringify(raw)} は auto / manual / off のどれか`);
    policy[kind] = enabled ? /** @type {string} */ (raw) : "off";
  }
  /** @type {Record<string, Record<string, string>>} */
  const entries = {};
  for (const d of DANGER_NAMES) {
    const raw = values[policyKeyOf(d)];
    policy[d] = enabled && (raw === undefined || raw === "manual") ? "manual" : "off";
    entries[d] = {};
    for (const [e, def] of Object.entries(DANGER_KINDS[d].entries)) {
      const key = entryKeyOf(d, e);
      const v = values[key] ?? def;
      if (typeof v !== "string" || v.trim() === "") throw new DevcheckError(`${POLICY_FILE}: ${key} は命令の文字列(上流の入口なしは "-")`);
      entries[d][e] = v.trim();
    }
  }
  for (const k of INTERVENE_NAMES) {
    const raw = values[policyKeyOf(k)];
    policy[k] = enabled && (raw === undefined || raw === "manual") ? "manual" : "off";
  }
  return { policy, entries, enabled };
};

/**
 * チェックアウトの repo.json から方針を同期で読む(無い = 全部既定)。parseRepoJson = src/lib/forkOwnership の読み手(呼び手が渡す:
 * 同期の呼び手 = 入口の守り scripts/runner/guard は静的に読み込み、フックの道は readAgentPolicy が要る時だけ読み込む)。
 * repo.json が読めない・形の誤りは DevcheckError
 * @param {string} root
 * @param {(text: string) => { values: Record<string, string | boolean>, errors: string[] }} parseRepoJson
 * @returns {{ policy: Record<string, string>, entries: Record<string, Record<string, string>>, enabled: boolean }}
 */
export const agentPolicyFromFile = (root, parseRepoJson) => {
  const file = path.join(root, POLICY_FILE);
  if (!existsSync(file)) return agentPolicyOf({});
  const { values, errors } = parseRepoJson(readFileSync(file, "utf8"));
  if (errors.length) throw new DevcheckError(`${POLICY_FILE}: ${errors.join(" / ")}`);
  return agentPolicyOf(values);
};

/**
 * チェックアウトの repo.json から方針を読む(agentPolicyFromFile と同じ。repo.json がある時だけ読み手を読み込む)
 * @param {string} root
 * @returns {Promise<{ policy: Record<string, string>, entries: Record<string, Record<string, string>>, enabled: boolean }>}
 */
export const readAgentPolicy = async (root) => {
  if (!existsSync(path.join(root, POLICY_FILE))) return agentPolicyOf({});
  const { parseRepoJson } = await import("../../../src/lib/forkOwnership/node.mjs");
  return agentPolicyFromFile(root, parseRepoJson);
};

/**
 * 効いている方針(種類 → auto | manual | off、危険な 3 つも)
 * @param {string} root チェックアウトの直下
 * @returns {Promise<Record<string, string>>}
 */
export const loadPolicy = async (root) => (await readAgentPolicy(root)).policy;

// ---- 文脈の上書き(DEVCHECK_CONTEXT v=2 の auto=)-------------------------------------------------
// ほかの道具(エージェントを束ねる道具)が、人の言葉で manual の通常の種類を、その文脈の中だけ auto にする口。
// 計画・実行(lib.ts)と許可のフック(hook.mjs)が同じ関数で効いている方針を出す。off・agent.enabled: false・危険な 3 つは
// 緩めない(上書きは manual → auto だけ)

/** 上書きできる種類(通常の種類とフックだけの種類) */
export const OVERRIDABLE = [...KIND_NAMES, ...HOOK_KINDS];

/**
 * auto= の値(種類の名前をカンマで)を読む。知らない名前・上書きできない種類は DevcheckError
 * @param {string} value
 * @param {string} where
 * @returns {string[]}
 */
export const parseAutoKinds = (value, where) => {
  const kinds = value.split(",").map((v) => v.trim()).filter(Boolean);
  for (const k of kinds) {
    if (!OVERRIDABLE.includes(k)) throw new DevcheckError(`${where}: auto に書けるのは ${OVERRIDABLE.join(" / ")}(${k} は書けない)`);
  }
  return [...new Set(kinds)];
};

/**
 * 上書きを掛けた方針: 方針が manual の上書きできる種類だけ auto に(off・危険な 3 つはそのまま)
 * @param {Record<string, string>} policy
 * @param {string[]} kinds
 * @returns {Record<string, string>}
 */
export const applyAuto = (policy, kinds) => {
  if (!kinds || kinds.length === 0) return policy;
  const out = { ...policy };
  for (const k of kinds) if (OVERRIDABLE.includes(k) && out[k] === "manual") out[k] = "auto";
  return out;
};

/**
 * 環境の文脈ファイルの上書き(フック用: 読めない・版 1・形の誤り = 上書きなし。止めるのは命令の側の仕事)
 * @param {Record<string, string | undefined>} env
 * @returns {string[]}
 */
export const contextAutoKinds = (env) => {
  const file = (env.DEVCHECK_CONTEXT ?? "").trim();
  if (file === "" || !path.isAbsolute(file)) return [];
  try {
    const lines = readFileSync(file, "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
    if (!lines.includes("v=2")) return [];
    return lines.filter((l) => l.startsWith("auto=")).flatMap((l) => parseAutoKinds(l.slice(5), file));
  } catch {
    return [];
  }
};

/** 種類の人が打つ命令(off の 1 行に出す)。危険な 3 つは入口、ほかは KINDS の形 */
export const humanCommandOf = (kind, entries) => {
  if (DANGER_NAMES.includes(kind)) {
    const e = entries?.[kind]?.entry ?? DANGER_KINDS[kind].entries.entry;
    return e === "-" ? "(上流の入口なし。人が手で行う)" : kind === "deploy" ? `${e}(本番の DB の反映が要るなら先に ${entries?.deploy?.db_entry ?? DANGER_KINDS.deploy.entries.db_entry})` : e;
  }
  return KINDS[kind]?.command ?? HOOK_COMMANDS[kind] ?? INTERVENE_KINDS[kind]?.command ?? "(エージェントの道具で行う種類)";
};

/** off の時の 1 行(D125): 実行せず人に頼む */
export const offLine = (kind, entries) =>
  `${kind} は方針で off: 人が打つなら ${humanCommandOf(kind, entries)}、任せるなら /repo-config で ${policyKeyOf(kind)} を manual に`;
