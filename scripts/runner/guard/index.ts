// scripts/runner/guard/index.ts
// DB・外部に書く入口すべてが通す共通の守り(D58・D84・D92)。読むだけの入口も向き先の選び方と印の確かめを通す(確認は無し)。
//
// 向き先: 既定は開発。--env <development|staging|production> で選ぶ(ENV_FILE を渡せばそのファイル。名前の段階は --env と一致すること)。
// 読むファイル = ENV_FILE ?? .env.<段階>(+ あれば .env.<段階>.local を上に重ねる、個人の上書き・秘密)。
// 止める: ファイルが無い / 段階の印 APP_ENV が無い・知らない値 / 印とファイル名の段階が違う /
//   本番の DB に書くのに本番の DATABASE_URL が空(リリース前 = 未設定)。.env.production が無いことは本番を指した時だけ止める。
//   シェルから継いだ DATABASE_URL が向き先のファイルの DATABASE_URL と別の DB(host と DB 名)を指す(値は上書きしないので、
//   止めないと検査はファイルの DB、実際の接続は継いだ DB になる)。
// 注意の 1 行だけ(止めない、D433): 本番を指して本番と開発が同じ DB(host と DB 名)。人が許した本番の書き込みを止めない。
//   開発を指して DB に書く入口で、繋ぐ DB が本番の DATABASE_URL(.env.production + .local、値がある時だけ)と同じ(D490 (1))。
// ホストの env(本番ホストで env ファイルを置かず環境変数を直接渡す): ファイルが無く、環境変数の APP_ENV が向き先と同じ時だけ、その値で進む
//   (本番は --env production の明示と確認が要る。例 Vercel 以外のスケジューラ = pnpm task --due --env production)。
// 本番に書く: 手で打つ(TTY)なら「production」と打たせる(--confirm=production は人の省略)。非対話(TTY なし・CI・エージェント)は
//   --confirm=production だけでは通さない(D420): repo.json の agent.<危険な種類> が off → 拒否、manual → 作業場所(呼んだ所の git の直下)の
//   .agent/devcheck-allow.json に人の 1 回分の許可(scripts/workflow/devcheck/lib.allow.mjs)がある時だけ通す。許可を消すのはデプロイの入口(guardDeploy)だけ。
//   種類: DB・外部への本番の書き込みとデプロイ = deploy(dep、本番の DB の反映を含む)/ Vercel の env = env_production(evp)。
//   方針と許可の読み手は devcheck の物(lib.kinds.mjs・lib.allow.mjs)をそのまま使う(読み方は 1 つ)。
// デプロイ(env ファイルを読まない)は confirmProduction だけを通す。
// 守りの旗(--env・--confirm)は process.argv から外して入口に渡す(--dry-run は入口の物なので残す)。
// --help / -h は守りの前に使い方(入口の先頭のコメント)を出して exit 0(../usage.mjs。env も DB も読まない)。
// 同期で動く(tsx の CJS で先頭から呼べるように。確認の入力は標準入力から 1 行を同期で読む)。README.md

import { closeSync, existsSync, openSync, readFileSync, readSync, writeSync } from "node:fs";
import path from "node:path";

import { parse } from "dotenv";

import { APP_ENVS, type AppEnv } from "../../../src/lib/appEnv";
import { parseRepoJson } from "../../../src/lib/forkOwnership/node.mjs";
import { consumePermit, readPermit } from "../../workflow/devcheck/lib.allow.mjs";
import { helpAsked, usageOf } from "../usage.mjs";
import { agentPolicyFromFile, policyKeyOf, switchOf } from "../../workflow/devcheck/lib.kinds.mjs";
import { checkoutRoot } from "../../workflow/dev-tab/lib";

export class GuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuardError";
  }
}

export type GuardFlags = { env: AppEnv | null; confirm: string | null; dryRun: boolean; rest: string[] };

/** --env <段階> / --env=<段階> / --confirm=<段階> を読み、残りの引数を返す(--dry-run は残す) */
export function parseGuardFlags(argv: readonly string[]): GuardFlags {
  const rest: string[] = [];
  let env: string | null = null;
  let confirm: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--env") {
      env = argv[i + 1] ?? "";
      i += 1;
    } else if (arg.startsWith("--env=")) env = arg.slice("--env=".length);
    else if (arg.startsWith("--confirm=")) confirm = arg.slice("--confirm=".length);
    else rest.push(arg);
  }
  if (env !== null && !(APP_ENVS as readonly string[]).includes(env)) throw new GuardError(`--env ${env || "(空)"} は知らない段階です(${APP_ENVS.join(" / ")})`);
  return { env: env as AppEnv | null, confirm, dryRun: rest.includes("--dry-run"), rest };
}

