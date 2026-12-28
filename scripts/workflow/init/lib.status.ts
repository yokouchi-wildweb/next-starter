// scripts/workflow/init/lib.status.ts
//
// pnpm workflow init status の部品: /settle の道のり(■ 済 ▶ 今ここ □ これから)と状態の表を描く。読むだけ(何も書かない)。
// 集める所(git・gh・tmux・答え)と描く所を分ける。gh と tmux と子の処理は Probes で差し替えられる(テスト)。
// 図はこの命令が描き、スキル /settle は今いる段(と聞いた数)を渡すだけ。
// 規則と使い方: scripts/workflow/init/README.md

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

import { inspect } from "../tmux-launch/lib.mjs";
import { InitError, planRows, prepare, type Runner } from "./lib";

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

export type StatusOptions = { stage: StageId; asked: { k: number; n: number } | null; repo: string | null; answersPath: string; json: boolean };

export function parseStatusOptions(args: string[]): StatusOptions {
  const usage = "pnpm workflow init status [--stage=check|ask|plan|apply|report] [--asked=<k>/<N>] [--repo=<owner>/<name>] [--answers=<道>] [--json]";
  const options: StatusOptions = { stage: "check", asked: null, repo: null, answersPath: DEFAULT_ANSWERS, json: false };
  for (const arg of args) {
    const [key, value] = arg.includes("=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg, ""];
    if (key === "--stage" && STAGES.some((s) => s.id === value)) options.stage = value as StageId;
    else if (key === "--asked" && /^\d+\/\d+$/.test(value)) {
      const [k, n] = value.split("/").map(Number);
      options.asked = { k, n };
    } else if (key === "--repo" && /^[\w.-]+\/[\w.-]+$/.test(value)) options.repo = value;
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
  else if (origin) facts.push({ item: "clone", state: `生まれたて(origin = ${origin})`, next: "-" });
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

/** 状態の表(罫線だけ) */
export function renderTable(facts: Fact[]): string {
  const header: Fact = { item: "項目", state: "状態", next: "次の手" };
  const cols = (["item", "state", "next"] as const).map((key) => Math.max(...[header, ...facts].map((f) => displayWidth(f[key]))));
  const line = (left: string, mid: string, right: string) => `${left}${cols.map((w) => "─".repeat(w + 2)).join(mid)}${right}`;
  const row = (f: Fact) => `│ ${pad(f.item, cols[0])} │ ${pad(f.state, cols[1])} │ ${pad(f.next, cols[2])} │`;
  return [line("┌", "┬", "┐"), row(header), line("├", "┼", "┤"), ...facts.map(row), line("└", "┴", "┘")].join("\n");
}

/** 道のり + 表(--json は事実をそのまま) */
export function renderStatus(options: Pick<StatusOptions, "stage" | "asked" | "json">, facts: Fact[]): string {
  if (options.json) {
    const at = STAGES.findIndex((s) => s.id === options.stage);
    const road = STAGES.map((s, i) => ({ id: s.id, name: s.name, mark: i < at ? "done" : i === at ? "now" : "todo" }));
    return JSON.stringify({ stage: options.stage, asked: options.asked, road, facts }, null, 2);
  }
  return `${renderRoad(options.stage, options.asked)}\n${renderTable(facts)}`;
}
