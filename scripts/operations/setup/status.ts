// scripts/operations/setup/status.ts(pnpm ops setup status [--json] [--offline])
//
// 区分ごとの箱の表(区分 / 採用サービス / 利用機能 / 開発環境 / 本番環境、最後にホスティングの行)と、表の下に自動生成の中身・未設定の内訳を出す。
// 読むだけ(何も書かない)・値は出さない。選択表に鍵の無い口は先頭に 1 行(fill の案内)。
// Vercel にリンクした checkout では Vercel の本番の環境変数の名前を読み(vercel env ls production 1 回、名前だけ)、手元の .env.production に無く Vercel にある名前を満たす(設定済み（Vercel）)。
// 読めない時(CLI なし・未ログイン・ネット無し)は表の前に 1 行出して手元だけで判定、--offline = 読まない。名前を読んでいない時に本番のファイルに足りない物があれば末尾に Vercel の確かめ方 1 行。
// 読む物: セットアップ定義(生成器と同じ探し方 planExtensions + セットアップ定義の読み手 readSetupService)・選択表 backend-selection.json・機能の開閉(@/featureGate/node)・
//         外部の提供元の開いた用途(need.connection の事実: auth の設定 connections・用途の項目(auth の点 connectionUses、字面で名前・ドメイン・label)・門番の domainOpen → auth の openConnectionUses)・
//         入っている送信チャンネル(need.messagingChannel の事実: messaging の送信チャンネルの一覧の enabled・provider・label)・
//         メールの差出人が見本のままか(@/lib/mail/node。env でなく設定なので、メール配信の区分の使っている定義を未設定にする)・
//         .env.development と .env.production(無いファイル = どの名前も入っていない)・区分の語彙(@/lib/setup/node.mjs)・Vercel のリンクのファイルと本番の名前(lib.vercel.mjs の vercelLinkFiles・readVercelProductionNames)。判定の規則は ./lib.status.ts、説明は ./README.md
// 終了コード: いつも 0(読むだけ。セットアップ定義が読めない時は警告の行を標準エラーに出す)

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import ts from "typescript";

import { authConfig } from "@/domains/auth/config";
import { openConnectionUses } from "@/domains/auth/services/server/connections/openUses";
import { gate, rules } from "@/featureGate/node";
import { isDefaultFromPlaceholder } from "@/lib/mail/node";
import { SETUP_CATEGORIES } from "@/lib/setup/node.mjs";
import { isFallbackBaseUrlPlaceholder, isPlaceholderBaseUrl } from "@/lib/url";

import { exportedInitializer, isSelectPoint, literalOf } from "../../../src/lib/districtMap/index.mjs";
import { itemsOf, planExtensions } from "../../structure/extensions/extensions.mjs";
import { SELECTION_FILE } from "../../structure/extensions/select.mjs";
import { SETUP_SERVICES_OWNER, SETUP_SERVICES_POINT, readSetupService } from "../../structure/extensions/setupServices.mjs";
import { parseEnvFile } from "../../workflow/backend-selection/lib.mjs";
import { readVercelProductionNames, vercelLinkFiles } from "../vercel/lib.vercel.mjs";
import { DEFAULT_ENV_FILES } from "./lib.env";
import { isLocalUrlValue } from "./lib.localUrl.mjs";
import { missingPorts, renderStatus, selectionLines, serviceStatuses, stageOf, tableRows, vercelLines, vercelReadLines, type EnvPresence, type HostingStatus, type StatusService } from "./lib.status";

const args = process.argv.slice(2);
if (args.some((a) => a !== "--json" && a !== "--offline")) {
  console.error("使い方: pnpm ops setup status [--json] [--offline]");
  process.exit(1);
}
const json = args.includes("--json");
const offline = args.includes("--offline");
const repoRoot = path.resolve(import.meta.dirname, "../../..");

// セットアップ定義(生成器と同じ探し方。fork のセットアップ定義も拾う)
const plan = planExtensions(repoRoot);
const items: { name: string; path: string; text: string }[] = itemsOf(plan, SETUP_SERVICES_OWNER, SETUP_SERVICES_POINT) ?? [];
const services: StatusService[] = [];
for (const item of items) {
  const read = readSetupService(item);
  if ("problem" in read) {
    console.error(`警告: ${read.problem}(このセットアップ定義は出さない。pnpm check extensions が同じ物を止める)`);
    continue;
  }
  const { service } = read;
  services.push({ name: item.name, title: service.title, label: service.label, category: service.category, need: service.need, after: service.after, env: service.env, envMarks: service.envMarks, humanOnly: service.humanOnly, guide: typeof service.guide === "string" ? service.guide : "" });
}

// 在る口(選ぶ点の select.port。選択表に鍵の無い口を見分ける)
const ports: string[] = [...new Set((plan.points as { spec: { select?: { port: string } } }[]).filter((p) => isSelectPoint(p.spec)).map((p) => (p.spec.select as { port: string }).port))];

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
const featureLabels: Record<string, string> = Object.fromEntries(rules.map((r) => [r.name, r.label]));