/** ファイル名の段階(.env.development* / .env.staging* / .env.production*)。分からなければ null */
export function stageOfFileName(file: string): AppEnv | null {
  const m = /^\.env\.(development|staging|production)(?:\..+)?$/.exec(path.basename(file));
  return m ? (m[1] as AppEnv) : null;
}

/** 接続文字列の host / DB 名(資格情報は捨てる)。空・読めなければ null */
export function dbIdentity(url: string | undefined): string | null {
  if (!url || url.trim() === "") return null;
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return url.trim();
  }
}

/** 止める文に出す DB の名(host と DB 名だけ。読めない値は資格情報を含みうるので出さない) */
const shownDb = (url: string | undefined): string => {
  if (!url || url.trim() === "") return "空";
  try {
    const u = new URL(url);
    // host の無い形(例 "user:pass" は scheme "user:" と読まれる)は資格情報を含みうる
    return u.hostname ? `${u.hostname}${u.pathname}` : "読めない値";
  } catch {
    return "読めない値";
  }
};

/** 非対話の本番を通す危険な種類(devcheck の DANGER_KINDS のうち本番の 2 つ) */
export type DangerKind = "deploy" | "env_production";

/** 非対話の本番の門: その種類の方針と、作業場所の人の 1 回分の許可 */
export type AgentGate = { policy: "off" | "manual"; permitted: boolean; consume: () => void };

export type GuardIO = {
  cwd: string;
  env: Record<string, string | undefined>;
  isTTY: boolean;
  readFile: (file: string) => string | null;
  /** 1 行を読む(TTY のときだけ呼ぶ) */
  prompt: (question: string) => string;
  /** 非対話の本番の時だけ呼ぶ: 方針と許可を読む(方針が読めなければ投げる) */
  agentGate: (kind: DangerKind) => AgentGate;
  /** 通した時の 1 行(標準エラー) */
  say: (line: string) => void;
};

export type ResolveOptions = {
  /** 書く入口か(本番なら確認を求める)。読むだけなら false */
  write: boolean;
  /** DB に書くか(本番の DATABASE_URL が空なら止める) */
  db?: boolean;
  /** 何をするかの短い言葉(確認と止める文に出す) */
  what: string;
  /** 非対話の本番を通す危険な種類(既定 deploy = 本番の DB・外部への書き込みも「本番へ出す」に入る) */
  kind?: DangerKind;
};

export type WriteTarget = { stage: AppEnv; envFile: string; dryRun: boolean; rest: string[]; values: Record<string, string> };

const readValues = (io: GuardIO, file: string): Record<string, string> | null => {
  const text = io.readFile(path.resolve(io.cwd, file));
  return text === null ? null : parse(text);
};

/**
 * 本番に書く前の確認。TTY: --confirm=production か production と打つ。非対話: --confirm にかかわらず、kind の方針が manual で
 * 人の 1 回分の許可がある時だけ通す(off・許可なしは拒否、D420)。許可は読むだけ: 消すのは guardDeploy(本番の DB の反映 → pnpm live と
 * 続く時に、先の反映が許可を使い切らない)。非対話で通した時はその門を返す。通らなければ GuardError
 */
export function confirmProduction(flags: Pick<GuardFlags, "confirm">, io: GuardIO, what: string, kind: DangerKind = "deploy"): AgentGate | null {
  if (flags.confirm !== null && flags.confirm !== "production") throw new GuardError(`--confirm=${flags.confirm} は向き先(production)と違います`);
  if (io.isTTY) {
    if (flags.confirm === "production") return null;
    const answer = io.prompt(`⚠ ${what}: 本番(production)に向いています。続けるなら production と打ってください: `).trim();
    if (answer !== "production") throw new GuardError(`${what}: 確認が取れなかったので止めました(何もしていません)`);
    return null;
  }
  const key = policyKeyOf(kind);
  const sw = switchOf(kind) ?? kind;
  let gate: AgentGate;
  try {
    gate = io.agentGate(kind);
  } catch (error) {
    throw new GuardError(`${what}: 本番(production)に向いています。方針(repo.json の ${key})が読めません(${error instanceof Error ? error.message : String(error)})。何もしていません`);
  }
  if (gate.policy !== "manual") {
    throw new GuardError(`${what}: 本番(production)に向いています。非対話の本番は ${key} が off なので通しません(人が端末で打つ。任せるなら /repo-config で manual に)。何もしていません`);
  }
  if (!gate.permitted) {
    throw new GuardError(
      `${what}: 本番(production)に向いています。非対話の本番は人の 1 回分の許可(/allow ${sw})がある時だけ通します(--confirm=production だけでは通しません)。何もしていません`,
    );
  }
  io.say(`${what}: 人の 1 回分の許可 ${sw} で本番に通しました`);
  return gate;
}

