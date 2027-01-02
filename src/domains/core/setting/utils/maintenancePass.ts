// src/domains/core/setting/utils/maintenancePass.ts
// メンテナンス中に通す画面と API の一覧の判定(純粋関数)。fork は設定 maintenance.pages / maintenance.apis に足す物(add)と外す物(remove)だけを書く。
// - 画面の上流の初期値 = 下の UPSTREAM_PAGES。API の上流の初期値 = 各ルートの宣言(src/lib/routeFactory/README.md「メンテナンス中の書き込みの停止」)
// - 住所の書き方は門番と同じ @/lib/pathPattern("/x" = その下も全部・"=/x" = そこだけ・"*" = 区切り 1 つ)。同じ住所が add と remove の両方に当たれば remove が勝つ
// - 読み手: 画面 = ../plugs/proxyHandlers/maintenance.ts、API = ../plugs/routeFactoryMaintenance/maintenance.ts(どちらも読み込み時に判定を作るので、書き方の誤りはそこで止まる)

import { ConfigError } from "@/lib/defineConfig";
import { matchesPath, patternProblem } from "@/lib/pathPattern/index.mjs";

/** 足す物と外す物 */
export type MaintenancePassRules = { add: readonly string[]; remove: readonly string[] };

/** 画面の段がいつも通す住所(フレームワークの資産と API)。API の書き込みを止めるのは API ルートの Factory */
const SYSTEM_PATHS = ["/_next", "/api"] as const;

/**
 * 上流がメンテナンス中も通す画面。新規登録(/signup の下・/entry・/auth/continue)は API も止まるので入れない。
 * メンテナンスの画面(maintenance.redirectTo)はいつも通るので書かない
 */
const UPSTREAM_PAGES = [
  ...SYSTEM_PATHS,
  "/assets",
  "=/login",
  "=/logout",
  "=/admin/login",
  "=/privacy-policy",
  "=/terms",
  "=/tradelaw",
] as const;

const API_METHODS: readonly string[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/** 符号化を区切りごとに解く("/%6Cogin" を "/login" と同じに見る)。解けない区切りはそのまま、解いて出た / は区切りにしない */
function decodePath(pathname: string): string {
  return pathname
    .split("/")
    .map((segment) => {
      try {
        return decodeURIComponent(segment).replaceAll("/", "%2F");
      } catch {
        return segment;
      }
    })
    .join("/");
}

const matchesAny = (pathname: string, patterns: readonly string[]) => patterns.some((pattern) => matchesPath(pathname, pattern));

const pathOfPattern = (pattern: string) => pattern.replace(/^=/, "");

/** 画面の一覧の書き方の誤り(無ければ null) */
export function pageEntryProblem(entry: string): string | null {
  const problem = patternProblem(entry);
  if (problem) return problem;
  if (matchesAny(pathOfPattern(entry), SYSTEM_PATHS)) return `${entry}: /api と /_next は画面の一覧に書けない(API は maintenance.apis に書く)`;
  return null;
}

type ApiEntry = { methods: readonly string[] | null; pattern: string };

/** "POST /api/x"・"PUT,DELETE /api/x/*"・"/api/x"(方法を書かない = 書く経路の全部) */
function parseApiEntry(entry: string): ApiEntry {
  const at = entry.indexOf(" ");
  return at === -1 ? { methods: null, pattern: entry } : { methods: entry.slice(0, at).split(","), pattern: entry.slice(at + 1) };
}

/** API の一覧の書き方の誤り(無ければ null) */
export function apiEntryProblem(entry: string): string | null {
  const { methods, pattern } = parseApiEntry(entry);
  const unknown = methods?.find((method) => !API_METHODS.includes(method));
  if (unknown !== undefined) return `${entry}: 知らない方法 "${unknown}"(${API_METHODS.join("・")} を , でつなぎ、空白 1 つの後に住所)`;
  const problem = patternProblem(pattern);
  if (problem) return problem;
  if (!matchesPath(pathOfPattern(pattern), "/api")) return `${entry}: API の一覧は /api の下だけ(画面は maintenance.pages に書く)`;
  return null;
}

/** 書き方の誤りがあれば投げる(効かない書き方に気づけるように) */
function assertEntries(key: string, rules: MaintenancePassRules, problemOf: (entry: string) => string | null): void {
  const problems = [...rules.add, ...rules.remove].map(problemOf).filter((problem) => problem !== null);
  if (problems.length > 0) throw new ConfigError("setting", `maintenance.${key}: ${problems.join(" / ")}`);
}

/** 画面の判定を作る: 上流の一覧か add に当たり、remove に当たらなければ通す */
export function createPagePass(rules: MaintenancePassRules): (pathname: string) => boolean {
  assertEntries("pages", rules, pageEntryProblem);
  return (pathname) => {
    const path = decodePath(pathname);
    if (matchesAny(path, SYSTEM_PATHS)) return true;
    return (matchesAny(path, UPSTREAM_PAGES) || matchesAny(path, rules.add)) && !matchesAny(path, rules.remove);
  };
}

/** API の設定の答えを作る: "stop" = 外した・"pass" = 足した・null = どちらにも無い(ルートの宣言のまま) */
export function createApiPass(rules: MaintenancePassRules): (request: { method: string; pathname: string }) => "pass" | "stop" | null {
  assertEntries("apis", rules, apiEntryProblem);
  const add = rules.add.map(parseApiEntry);
  const remove = rules.remove.map(parseApiEntry);
  return (request) => {
    const path = decodePath(request.pathname);
    // HEAD は GET の route が答える
    const upper = request.method.toUpperCase();
    const method = upper === "HEAD" ? "GET" : upper;
    const hit = (entry: ApiEntry) => (entry.methods === null || entry.methods.includes(method)) && matchesPath(path, entry.pattern);
    if (remove.some(hit)) return "stop";
    return add.some(hit) ? "pass" : null;
  };
}
