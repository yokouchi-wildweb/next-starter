// scripts/workflow/init/lib.status.ts
//
// pnpm workflow init status の部品: /settle の道のり(■ 済 ▶ 今ここ □ これから)と状態の表を描く。読むだけ(何も書かない)。
// 集める所(git・gh・tmux・答え)と描く所を分ける。gh と tmux と子の処理は Probes で差し替えられる(テスト)。
// 図はこの命令が描き、スキル /settle は今いる段(と聞いた数)を渡すだけ。表は --table で選ぶ: facts = 状態の表 / answers = 答えの表 / none = 道のりだけ。
// 規則と使い方: scripts/workflow/init/README.md

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { EXAMPLE_BUSINESS } from "@/lib/business";

import { readValues } from "../repo-json/lib.mjs";
import { inspect } from "../tmux-launch/lib.mjs";
import { InitError, loadAnswers, planRows, prepare, type LoadedAnswers, type Runner } from "./lib";

/** /settle の段(この順) */
export const STAGES = [
  { id: "check", name: "確かめる" },
  { id: "ask", name: "聞く" },
  { id: "plan", name: "計画" },
  { id: "apply", name: "実行" },
  { id: "report", name: "報告" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];

/** 答えのファイルの既定の置き場(スキル /settle が書く) */
export const DEFAULT_ANSWERS = ".agent/settle.answers.json";

/** 道のりの下に出す表: facts = 状態の表(既定)/ answers = 答えの表 / none = 道のりだけ(質問ごと) */
export const TABLES = ["facts", "answers", "none"] as const;
export type TableId = (typeof TABLES)[number];

export type StatusOptions = { stage: StageId; asked: { k: number; n: number } | null; table: TableId; repo: string | null; answersPath: string; json: boolean };

export function parseStatusOptions(args: string[]): StatusOptions {
  const usage = "pnpm workflow init status [--stage=check|ask|plan|apply|report] [--asked=<k>/<N>] [--table=facts|answers|none] [--repo=<owner>/<name>] [--answers=<道>] [--json]";
  const options: StatusOptions = { stage: "check", asked: null, table: "facts", repo: null, answersPath: DEFAULT_ANSWERS, json: false };
  for (const arg of args) {
    const [key, value] = arg.includes("=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg, ""];
    if (key === "--stage" && STAGES.some((s) => s.id === value)) options.stage = value as StageId;
    else if (key === "--asked" && /^\d+\/\d+$/.test(value)) {
      const [k, n] = value.split("/").map(Number);
      options.asked = { k, n };
    } else if (key === "--table" && TABLES.includes(value as TableId)) options.table = value as TableId;
    else if (key === "--repo" && /^[\w.-]+\/[\w.-]+$/.test(value)) options.repo = value;
    else if (key === "--answers" && value) options.answersPath = value;
    else if (arg === "--json") options.json = true;
    else throw new InitError(`不明な引数: ${arg}(${usage})`);
  }
  return options;
}

/** 表の 1 行: 項目・状態・次の手(無ければ -) */
export type Fact = { item: string; state: string; next: string };

export type GhState = { installed: false } | { installed: true; login: string | null };
export type RepoState = "none" | "empty" | "content" | "unknown";
export type TmuxState = "ok" | "stale" | "missing" | "no-tmux";

/** 外を読む所(テストは差し替える) */
export type Probes = { gh: () => GhState; repo: (name: string) => RepoState; tmux: () => TmuxState; runner: Runner };

const run = (command: string, args: string[], cwd?: string) => spawnSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

export const realProbes: Probes = {
  gh: () => {
    const status = run("gh", ["auth", "status"]);
    if (status.error) return { installed: false };
    if (status.status !== 0) return { installed: true, login: null };
    const user = run("gh", ["api", "user", "--jq", ".login"]);
    return { installed: true, login: user.status === 0 ? user.stdout.trim() || "?" : "?" };
  },
  repo: (name) => {
    const view = run("gh", ["repo", "view", name, "--json", "isEmpty", "--jq", ".isEmpty"]);
    if (view.error) return "unknown";
    if (view.status !== 0) return /Could not resolve to a Repository/.test(view.stderr) ? "none" : "unknown";
    return view.stdout.trim() === "true" ? "empty" : "content";
  },
  tmux: () => {
    const state = inspect();
    if (!state.tmux) return "no-tmux";
    if (state.ok || (state.newer && state.rcOk && state.tmuxConfOk)) return "ok";
    return state.stale ? "stale" : "missing";
  },
  // 答えの行が name-check を呼ぶ(読むだけ)。出力は表に混ぜない
  runner: (command, args, cwd) => {
    execFileSync(command, args, { cwd, stdio: "ignore" });
  },
};

const tryGit = (root: string, args: string[]) => {
  const out = run("git", args, root);
  return out.status === 0 ? out.stdout.trim() : null;
};

/** 状態の表の行を集める(読むだけ) */
export function collectFacts(root: string, options: Pick<StatusOptions, "repo" | "answersPath">, probes: Probes = realProbes): Fact[] {
  const facts: Fact[] = [];
  const remotes = (tryGit(root, ["remote"]) ?? "").split("\n").filter(Boolean);
  const origin = remotes.includes("origin") ? tryGit(root, ["remote", "get-url", "origin"]) : null;
  if (remotes.includes("upstream")) facts.push({ item: "clone", state: `走らせ直し(upstream あり、origin = ${origin ?? "なし"})`, next: "-" });
  else if (origin) {
    const itself = sourceItself(root);
    if (itself) facts.push({ item: "clone", state: itself, next: "ここでは走らせない(fork 先の新しい clone で /settle)" });
    else facts.push({ item: "clone", state: `生まれたて(origin = ${origin})`, next: "-" });
  }
  else facts.push({ item: "clone", state: "origin なし", next: "fork 元の URL を聞く" });

  const shallow = tryGit(root, ["rev-parse", "--is-shallow-repository"]) === "true";
  facts.push(shallow ? { item: "履歴", state: "浅い", next: "git fetch --unshallow" } : { item: "履歴", state: "全部", next: "-" });

  facts.push(existsSync(path.join(root, "node_modules")) ? { item: "部品", state: "あり", next: "-" } : { item: "部品", state: "なし", next: "pnpm install" });

  const gh = probes.gh();
  if (!gh.installed) facts.push({ item: "GitHub", state: "gh なし", next: "gh を入れる" });
  else if (gh.login === null) facts.push({ item: "GitHub", state: "未ログイン", next: "! gh auth login" });
  else facts.push({ item: "GitHub", state: `ログイン済み(${gh.login})`, next: "-" });

  if (options.repo) {
    const repo = gh.installed && gh.login !== null ? probes.repo(options.repo) : "unknown";
    const byRepo: Record<RepoState, Fact> = {
      none: { item: "リポ", state: `${options.repo} 無い`, next: "作る(承認の後)" },
      empty: { item: "リポ", state: `${options.repo} 空`, next: "-" },
      content: { item: "リポ", state: `${options.repo} 中身あり`, next: "push 先にしてよいか確かめる" },
      unknown: { item: "リポ", state: `${options.repo} 読めない`, next: "GitHub にログインしてから" },
    };
    facts.push(byRepo[repo]);
  }

  facts.push(answersFact(root, options.answersPath, probes.runner));

  const tmux = probes.tmux();
  const byTmux: Record<TmuxState, Fact> = {
    ok: { item: "tmux 起動", state: "済", next: "-" },
    stale: { item: "tmux 起動", state: "古い", next: "pnpm workflow tmux-launch setup" },
    missing: { item: "tmux 起動", state: "未", next: "pnpm workflow tmux-launch setup" },
    "no-tmux": { item: "tmux 起動", state: "tmux なし", next: "sudo apt install tmux / brew install tmux" },
  };
  facts.push(byTmux[tmux]);
  return facts;
}

/**
 * upstream なし・origin だけの checkout が fork 元そのもの(Tier1 の作業場所など)かを、生まれたての clone に無い跡で見る。
 * (a) linked worktree / (b) ほかの worktree がある / (c) HEAD の reflog に clone 以外の行 かつ (d) .env.development か .env.production。
 * 生まれたての clone は reflog が `clone: from` の 1 行、worktree 1 つ、env なし。フォルダ名は使わない(git clone の既定で同じ名になる)
 */
function sourceItself(root: string): string | null {
  const reasons: string[] = [];
  const gitDir = tryGit(root, ["rev-parse", "--absolute-git-dir"]);
  const commonDir = tryGit(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (gitDir && commonDir && gitDir !== commonDir) reasons.push("作業用の worktree の中");
  const worktrees = (tryGit(root, ["worktree", "list", "--porcelain"]) ?? "").split("\n").filter((line) => line.startsWith("worktree ")).length;
  if (worktrees > 1) reasons.push(`worktree が ${worktrees} 個`);
  const reflog = (tryGit(root, ["reflog", "--format=%gs", "HEAD"]) ?? "").split("\n").filter(Boolean);
  const worked = reflog.some((line) => !line.startsWith("clone: "));
  const env = [".env.development", ".env.production"].filter((file) => existsSync(path.join(root, file)));
  if (worked && env.length) reasons.push(`作業の跡(git の操作の履歴)と ${env.join("・")}`);
  if (!reasons.length) return null;
  let values: Record<string, string | boolean> = {};
  try {
    values = readValues(root);
  } catch {
    // repo.json が読めなくても判定は変わらない(名前だけ出せない)
  }
  const who = values.tier === "root" ? "上流(Tier1)" : `fork 元(${typeof values.repo_id === "string" ? values.repo_id : "?"})`;
  return `${who}そのもの(${reasons.join("、")})`;
}

/** 答えの行: ファイルが無い / init の計画の数 / 誤りの数(init plan と同じ判定、何も書かない) */
function answersFact(root: string, answersPath: string, runner: Runner): Fact {
  const file = path.resolve(root, answersPath);
  if (!existsSync(file)) return { item: "答え", state: `まだ無い(${answersPath})`, next: "-" };
  try {
    const rows = planRows(root, prepare(root, { answersPath: file, push: true, json: false }, runner));
    const done = rows.filter((row) => row.state === "done").length;
    const left = rows.length - done;
    return { item: "答え", state: `計画 済み ${done}・書く ${left}`, next: left ? "pnpm workflow init apply" : "-" };
  } catch (error) {
    if (!(error instanceof InitError)) throw error;
    const count = error.message.split("\n").filter((line) => line.startsWith("- ")).length || 1;
    return { item: "答え", state: `誤り ${count} 件`, next: `pnpm workflow init plan --answers=${answersPath}` };
  }
}

/** 答えの表の 1 行: 番号・項目・値・出どころ */
export type AnswerSource = "答え" | "導いた" | "既定" | "例のまま";
export type AnswerRow = { no: number; item: string; value: string; source: AnswerSource };
/** 答えの表(出せない時は reasons に理由を 1 行ずつ) */
export type AnswersView = { rows: AnswerRow[]; reasons: string[] };

/** 事業の素性の行に出す鍵(この順)。会社は 1 行に要約する */
const BUSINESS_ROWS = ["serviceName", "serviceNameShort", "description", "domain", "url", "mail.defaultFrom", "mail.defaultFromName", "launchedAt"] as const;
const COMPANY_KEYS = ["name", "representative", "postalCode", "address", "phone", "email"] as const;

const valueAt = (obj: unknown, key: string): unknown =>
  key.split(".").reduce<unknown>((at, part) => (at && typeof at === "object" ? (at as Record<string, unknown>)[part] : undefined), obj);

/** 答えの表の行を集める。導く値と誤りは init plan と同じ loadAnswers で決める(何も書かない) */
export function collectAnswers(root: string, answersPath: string, runner: Runner = realProbes.runner): AnswersView {
  const file = path.resolve(root, answersPath);
  if (!existsSync(file)) return { rows: [], reasons: [`答えのファイル ${answersPath} が無い`] };
  let loaded: LoadedAnswers;
  try {
    loaded = loadAnswers(root, readFileSync(file, "utf8"), runner);
  } catch (error) {
    if (!(error instanceof InitError)) throw error;
    const lines = error.message.split("\n").filter((line) => line.startsWith("- ")).map((line) => line.slice(2));
    return { rows: [], reasons: lines.length ? lines : [error.message] };
  }
  const { answers, derived } = loaded;
  const business = loaded.business ?? EXAMPLE_BUSINESS;
  const patch = answers.business ?? {};
  const rows: Omit<AnswerRow, "no">[] = [
    { item: "repo_id", value: answers.repo_id, source: "答え" },
    { item: "tier", value: answers.tier, source: "答え" },
    { item: "origin", value: answers.origin, source: "答え" },
    { item: "overview", value: answers.overview, source: "答え" },
    answers.package_name ? { item: "package_name", value: answers.package_name, source: "答え" } : { item: "package_name", value: answers.repo_id, source: "導いた" },
  ];
  for (const key of BUSINESS_ROWS) {
    const source: AnswerSource = valueAt(patch, key) !== undefined ? "答え" : derived.includes(key) ? "導いた" : "例のまま";
    rows.push({ item: key, value: String(valueAt(business, key) ?? "-"), source });
  }
  const company = COMPANY_KEYS.map((key) => String(valueAt(business, `company.${key}`) ?? "-")).join("・");
  rows.push({ item: "会社", value: company, source: valueAt(patch, "company") !== undefined ? "答え" : "例のまま" });
  rows.push(answers.vercel_plan ? { item: "vercel_plan", value: answers.vercel_plan, source: "答え" } : { item: "vercel_plan", value: "hobby", source: "既定" });
  const agent = Object.entries(answers.agent ?? {});
  rows.push(agent.length ? { item: "agent", value: agent.map(([k, v]) => `${k}=${v}`).join("、"), source: "答え" } : { item: "agent", value: "fork 元のまま", source: "既定" });
  const features = Object.entries(answers.features ?? {});
  rows.push(features.length ? { item: "features", value: features.map(([k, v]) => `${k} ${v ? "on" : "off"}`).join("、"), source: "答え" } : { item: "features", value: "fork 元のまま", source: "既定" });
  return { rows: rows.map((row, i) => ({ no: i + 1, ...row })), reasons: [] };
}

/** 道のりの 1 行: 今の段より前 ■、今 ▶、後 □。聞くの段に (k/N) */
export function renderRoad(stage: StageId, asked: StatusOptions["asked"]): string {
  const at = STAGES.findIndex((s) => s.id === stage);
  const parts = STAGES.map((s, i) => {
    const mark = i < at ? "■" : i === at ? "▶" : "□";
    const count = s.id === "ask" && asked ? `(${asked.k}/${asked.n})` : "";
    return `${mark} ${s.name}${count}`;
  });
  return `道のり: ${parts.join(" ─ ")}`;
}

/** 端末の桁数(全角は 2 桁) */
export function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const wide =
      (code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe4f) || (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) || code >= 0x20000;
    width += wide ? 2 : 1;
  }
  return width;
}

const pad = (text: string, width: number) => text + " ".repeat(Math.max(0, width - displayWidth(text)));

/** 罫線だけの表(見出し + 行、全角は 2 桁で揃える) */
export function renderGrid(header: string[], body: string[][]): string {
  const cols = header.map((_, i) => Math.max(...[header, ...body].map((cells) => displayWidth(cells[i] ?? ""))));
  const line = (left: string, mid: string, right: string) => `${left}${cols.map((w) => "─".repeat(w + 2)).join(mid)}${right}`;
  const row = (cells: string[]) => `│ ${cols.map((w, i) => pad(cells[i] ?? "", w)).join(" │ ")} │`;
  return [line("┌", "┬", "┐"), row(header), line("├", "┼", "┤"), ...body.map(row), line("└", "┴", "┘")].join("\n");
}

/** 状態の表 */
export function renderTable(facts: Fact[]): string {
  return renderGrid(["項目", "状態", "次の手"], facts.map((f) => [f.item, f.state, f.next]));
}

/** 答えの表(出せない時は理由を 1 行ずつ) */
export function renderAnswers(view: AnswersView): string {
  if (view.reasons.length) return ["答えの表を出せない:", ...view.reasons.map((reason) => `- ${reason}`)].join("\n");
  return renderGrid(["番号", "項目", "値", "出どころ"], view.rows.map((r) => [String(r.no), r.item, r.value, r.source]));
}

/** 道のりの下に出す物(--table で選んだ物だけ入る) */
export type StatusView = { facts?: Fact[]; answers?: AnswersView };

/** 道のり + 選んだ表(--json は同じ中身をそのまま) */
export function renderStatus(options: Pick<StatusOptions, "stage" | "asked" | "json">, view: StatusView): string {
  if (options.json) {
    const at = STAGES.findIndex((s) => s.id === options.stage);
    const road = STAGES.map((s, i) => ({ id: s.id, name: s.name, mark: i < at ? "done" : i === at ? "now" : "todo" }));
    return JSON.stringify({ stage: options.stage, asked: options.asked, road, ...view }, null, 2);
  }
  const parts = [renderRoad(options.stage, options.asked)];
  if (view.facts) parts.push(renderTable(view.facts));
  if (view.answers) parts.push(renderAnswers(view.answers));
  return parts.join("\n");
}

/** --table に合わせて集める(読むだけ) */
export function collectView(root: string, options: StatusOptions, probes: Probes = realProbes): StatusView {
  if (options.table === "facts") return { facts: collectFacts(root, options, probes) };
  if (options.table === "answers") return { answers: collectAnswers(root, options.answersPath, probes.runner) };
  return {};
}