/** 向き先を決めて確かめる(ファイルは読むが process.env には入れない)。通らなければ GuardError */
export function resolveTarget(argv: readonly string[], options: ResolveOptions, io: GuardIO): WriteTarget {
  const flags = parseGuardFlags(argv);
  // 食い違い: 書く入口は止める。読むだけの入口(write: false)は守る物が無いので、注意の 1 行を出して続ける(core/tools.md)
  const mismatch = (message: string): void => {
    if (options.write) throw new GuardError(message);
    io.say(`注意: ${message}(読むだけなので続けます)`);
  };
  const explicitFile = io.env.ENV_FILE && io.env.ENV_FILE.trim() !== "" ? io.env.ENV_FILE : null;
  const fileStage = explicitFile ? stageOfFileName(explicitFile) : null;
  if (explicitFile && !fileStage) throw new GuardError(`ENV_FILE=${explicitFile} の名前から段階が分かりません(.env.development / .env.staging / .env.production …)`);
  if (explicitFile && flags.env && fileStage !== flags.env) throw new GuardError(`ENV_FILE=${explicitFile}(${fileStage})と --env ${flags.env} が違います`);
  const stage: AppEnv = flags.env ?? fileStage ?? "development";
  const envFile = explicitFile ?? `.env.${stage}`;

  const fromFile = readValues(io, envFile);
  const hostMode = fromFile === null && !explicitFile && io.env.APP_ENV === stage;
  const base: Record<string, string> | null = hostMode ? { APP_ENV: stage } : fromFile;
  if (base === null) {
    const hint = stage === "development" ? "pnpm ops setup env で作る" : `本番・ステージングを指す時だけ要る。pnpm ops setup env ${envFile} で作る`;
    throw new GuardError(`${envFile} がありません(${hint})`);
  }
  const marker = base.APP_ENV;
  if (!marker) mismatch(`${envFile} に段階の印 APP_ENV がありません(APP_ENV=${stage} の 1 行を書く)`);
  else if (!(APP_ENVS as readonly string[]).includes(marker)) mismatch(`${envFile} の APP_ENV=${marker} は知らない段階です(${APP_ENVS.join(" / ")})`);
  else if (marker !== stage) mismatch(`${envFile} の段階の印 APP_ENV=${marker} がファイル名・向き先の ${stage} と違います`);

  const localFile = `${envFile}.local`;
  const local = explicitFile || hostMode ? null : readValues(io, localFile);
  if (local?.APP_ENV && local.APP_ENV !== stage) mismatch(`${localFile} の APP_ENV=${local.APP_ENV} が ${stage} と違います`);
  const values: Record<string, string> = hostMode ? {} : { ...base, ...(local ?? {}) };
  const dbUrl = hostMode ? io.env.DATABASE_URL : values.DATABASE_URL;
  if (io.env.APP_ENV && io.env.APP_ENV !== stage) mismatch(`環境変数 APP_ENV=${io.env.APP_ENV} が向き先の ${stage} と違います(シェルの APP_ENV を外す)`);
  // 継いだ DATABASE_URL はファイルの値より勝つ(guardEntry は上書きしない)。検査した DB と繋ぐ DB をそろえる(ホストの env は継いだ値そのもの)
  const inheritedDb = io.env.DATABASE_URL;
  if (!hostMode && inheritedDb && inheritedDb.trim() !== "" && dbIdentity(inheritedDb) !== dbIdentity(values.DATABASE_URL)) {
    mismatch(
      `環境変数 DATABASE_URL(${shownDb(inheritedDb)})が向き先 ${envFile} の DATABASE_URL(${shownDb(values.DATABASE_URL)})と違います(シェルの DATABASE_URL を外す)`,
    );
  }

  if (stage === "production") {
    const prodDb = dbIdentity(dbUrl);
    if (options.db && prodDb === null) throw new GuardError(`${options.what}: 本番の DATABASE_URL が空です(リリース前 = 未設定。DB に書けません)`);
    const dev = readValues(io, ".env.development");
    const devDb = dbIdentity(dev?.DATABASE_URL);
    // 止めない(D433: 守る物は本番の確認とデータの消える文の問いが持つ)。開発の作業も本番の DB に書くことを知らせる
    if (prodDb !== null && devDb !== null && prodDb === devDb) io.say(`注意: 本番と開発が同じ DB(${prodDb})を指しています — 開発の作業もこの DB に書きます。分けるなら Neon のブランチ`);
  }
  if (stage === "development" && options.db && options.write) {
    // 開発を指して DB に書く入口でも同じ事実を知らせる(止めない、D433・D490 (1))。本番の値が無い(リリース前)なら何も出さない
    const devDb = dbIdentity(dbUrl);
    const prod = readValues(io, ".env.production");
    const prodDb = prod === null ? null : dbIdentity({ ...prod, ...(readValues(io, ".env.production.local") ?? {}) }.DATABASE_URL);
    if (devDb !== null && prodDb !== null && devDb === prodDb) io.say(`注意: 開発の作業が本番の DB(${devDb})に書きます(.env.production の DATABASE_URL と同じ) — 分けるなら Neon のブランチ`);
  }
  if (options.write && stage === "production") confirmProduction(flags, io, options.what, options.kind ?? "deploy");
  else if (flags.confirm !== null && flags.confirm !== stage) mismatch(`--confirm=${flags.confirm} は向き先(${stage})と違います`);

  return { stage, envFile: hostMode ? "(ホストの env)" : envFile, dryRun: flags.dryRun, rest: flags.rest, values };
}