// 外部の提供元の開いた用途(need.connection): 用途の項目は実行せず字面で読む(中身はサーバーの物)。label が字面で読めなければ用途の名前
const CONNECTION_USES_OWNER = "src/domains/core/auth";
const CONNECTION_USES_POINT = "connectionUses";
type UseItem = { name: string; path: string; text: string; plug?: { domain: string | null; requires: readonly string[] } };
const useItems: UseItem[] = itemsOf(plan, CONNECTION_USES_OWNER, CONNECTION_USES_POINT) ?? [];
const useLabelOf = (item: UseItem): string => {
  const initializer = exportedInitializer(item.path, item.text, "use");
  if (!initializer || !ts.isObjectLiteralExpression(initializer)) return item.name;
  const property = initializer.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "label");
  const read = property ? literalOf(property.initializer) : null;
  return read && read.problem === undefined && typeof read.value === "string" && read.value !== "" ? read.value : item.name;
};
const useLabels = new Map(useItems.map((item) => [item.name, useLabelOf(item)]));
const openUses = openConnectionUses({
  connections: authConfig.connections,
  uses: useItems.map((item) => ({ name: item.name, domain: item.plug?.domain ?? null, requires: item.plug?.requires ?? [] })),
  domainOpen: gate.domainOpen,
});
const connections: Record<string, string[]> = Object.fromEntries(Object.entries(openUses).map(([provider, uses]) => [provider, uses.map((use) => useLabels.get(use) ?? use)]));

// 入っている送信チャンネル(need.messagingChannel): fork の項目も自分の設定から enabled を決めるので、字面でなく一覧を読み込む。読めなければ警告して、どれも入っていないとして数える
async function openMessagingChannels(): Promise<Record<string, { provider: string | null; label: string }>> {
  if (!services.some((service) => (service.need.messagingChannel ?? []).length > 0)) return {};
  try {
    const { channels } = await import("@/domains/messaging/services/server/lists");
    return Object.fromEntries(Object.values(channels).filter((channel) => channel.enabled !== false).map((channel) => [channel.key, { provider: channel.provider ?? null, label: channel.label }]));
  } catch (error) {
    console.error(`警告: 送信チャンネルの一覧を読めない(${error instanceof Error ? error.message : String(error)})。need.messagingChannel は合わないとして数える`);
    return {};
  }
}

// env ファイル: 名前に値が入っているか・手元の URL を指すか・見本のままかだけを持つ(値はこの外へ出さない)
// 見本のままなら使う側(@/lib/url の getAppBaseUrl)が投げる名前。見分けは lib/url の物を読む
const SAMPLE_CHECKED = "APP_BASE_URL";
// ホスティング: Vercel のリンクのファイル(.vercel/project.json か .vercel/repo.json)があれば連携済み。連携済みで --offline でなければ本番の名前を読む(値は読まない)
const linked = vercelLinkFiles(repoRoot).length > 0;
const remote = linked && !offline ? readVercelProductionNames({ root: repoRoot }) : null;
const hosting: HostingStatus = {
  service: "Vercel",
  linked,
  ...(!linked ? {} : offline ? { vercel: "offline" as const } : remote && "names" in remote ? { vercel: "read" as const } : { vercel: "unread" as const, why: remote && "unread" in remote ? remote.unread : undefined }),
};
const remoteNames = remote && "names" in remote ? remote.names : null;

const envFiles: EnvPresence[] = DEFAULT_ENV_FILES.map((file) => {
  const abs = path.join(repoRoot, file);
  const values = existsSync(abs) ? parseEnvFile(readFileSync(abs, "utf8")) : new Map<string, string>();
  const filled = new Set([...values].filter(([, value]) => value.trim() !== "").map(([name]) => name));
  const local = new Set([...values].filter(([, value]) => isLocalUrlValue(value)).map(([name]) => name));
  const sampleValue = isPlaceholderBaseUrl(values.get(SAMPLE_CHECKED) ?? "");
  const presence: EnvPresence = {
    file,
    isSet: (name: string) => filled.has(name),
    isLocalUrl: (name: string) => local.has(name),
    isSample: (name: string) => name === SAMPLE_CHECKED && sampleValue,
    fallbackIsSample: (name: string) => name === SAMPLE_CHECKED && isFallbackBaseUrlPlaceholder(),
  };
  return remoteNames && stageOf(file) === "production" ? { ...presence, remote: (name: string) => remoteNames.has(name) } : presence;
});

// env でなく設定で直す物(区分 → 1 行)。メールの差出人が見本のままだと、鍵があっても送信会社が断るので届かない
const pendingSettings: Record<string, string[]> = isDefaultFromPlaceholder()
  ? { mail: ["差出人が見本の値のまま → src/business/business.ts の mail.defaultFrom を、送信会社で認証したドメインのアドレスにする"] }
  : {};

async function main(): Promise<void> {
  const facts = { selection, features, featureLabels, connections, messagingChannels: await openMessagingChannels(), pendingSettings, ports };
  const statuses = serviceStatuses(services, facts, envFiles);
  if (json) {
    const table = tableRows(statuses, SETUP_CATEGORIES, DEFAULT_ENV_FILES);
    console.log(JSON.stringify({ missingPorts: missingPorts(facts), services: statuses, table, hosting }, null, 2));
  } else {
    const head = [...vercelReadLines(hosting), ...selectionLines(facts)];
    for (const line of head) console.log(line);
    if (head.length > 0) console.log("");
    for (const line of renderStatus(statuses, SETUP_CATEGORIES, hosting, DEFAULT_ENV_FILES)) console.log(line);
    for (const line of vercelLines(statuses, hosting)) console.log(`\n${line}`);
    const missing = DEFAULT_ENV_FILES.filter((file) => !existsSync(path.join(repoRoot, file)));
    if (missing.length > 0) console.log(`\n無いファイル: ${missing.join(", ")}(pnpm ops setup env で作る)`);
    console.log("\n手順: 未設定の内訳・注意の行の docs/setup/services/<定義>.md(after のセットアップ定義を先に)");
  }
}

void main();
