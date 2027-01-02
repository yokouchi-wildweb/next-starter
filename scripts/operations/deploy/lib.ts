// scripts/operations/deploy/lib.ts — デプロイの動作(all・app・room)が共有する段
//
// 段: checkPublicUrl(アプリを本番に出す時だけ、守りの前) → 守り guardDeploy → checkCron(事前検査) → syncEnv(アプリを本番に出す時だけ) → deployRoom(Worker) → deployApp(Vercel)。
// どの段も失敗したら理由を出して exit 1 で止める(次の段に進まない)。
// 本番に出す前の確認は共通の守り(scripts/runner/guard の guardDeploy): 手で打つなら「production」と打たせ、
// 非対話(TTY なし・CI・エージェント)は方針 agent.deploy と人の 1 回分の許可 dep がある時だけ通す(--confirm=production だけでは通さない、
// D420)。プレビュー(--prod でない vercel)は確認なし。
// env ファイルは上げない(ホスティング側の env で動く)。本番に出す前に .env.production の鍵で Vercel の本番に無い名だけを
// その値で足す(syncEnv: 足すだけ・上書きしない・足した名を画面に。デプロイの守りの後なので evp は見ない、D462 (2))。アプリ(Vercel)に上げるのは HEAD の commit の中身だけ:
// git archive で一時の場所に書き出し、リンク(.vercel/project.json か .vercel/repo.json、ある方)だけを写してそこから vercel を呼ぶ(作業場所の .env*・
// 未追跡・無視されたファイル・手元の build は上がらない。上がる木 = セーフポイントの知らせが見た commit)。
// 本番に出す時は確認の後に今セーフポイントの上かを 1 行出す(reportSafePoint。止めない、D317。仕様 = .notices/README.md「区切り(checkpoint)と区間適用」のセーフポイント)。

import { execSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { realtimeRoomConfig } from "@/lib/realtimeRoom";
import { isFallbackBaseUrlPlaceholder, isPlaceholderBaseUrl } from "@/lib/url";
import { ENV_PRODUCTION } from "../setup/lib.envFile.mjs";
import { isLocalUrlValue } from "../setup/lib.localUrl.mjs";
import { readVercelProductionNames, syncProductionEnv, vercelLinkFiles } from "../vercel/lib.vercel.mjs";
import { parseEnvFile } from "../../workflow/backend-selection/lib.mjs";
import { deployPosition } from "../../workflow/notices/safePoint.mjs";
import { deployRoomWorker, roomDeployReady } from "../room/lib.deploy";

export const repoRoot = path.resolve(import.meta.dirname, "../../..");

/**
 * 事前検査: cron の配線(vercel.json の crons が src/app/api/cron/*\/task.ts と一致するか)。
 * 配線漏れのまま本番に出すと prune 系が動かずテーブルが無制限に増えるため、どのデプロイの前にも止める
 */
export function checkCron(): void {
  try {
    execSync("pnpm check cron", { cwd: repoRoot, stdio: "inherit" });
  } catch {
    console.error("\n✗ cron の配線に問題があるため、デプロイを中止します（src/lib/cron/README.md 参照）");
    process.exit(1);
  }
}

const PUBLIC_URL_NAME = "APP_BASE_URL";

/** 本番の公開 URL に使えない APP_BASE_URL の理由(手元の URL・見本の値)。使える値・空は null */
function unusablePublicUrl(value: string): string | null {
  if (isLocalUrlValue(value)) return "手元の URL";
  if (isPlaceholderBaseUrl(value)) return "見本の値のまま";
  return null;
}

/** デプロイの前の揃えで Vercel に送らない理由(APP_BASE_URL の手元の URL・見本の値だけ。ほかの名前は全部送る) */
export const notSentToVercel = (name: string, value: string): string | null => (name === PUBLIC_URL_NAME ? unusablePublicUrl(value) : null);

/**
 * 本番の公開 URL が決まっているか。決まっている = .env.production の値が公開の URL・設定の baseUrl(business.url)が見本でない・
 * Vercel の本番に名前がある、のどれか(Vercel は値を読めないので名前だけ。前の 2 つで決まれば呼ばない)。
 * unknown = 名前を読めない(理由つき)
 */
export function publicUrlState(deps: {
  local: string;
  fallbackIsSample: boolean;
  readNames: () => { names: Set<string> } | { unread: string };
}): { state: "decided" } | { state: "undecided" } | { state: "unknown"; why: string } {
  if (deps.local.trim() !== "" && unusablePublicUrl(deps.local) === null) return { state: "decided" };
  if (!deps.fallbackIsSample) return { state: "decided" };
  const read = deps.readNames();
  if ("unread" in read) return { state: "unknown", why: read.unread };
  return { state: read.names.has(PUBLIC_URL_NAME) ? "decided" : "undecided" };
}

/**
 * 本番の公開 URL がどこにも決まっていなければ、出す前に止める(D56: メールのリンクや外部ログインの戻り先を作る所が本番で投げるため)。
 * 守り guardDeploy の前に呼ぶ: 止める時に人の 1 回分の許可を使わない。Vercel は見るだけ(env ls)。
 * 名前を読めない時は止めず 1 行出す(.env.production があれば、後の揃え syncEnv が同じ理由で止める)
 */
export function checkPublicUrl(appProduction: boolean): void {
  if (!appProduction) return;
  const file = path.join(repoRoot, ENV_PRODUCTION);
  const result = publicUrlState({
    local: existsSync(file) ? (parseEnvFile(readFileSync(file, "utf8")).get(PUBLIC_URL_NAME) ?? "") : "",
    fallbackIsSample: isFallbackBaseUrlPlaceholder(),
    readNames: () => readVercelProductionNames({ root: repoRoot }),
  });
  if (result.state === "unknown") console.log(`注意: 本番の公開 URL が決まっているか確かめられません(${result.why})`);
  if (result.state !== "undecided") return;
  console.error("✗ 本番の公開 URL が決まっていないため、デプロイを中止します。src/business/business.ts の url を本番の URL にして commit するか、pnpm ops vercel env-add APP_BASE_URL production で Vercel に置いてください(docs/setup/services/appBaseUrl.md)");
  process.exit(1);
}

/** ルームサーバー(servers/room)。中身は pnpm ops room deploy(enabled=false なら skip = exit 0) */
export function deployRoom(): void {
  // 同じプロセスの中で出す(子の pnpm ops room deploy にしない: 確認と許可は呼び手の守りで済んでいる)
  if (roomDeployReady()) deployRoomWorker();
}

/**
 * デプロイの前の env の揃え(アプリを本番に出す時だけ呼ぶ): .env.production の空でない鍵のうち Vercel の本番に無い名を足す。
 * APP_BASE_URL が手元の URL・見本の値なら送らない(notSentToVercel)。足すのに失敗したら(名前が読めない時も)デプロイせず止める
 */
export function syncEnv(): void {
  const r = syncProductionEnv({ root: repoRoot, run: (argv: string[], opts: object = {}) => spawnSync("vercel", argv, { cwd: repoRoot, shell: false, encoding: "utf8", ...opts }), notSent: notSentToVercel });
  if (!r.ok) {
    console.error("\n✗ Vercel の本番の env を揃えられなかったため、デプロイを中止します(scripts/operations/vercel/README.md)");
    process.exit(1);
  }
}

/** アプリ(Vercel)。引数はそのまま vercel CLI へ渡す。無指定なら --prod */
export function deployApp(vercelArgs: string[]): void {
  const versionCheck = spawnSync("vercel", ["--version"], { shell: false });
  if (versionCheck.error || versionCheck.status !== 0) {
    console.error(`
✗ vercel CLI が見つかりません。インストールしてください:
    npm i -g vercel
  初回はプロジェクトのリンクが必要です:
    vercel link
`);
    process.exit(1);
  }

  const args = vercelArgs.length > 0 ? vercelArgs : ["--prod"];
  const tree = exportCommitTree(repoRoot);
  let status: number | null = 1;
  try {
    console.log(`\n→ HEAD ${tree.commit} の中身(${tree.dir})から vercel ${args.join(" ")} を実行します...\n`);
    status = spawnSync("vercel", args, { cwd: tree.dir, stdio: "inherit", shell: false }).status;
  } finally {
    rmSync(tree.dir, { recursive: true, force: true });
  }
  if (status !== 0) {
    console.error("\n✗ アプリのデプロイに失敗しました");
    process.exit(status ?? 1);
  }
}

/**
 * HEAD の commit の中身を一時の場所に書き出す(git archive)。リンク(.vercel/project.json・.vercel/repo.json のある方。
 * 一覧と読み手は lib.vercel.mjs の VERCEL_LINK_FILES / vercelLinkFiles)だけを写す。repo.json は書き出した木の根に置くので、
 * vercel CLI はそこを根と見て directory "." のプロジェクトを選ぶ(git の無い木でも引ける)。
 * 作業場所の .env*・未追跡・無視されたファイル・まだ commit していない変更は入らない。呼んだ側が dir を消す
 * @returns {{ dir: string, commit: string }}
 */
export function exportCommitTree(root: string, deps: { tmpRoot?: string } = {}): { dir: string; commit: string } {
  const git = (args: string[]) => {
    const r = spawnSync("git", args, { cwd: root, encoding: "utf8", shell: false });
    if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${(r.stderr || r.stdout).trim()}`);
    return r.stdout.trim();
  };
  const commit = git(["rev-parse", "--short", "HEAD"]);
  const dir = mkdtempSync(path.join(deps.tmpRoot ?? tmpdir(), "deploy-tree-"));
  try {
    const archive = path.join(dir, ".archive.tar");
    git(["archive", "--format=tar", "-o", archive, "HEAD"]);
    const tar = spawnSync("tar", ["-xf", archive, "-C", dir], { encoding: "utf8", shell: false });
    if (tar.status !== 0) throw new Error(`tar: ${tar.stderr.trim()}`);
    rmSync(archive, { force: true });
    for (const link of vercelLinkFiles(root)) {
      mkdirSync(path.join(dir, ".vercel"), { recursive: true });
      copyFileSync(path.join(root, link), path.join(dir, link));
    }
    return { dir, commit };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

/** vercel の引数が本番に出すか(引数なし = --prod の既定・--prod・--target=production)。それ以外はプレビュー */
export function isProductionVercel(vercelArgs: readonly string[]): boolean {
  if (vercelArgs.length === 0) return true;
  if (vercelArgs.includes("--prod")) return true;
  const i = vercelArgs.indexOf("--target");
  const target = vercelArgs.find((a) => a.startsWith("--target="))?.slice("--target=".length) ?? (i >= 0 ? vercelArgs[i + 1] : undefined);
  return target === "production";
}

/** ルームサーバーを実際にデプロイするか(realtimeRoom の設定 enabled=false なら skip。デプロイ = 本番の Worker) */
export const roomWillDeploy = (): boolean => realtimeRoomConfig.enabled;

/** pnpm live -- <引数> の先頭の "--" を落とす(pnpm が素通しする場合がある) */
export function argsOf(argv: string[]): string[] {
  return argv[0] === "--" ? argv.slice(1) : argv;
}

type SafePointPosition = { ok: boolean; line: string; message: string };

/**
 * 本番に出す時だけ、今セーフポイントの上かを 1 行出す(fork = 台帳の最後の upstream:<sha> が直接の親の safe tag ちょうど、
 * Tier1 = HEAD が自分の safe tag ちょうど)。上なら ✓、外なら ℹ と近いセーフポイント。止めない(D317: セーフポイントは印で縛りではない)。プレビューは見ない
 */
export function reportSafePoint(
  production: boolean,
  deps: { position?: () => SafePointPosition; log?: (s: string) => void } = {},
): void {
  if (!production) return;
  const position = deps.position ?? (() => deployPosition(repoRoot) as SafePointPosition);
  const log = deps.log ?? ((s: string) => console.log(s));
  const { ok, message } = position();
  log(`${ok ? "✓" : "ℹ"} ${message}`);
}