/** 標準入力から 1 行を同期で読む(TTY 用) */
function promptLineSync(question: string): string {
  writeSync(2, question);
  let fd = 0;
  let opened = false;
  try {
    fd = openSync("/dev/tty", "rs");
    opened = true;
  } catch {
    fd = 0;
  }
  const buf = Buffer.alloc(1);
  let line = "";
  try {
    while (readSync(fd, buf, 0, 1, null) === 1) {
      const ch = buf.toString("utf8");
      if (ch === "\n") break;
      line += ch;
    }
  } finally {
    if (opened) closeSync(fd);
  }
  return line.replace(/\r$/, "");
}

/** 本物の入出力 */
export const realIO = (): GuardIO => ({
  cwd: process.cwd(),
  env: process.env,
  isTTY: Boolean(process.stdin.isTTY && process.stderr.isTTY),
  readFile: (file) => (existsSync(file) ? readFileSync(file, "utf8") : null),
  prompt: promptLineSync,
  agentGate: (kind) => {
    const root = checkoutRoot(process.cwd());
    const { policy } = agentPolicyFromFile(root, parseRepoJson);
    const sw = switchOf(kind);
    return {
      policy: policy[kind] === "manual" ? "manual" : "off",
      permitted: Boolean(sw && readPermit(root)?.switches.includes(sw)),
      consume: () => {
        if (sw) consumePermit(root, sw);
      },
    };
  },
  say: (line) => console.error(`✓ ${line}`),
});

/** process.argv(先頭 2 つの後)から守りの旗を外す */
function stripGuardFlags(): void {
  const { rest } = parseGuardFlags(process.argv.slice(2));
  process.argv.splice(2, process.argv.length - 2, ...rest);
}

/** --help / -h なら入口の使い方を出して終わる(env ファイルを読む前・何かを打つ前) */
function stopOnHelp(): void {
  if (!helpAsked(process.argv.slice(2))) return;
  console.log(usageOf(process.argv[1]));
  process.exit(0);
}

const fail = (error: unknown): never => {
  if (error instanceof GuardError) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
  throw error;
};

/**
 * 入口の先頭で呼ぶ: 向き先を決めて確かめ、env ファイルの値を process.env に入れる(既にある値は上書きしない)。
 * 守りの旗を process.argv から外す。通らなければ理由を出して exit 1(何もしない)
 */
export function guardEntry(options: ResolveOptions): WriteTarget {
  stopOnHelp();
  try {
    const target = resolveTarget(process.argv.slice(2), options, realIO());
    for (const [key, value] of Object.entries(target.values)) if (process.env[key] === undefined) process.env[key] = value;
    if (!target.envFile.startsWith("(")) process.env.ENV_FILE = target.envFile;
    stripGuardFlags();
    return target;
  } catch (error) {
    return fail(error);
  }
}

/** デプロイの入口: 本番に出す時だけ確認(env ファイルは読まない)。kind = 非対話の本番を通す種類(Vercel の env は env_production)。守りの旗を外す */
export function guardDeploy(what: string, production: boolean, kind: DangerKind = "deploy"): void {
  stopOnHelp();
  try {
    const flags = parseGuardFlags(process.argv.slice(2));
    if (production) confirmProduction(flags, realIO(), what, kind)?.consume();   // 許可を消すのはここだけ
    stripGuardFlags();
  } catch (error) {
    fail(error);
  }
}
