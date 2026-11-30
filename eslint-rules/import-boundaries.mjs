// eslint-rules/import-boundaries.mjs
//
// 層の境目の import を、書き方(エイリアス・相対・"src/…"・サブパス・dynamic import・require)によらず実パスで検査する
// ローカル ESLint プラグイン。解決は resolve-import.mjs。強さ: 全 Tier error(所有で変えない。eslint.config.mjs)。
//
// ── route-factory-via-wiring(D5 K1) ──
// @/lib/routeFactory(src/lib/routeFactory/** のどのファイルも)を値 import できるのは src/wiring/**(fork が足した
// wiring を含む)と src/lib/routeFactory 自身だけ。型だけの import は誰でも可。
// 理由: 汎用版の Factory は主体の解き方・access の評価・登録表を差し込んで初めて使える。route は wiring の設定済み版
// (@/wiring/apiRoute)を使い、差し込み忘れ・別の束での組み立てを構造で防ぐ。createCrudService・lib/cron は対象外(D5 K2)。
//
// ── cron-route-via-wiring(D19、route-factory-via-wiring と同じ形) ──
// @/lib/cron の作り手 createCronTaskRoute / createCronRoute を値 import できるのは src/wiring/** と src/lib/cron 自身だけ。
// 型・他の名前(runBudgetedBatches・型 CronTaskDefinition など)とテスト(*.test.*、作り手の単体テスト)は誰でも可。名前を問わない形(namespace・動的 import・
// export *)は作り手を含みうるので止める。理由: cron の route は wiring の設定済み版(@/wiring/cronRoute)が門番の判定を結ぶ。
// 汎用版を直に使うと閉じた機能のタスクが route で飛ばない。
//
// ── lib-no-registry(D23 K3) ──
// src/lib/** から src/registry/** を import しない(値も型も)。lib の関数は登録表を引数・注入で受け、結ぶのは src/wiring/**。
// 一覧の行(file + target)に当たる import は通す。一覧の行のファイルにその import が無くなったら、行を消すよう error。
//
// ── district-no-domains(地区の議会 D22、注文 38。lib だけを見た前の規則を、ゲートの無い地区の全部に広げた 1 本) ──
// ゲートの無い地区(lib・枠・門番・登録表・結線・proxies = 地区の種類の表 src/lib/districtMap の hasGate: false)と src/proxy.ts・
// src/instrumentation.ts は src/domains/** を import しない(値も型も・動的 import も、例外の一覧なし)。要る物は地区が点(extensionPoints.ts)を
// 宣言してドメインが項目で差す。型は地区が持つか型引数で受ける。数えない物: 生成物(先頭の生成の印。plugs の一覧は門番の gate.plugs で閉じる)・
// テスト(*.test.*)・テストの補助(**/__tests__/** の下、注文 34 Q2 a / 38 Q1 a: 門番を通らず本物のドメインを確かめるのが役)
//
// ── points-entry(D33、注文 38) ──
// 差す側の項目(src の下の plugs/ の中、テストも)は、ゲートの無い持ち主の点の約束の型を、その持ち主の型だけの入口 @/<持ち主>/points
// (lib は入口 "./points")からだけ読む: 持ち主の中のほかの場所から、その入口が出す名前を読めば止める。枠(_layout)と proxies からは値を読まない。
// 型だけの入口のファイル <持ち主>/points.ts は型だけ(export type … / import type …)。持ち主と名前は宣言(type.from が <持ち主>/points)から読む
//
// ── page-guard-via-wiring(L1.18、D5 K1 と同じ形) ──
// @/lib/pageGuard(閉じた lib。入口は @/lib/pageGuard だけで、中のファイルは entry/only-entries が止める)を値 import できるのは
// src/wiring/** と src/lib/pageGuard 自身だけ。
// 型だけの import は誰でも可(点 pageGuardUser の項目 auth/plugs/pageGuardUser は型だけ)。guard.ts は root を生成物 @/wiring/pageGuard から、子を親の extend で作る。
//
// ── domains-index-no-server-reexport(D73 K5) ──
// src/domains/**/index.ts(services/server の外の barrel)は services/server を値で再 export しない(export … from / export * from)。
// 型だけの再 export は可。理由: UI が barrel 経由でサーバーのサービスを値 import すると、UI の場所の検査(page-authz M4)を
// 迂回できる(barrel のパスに services/server が出ない)。サーバーの値は services/server のパスから直接 import する。
//
// ── client-no-domain-json(D39) ──
// client のコードはドメインの宣言(domain.json と entities/<登録名>/entity.json)を import しない(値も型も。import() と export … from も)。
// 読むのは写し entities/display.ts。
// client のコード = "use client" のファイル、または src の components/・hooks/・_components/ の下のファイル。
// _components/ の下で "use client" の無い *Screen.tsx と loader.ts は server の差し替えなので対象外。テストも対象外。
// 判定は isClientCodeFile に 1 つ(区切り domain-display-client の置き換えの道具 domain-json-client-display(notice 20261101-121000-domain-display-client、区切りの commit にある) も同じものを使う)。
//
// ── feature-gate-entries(D7、L1.3) ──
// 門番 src/featureGate/ の外からは入口 3 つ(index.ts = @/featureGate・client.ts・node.ts)だけを読む(値も型も)。
// - lib(src/lib/**)は門番を読まない(入口も。値も型も)。lib の関数は規則や判定を引数で受ける(例 routeMap の gateRules)
// - node.ts(規則の一覧・gatedSchema・closedTables)は scripts/** とテストだけ。アプリ・proxy は index.ts / client.ts
// - テスト(*.test.*)はこの規則の対象外(中の部品を確かめるのが役。district-no-domains がテストを外すのと同じ)
// - 配線用の 2 名(L1.7: index.ts の clientGateState・client.ts の GateProvider)は root layout・AppProviders・admin の守りの layout 2 つだけ
//   (名前で読む import / re-export を見る。namespace import・dynamic import は名前が分からないので見ない)
// 門番の中どうし(生成一覧 → 規則、道具 → evaluate、規則 → @/featureGate の型)は自由。到達の検査は src/featureGate/checks/reachability.test.mjs

// ── src-no-scripts(D78) ──
// src/**(テストを含む)から scripts/** を import しない(値も型も、import()・require も)。道具とアプリが両方使う物は lib に置く
// (例 src/lib/cron/discover.ts・src/lib/task)。道具の側のテストは scripts の側に置く(scripts → src は可)。
//
// ── src-no-district-map(目録 D12) ──
// src/**(テストを含む)から地区の地図の集約ファイル src/registry/district-map.jsonl を import しない(どの形も)。
// あれは人・agent・/sluice と /flux の差分のための写し。道具・lint・生成は毎回読み手 src/lib/districtMap を呼ぶ(他の生成の入力にもしない)。
//
// ── scripts-no-static-wiring(D79) ──
// 道具(scripts/**・src/domains/**/scripts/**・.notices/<id>.<名前>.mjs の codemod)は src/wiring/** を静的に import しない
// (import / export … from、値も型も)。run の中の動的 import()・require は可(読み込みのたびに結線の束を立ち上げないため。
// 道具の一覧・検査は結線を読まずに動く)。
//
// ── tools-no-db-write(D75・D90) ──
// DB を直接書く部品(@/lib/drizzle の db、表の定義 **/entities/drizzle、drizzle-orm の生 SQL sql・接続のドライバ、postgres 等)を
// import しない(どの形も): src/domains/**/scripts/tasks/**・scripts/operations/**(scripts/operations/db/** を除く)・
// src/domains/**/seed.ts・scripts/workflow/dev-admin/**(DB に書く開発の道具)。書くのはドメインのサービスを通す。移行 src/domains/**/scripts/migrations/**(.local.ts を含む)は例外(直接の SQL・db を許す)。

// 限界: 直接の import だけを見る(値を変数に入れて別ファイルへ渡す形は追わない)。
//
// ── users-single-writer(計画書 06 user.singleWriter、評議会 D32) ──
// users の行を書くのは user の services/server だけ(状態の履歴・節目 userLifecycle を必ず通すため)。src/domains/core/user/** の外では、
// user の entities(src/domains/core/user/entities/** に解ける import)の UserTable を drizzle の insert / update / delete に渡さない
// (`db.insert(UserTable)`・`tx.update(UserTable)`・別名・namespace の `ns.UserTable` も)。読み・join・FK の参照は自由。
// 外のドメインは userService の名前のある入口(changeStatus・withdrawUser・pauseUser・invalidateSessionBoundary 等)を呼ぶ。
// 数えない物: テストとテストの補助(*.test.*・__tests__/、DB の検査は下準備の利用者を直に入れる)・移行 src/domains/**/scripts/migrations/**(DB の段の作業)。
// 限界: 静的な import だけを見る。生 SQL(sql`update users …`)・表を変数に入れて渡す形・動的 import / require は追わない
//
// ── seed-reader(D52) ──
// ドメインのシード src/domains/**/seed.ts(データだけ)を読むのはシードのランナー scripts/runner/seed/** だけ(静的・動的とも)。
// アプリ・ほかの道具はシードを読まない(デモのデータが本番の経路に混ざらないため)。

// ── link-via-shelf(D14、L1.9) ──
// next/link を直接 import しない。リンクは棚の Link(src/components/Navigation/Link、閉じた機能の住所を自動で隠す)を使う。
// - 既定(上流 = Tier1): 棚の Link の外の next/link の値の import を全部報告する
// - option closableOnly(fork): 門番の規則の住所(src/featureGate/rules/*.ts の pathPatterns の文字列リテラル)に当たる
//   住所の字面('/' で始まる文字列・テンプレートの頭)を持つファイルの import だけを報告する
// 限界(closableOnly): 字面だけを見る。式で作る href・計算で作る規則の住所(payment の通貨 slug など)・別ファイルから渡る住所は見えない
//
// ── radix-unified(計画書 02 D108) ──
// Radix は統合版の "radix-ui" から読む(import { Dialog as DialogPrimitive } from "radix-ui")。個別の @radix-ui/* パッケージ
// (@radix-ui/react-dialog など)は値も型も読まない(依存から外した。radix-ui が入れる版と食い違わないように)。部品は src/components/Primitives
// 受け持ちの分け方: Primitives の外の @radix-ui/* の値の import は ui-libs-in-primitives が報告する(どの Tier も error)。
// ここが報告するのはそれ以外 = Primitives の中の @radix-ui/* と、どこであれ型だけの @radix-ui/* の import(同じ import を 2 度報告しない)
//
// ── ui-libs-in-primitives(D233) ──
// 外部の UI ライブラリ(radix-ui・@radix-ui/*・cmdk・react-day-picker と下の道・embla-carousel*)を値で読めるのは
// src/components/Primitives/** の中だけ。ほか(画面・部品・lib・テストも)は Primitives の入口 @/components/Primitives/<部品> を読む。
// 足りない物はその入口に足す(fork は自分の Primitives の部品を作る)。型だけの import はどこでも可。例外は無い(lib も同じ)。
// @radix-ui/* の Primitives の外の値の import はここが報告し、radix-unified は報告しない(上の受け持ちの分け方)
//
// ── axios-in-client-layer(当議会 D133) ──
// axios を値で読めるのは HTTP の層だけ: src/lib/**(汎用の通信の lib)と **/services/client/**(ドメインの ClientService)。
// 画面・部品・hook は ClientService の関数を hook から呼ぶ(normalizeHttpError を通す 1 か所)。型だけの import は誰でも可。
// 強さは Tier で切り替える: 上流(目録の先頭の節)= error、fork = warn(eslint.config.mjs)。
//
// ── mail-send-via-messaging(当議会 D133) ──
// @/lib/mail の send(値)を読めるのは src/lib/mail 自身と messaging の送り口 src/domains/core/messaging/plugs/messagingChannels/email/** と、
// 接続と見た目の確認の道具 scripts/operations/mail/test-send.ts(書く入口の守りつき、利用者への連絡でない)だけ。
// 利用者への連絡は messagingService.sendMessage / sendMessageToMany(記録と配信停止を通す)。
// テンプレートの部品(Mail*)・型・MAIL_THEME_COLORS・MailSendError・webhook の関数は誰でも可。名前を問わない形(namespace・
// 動的 import・export *)は send を含みうるので止める(動的 import を `const { 名前 } = await import(…)` で受ける形は名前で見る)。強さ: 全 Tier error(必須の規則の一覧)。
//
// lib の入口(外からは exports の入口だけ・宣言済みの lib は宣言した物だけを読む)は eslint-rules/entry.mjs の entry/only-entries(D85)
//
// ── lib-self-relative(D100、L1.21) ──
// 宣言済みの lib の中で、自分を @/lib/<自分>(や "src/lib/<自分>/…")で読まない。自分の中は相対パスで読む。

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { KINDS } from "../src/lib/districtMap/index.mjs";
import { collectPoints, readDistrictMapAt } from "../src/lib/districtMap/node.mjs";
import { libOfPath } from "../src/lib/libPackage/index.mjs";
import { readLibPackage } from "../src/lib/libPackage/node.mjs";
import { matchesPath } from "../src/lib/pathPattern/index.mjs";
import { isUnder, moduleVisitors, repoRelative, resolveImport } from "./resolve-import.mjs";

const ROUTE_FACTORY = "src/lib/routeFactory";
const PAGE_GUARD = "src/lib/pageGuard";
const CRON_LIB = "src/lib/cron";
const CRON_FACTORY_NAMES = ["createCronTaskRoute", "createCronRoute"];
const SERVER_SERVICE_DIR = /(^|\/)services\/server(\/|$)/;
const WIRING = "src/wiring";
const LIB = "src/lib";
const REGISTRY = "src/registry";
const FEATURES = "src/domains";
const FEATURE_GATE = "src/featureGate";
const FEATURE_GATE_ENTRIES = ["src/featureGate", "src/featureGate/index", "src/featureGate/client", "src/featureGate/node", "src/featureGate/points"];
/** 配線用の名前(L1.7)と、それを読んでよいファイル */
const FEATURE_GATE_WIRING_NAMES = ["clientGateState", "GateProvider"];
const FEATURE_GATE_WIRING_FILES = [
  "src/app/layout.tsx",
  "src/wiring/AppProviders.tsx",
  "src/app/admin/(protected)/layout.tsx",
];

/** 違反の判定(テストから直接呼ぶ)。違反なら messageId、無ければ null */
export function classifyRouteFactoryImport(importerRel, resolved, typeOnly) {
  if (typeOnly) return null;
  if (!isUnder(resolved, ROUTE_FACTORY)) return null;
  if (isUnder(importerRel, WIRING) || isUnder(importerRel, ROUTE_FACTORY)) return null;
  return "routeFactory";
}

export function classifyPageGuardImport(importerRel, resolved, typeOnly) {
  if (typeOnly) return null;
  if (!isUnder(resolved, PAGE_GUARD)) return null;
  if (isUnder(importerRel, WIRING) || isUnder(importerRel, PAGE_GUARD)) return null;
  return "pageGuard";
}

/**
 * cron の作り手の値 import か。違反なら作り手の名前(名前を問わない形は "*")、無ければ null
 * @param {{ name: string, typeOnly: boolean }[] | null} specifiers null = 名前を問わない形(namespace・動的 import・export *)
 */
export function classifyCronFactoryImport(importerRel, resolved, typeOnly, specifiers) {
  if (typeOnly || !isUnder(resolved, CRON_LIB)) return null;
  if (isUnder(importerRel, WIRING) || isUnder(importerRel, CRON_LIB) || TEST_FILE.test(importerRel)) return null;
  if (!Array.isArray(specifiers)) return "*";
  const hit = specifiers.find((s) => !s.typeOnly && CRON_FACTORY_NAMES.includes(s.name));
  return hit ? hit.name : null;
}

const MAIL_LIB = "src/lib/mail";
const MAIL_SEND_POINT = "src/domains/core/messaging/plugs/messagingChannels/email";
const MAIL_SEND_NAMES = ["send"];
/** 送り口の外で send を読める確認の道具(接続と見た目の確認。利用者への連絡は messagingService) */
const MAIL_TEST_TOOL = "scripts/operations/mail/test-send.ts";
const CLIENT_SERVICE_DIR = /(^|\/)services\/client(\/|$)/;

/** axios の値 import を HTTP の層の外で行うか(source = 書かれた指定子) */
export function classifyAxiosImport(importerRel, source, typeOnly) {
  if (typeOnly || !(source === "axios" || source.startsWith("axios/"))) return null;
  if (isUnder(importerRel, LIB) || CLIENT_SERVICE_DIR.test(importerRel)) return null;
  return "axiosOutsideClient";
}

/**
 * lib/mail の send を送り口の外で値 import するか。違反なら名前(名前を問わない形は "*")、無ければ null
 * @param {{ name: string, typeOnly: boolean }[] | null} specifiers null = 名前を問わない形
 */
export function classifyMailSendImport(importerRel, resolved, typeOnly, specifiers) {
  if (typeOnly || !isUnder(resolved, MAIL_LIB)) return null;
  if (isUnder(importerRel, MAIL_LIB) || isUnder(importerRel, MAIL_SEND_POINT) || importerRel === MAIL_TEST_TOOL) return null;
  if (!Array.isArray(specifiers)) return "*";
  const hit = specifiers.find((sp) => !sp.typeOnly && MAIL_SEND_NAMES.includes(sp.name));
  return hit ? hit.name : null;
}

/** features の barrel(services/server の外の index.ts)が services/server を値で再 export するか */
export function classifyDomainsIndexReexport(importerRel, resolved, typeOnly, isReexport) {
  if (!isReexport || typeOnly || !resolved) return null;
  if (!/^src\/domains\/.+\/index\.(ts|tsx)$/.test(importerRel) || SERVER_SERVICE_DIR.test(importerRel)) return null;
  return SERVER_SERVICE_DIR.test(resolved) ? "serverReexport" : null;
}

export function classifyLibRegistryImport(importerRel, resolved) {
  return isUnder(importerRel, LIB) && isUnder(resolved, REGISTRY) ? "libRegistry" : null;
}

const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;

/** 門番の外から門番を読む import の判定(値も型も)。違反なら messageId、無ければ null */
export function classifyFeatureGateImport(importerRel, resolved) {
  if (!isUnder(resolved, FEATURE_GATE) || isUnder(importerRel, FEATURE_GATE) || TEST_FILE.test(importerRel)) return null;
  if (isUnder(importerRel, LIB)) return "gateFromLib";
  const bare = resolved.replace(/\.(ts|tsx|mts|mjs|js)$/, "");
  if (!FEATURE_GATE_ENTRIES.includes(bare)) return "gateInternal";
  if (bare === "src/featureGate/node" && !isUnder(importerRel, "scripts")) return "gateNode";
  return null;
}
/** 配線用の名前を配線の 4 ファイルの外で読むか。読むならその名前、無ければ null(テストは対象外) */
export function featureGateWiringNameOutside(importerRel, resolved, specifiers) {
  if (!resolved || !Array.isArray(specifiers) || TEST_FILE.test(importerRel)) return null;
  if (!isUnder(resolved, FEATURE_GATE) || isUnder(importerRel, FEATURE_GATE)) return null;
  if (FEATURE_GATE_WIRING_FILES.includes(importerRel)) return null;
  const hit = specifiers.find((s) => !s.typeOnly && FEATURE_GATE_WIRING_NAMES.includes(s.name));
  return hit ? hit.name : null;
}
const SHELF_LINK = "src/components/Navigation/Link/index.tsx";
/** 守りの lib(next/navigation の useRouter を読んでよい唯一の置き場) */
const UNSAVED_GUARD_LIB = "src/lib/unsavedGuard";
const GATE_RULES_DIR = "src/featureGate/rules";

const closablePatternCache = new Map();

/** 門番の規則の住所のパターン(pathPatterns の中の文字列リテラル、/api の下は除く)。字面で読む */
export function readClosablePatterns(repoRoot) {
  if (closablePatternCache.has(repoRoot)) return closablePatternCache.get(repoRoot);
  const patterns = [];
  let files = [];
  try {
    files = readdirSync(join(repoRoot, GATE_RULES_DIR)).filter((f) => /\.(ts|tsx)$/.test(f));
  } catch {
    files = [];
  }
  for (const file of files) {
    const text = readFileSync(join(repoRoot, GATE_RULES_DIR, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const block = /pathPatterns\s*:\s*\[([\s\S]*?)\]/.exec(text);
    if (!block) continue;
    for (const m of block[1].matchAll(/"([^"]*)"|'([^']*)'/g)) {
      const pattern = m[1] ?? m[2];
      if (pattern.startsWith("/") || pattern.startsWith("=/")) {
        if (!matchesPath(pattern.replace(/^=/, ""), "/api")) patterns.push(pattern);
      }
    }
  }
  closablePatternCache.set(repoRoot, patterns);
  return patterns;
}

/** 住所の字面が閉じられる住所に当たるか。当たればそのパターン、無ければ null */
export function closablePatternOf(text, patterns) {
  if (!text.startsWith("/") || text.startsWith("//")) return null;
  const end = text.search(/[?#]/);
  const pathname = end === -1 ? text : text.slice(0, end);
  if (pathname === "") return null;
  return patterns.find((pattern) => matchesPath(pathname, pattern)) ?? null;
}

const COMMENTS_AT_TOP = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/;

/** ファイルの先頭(コメントの後)に "use client" があるか */
export function hasUseClientDirective(text) {
  return /^["']use client["']/.test(text.replace(COMMENTS_AT_TOP, ""));
}

/** client のコードか(lint 規則と置き換えスクリプトの共通の判定) */
export function isClientCodeFile(importerRel, text) {
  if (!importerRel.startsWith("src/") || TEST_FILE.test(importerRel)) return false;
  if (hasUseClientDirective(text)) return true;
  const dirs = importerRel.split("/").slice(0, -1);
  if (dirs.includes("components") || dirs.includes("hooks")) return true;
  if (!dirs.includes("_components")) return false;
  return !/(^|\/)(?:[^/]*Screen\.tsx|loader\.ts)$/.test(importerRel);
}

/** ドメインの宣言のファイル(domain.json と登録の entities/<登録名>/entity.json、D335)か */
export const isDomainJsonPath = (resolved) => Boolean(resolved) && /(^|\/)(domain\.json|entities\/[^/]+\/entity\.json)$/.test(resolved);

const repoRootOf = (context) => context.cwd ?? context.getCwd?.() ?? process.cwd();

const routeFactoryViaWiring = {
  meta: {
    type: "problem",
    docs: { description: "lib/routeFactory を値 import できるのは src/wiring/** だけ(route は @/wiring/apiRoute から)" },
    messages: {
      routeFactory:
        '"{{source}}" は汎用版の Factory(src/lib/routeFactory)です。値 import できるのは src/wiring/** だけ。route とその補助ファイルは @/wiring/apiRoute の設定済み版を使う(型だけの import は可。詳細: src/lib/routeFactory/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source, typeOnly }) => {
      const resolved = resolveImport(source, context.filename, repoRoot);
      if (classifyRouteFactoryImport(importerRel, resolved, typeOnly)) {
        context.report({ node, messageId: "routeFactory", data: { source } });
      }
    });
  },
};

const pageGuardViaWiring = {
  meta: {
    type: "problem",
    docs: { description: "lib/pageGuard を値 import できるのは src/wiring/** だけ(guard.ts は @/wiring/pageGuard と親の extend)" },
    messages: {
      pageGuard:
        '"{{source}}" は汎用版のページの守り(src/lib/pageGuard)です。値 import できるのは src/wiring/** だけ。root の guard.ts は @/wiring/pageGuard の defineRootGuard、子の guard.ts は親の extend で作る(型だけの import は可。詳細: src/lib/pageGuard/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source, typeOnly }) => {
      const resolved = resolveImport(source, context.filename, repoRoot);
      if (classifyPageGuardImport(importerRel, resolved, typeOnly)) {
        context.report({ node, messageId: "pageGuard", data: { source } });
      }
    });
  },
};

const cronRouteViaWiring = {
  meta: {
    type: "problem",
    docs: { description: "lib/cron の作り手(createCronTaskRoute / createCronRoute)を値 import できるのは src/wiring/** だけ(cron の route は @/wiring/cronRoute から)" },
    messages: {
      cronFactory:
        '"{{source}}" の {{name}} は cron の汎用版の作り手です。値 import できるのは src/wiring/** だけ。cron の route.ts は @/wiring/cronRoute の createCronTaskRoute を使う(門番がタスクの住所 /api/cron/<name> で閉じた機能のタスクを飛ばす。型と他の名前は可。詳細: src/lib/cron/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source, typeOnly, specifiers }) => {
      const resolved = resolveImport(source, context.filename, repoRoot);
      const name = classifyCronFactoryImport(importerRel, resolved, typeOnly, specifiers);
      if (name) context.report({ node, messageId: "cronFactory", data: { source, name: name === "*" ? "名前を問わない import" : name } });
    });
  },
};

const domainsIndexNoServerReexport = {
  meta: {
    type: "problem",
    docs: { description: "features の index.ts(services/server の外)は services/server を値で再 export しない" },
    messages: {
      serverReexport:
        '"{{source}}" はサーバーのサービスです。features の barrel(index.ts)から値で再 export しない(UI が barrel 経由でサーバーの値を import できてしまう)。サーバーの値は services/server のパスから直接 import する(型だけの再 export は可)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    const onExport = (node) => {
      if (!node.source || typeof node.source.value !== "string") return;
      const declarationTypeOnly = node.exportKind === "type";
      const specs = node.specifiers ?? [];
      const typeOnly = declarationTypeOnly || (specs.length > 0 && specs.every((sp) => sp.exportKind === "type"));
      const resolved = resolveImport(node.source.value, context.filename, repoRoot);
      if (classifyDomainsIndexReexport(importerRel, resolved, typeOnly, true)) {
        context.report({ node: node.source, messageId: "serverReexport", data: { source: node.source.value } });
      }
    };
    return { ExportNamedDeclaration: onExport, ExportAllDeclaration: onExport };
  },
};

const libNoRegistry = {
  meta: {
    type: "problem",
    docs: { description: "src/lib/** から src/registry/** を import しない(値も型も。結ぶのは src/wiring/**)" },
    messages: {
      libRegistry:
        '"{{source}}" は登録表(src/registry)です。lib は登録表を import しない(値も型も)。引数・注入で受け、結ぶのは src/wiring/**(詳細: src/wiring/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source }) => {
      const resolved = resolveImport(source, context.filename, repoRoot);
      if (classifyLibRegistryImport(importerRel, resolved)) context.report({ node, messageId: "libRegistry", data: { source } });
    });
  },
};

/** src のファイルが scripts を指す import か(D78) */
export const isSrcScriptsImport = (importerRel, resolved) => isUnder(importerRel, "src") && isUnder(resolved, "scripts");

/** 道具のファイルか(D79: scripts・ドメインの scripts・.notices の codemod) */
export const isToolFile = (rel) => isUnder(rel, "scripts") || /^src\/domains\/.+\/scripts\//.test(rel) || /^\.notices\/[^/]+\.mjs$/.test(rel);

/** 道具から wiring への静的 import か(D79。import()・require は通す) */
export const isToolStaticWiringImport = (importerRel, resolved, dynamic) => !dynamic && isToolFile(importerRel) && isUnder(resolved, WIRING);

/** DB を直接書く部品を禁じる場所か(D75・D90。移行は例外) */
export function isDbWriteGuardedFile(rel) {
  if (/^src\/domains\/.+\/scripts\/migrations\//.test(rel)) return false;
  if (/^src\/domains\/.+\/scripts\/tasks\//.test(rel)) return true;
  if (/^src\/domains\/.+\/seed\.ts$/.test(rel)) return true;
  // DB に書く開発の道具(利用者を userService で作る。L1.30)
  if (isUnder(rel, "scripts/workflow/dev-admin")) return true;
  return isUnder(rel, "scripts/operations") && !isUnder(rel, "scripts/operations/db");
}

const DB_DRIVER = /^(postgres|pg|@neondatabase\/serverless|drizzle-orm\/(postgres-js|node-postgres|neon-http|neon-serverless|pg-proxy|pglite|vercel-postgres))(\/|$)/;

/** DB を直接書く部品の import か: { what } か null。specifiers = null は名前を問わない形 */
export function classifyDbWriteImport(source, resolved, specifiers) {
  if (resolved && isUnder(resolved, "src/lib/drizzle")) return { what: "@/lib/drizzle(db)" };
  if (resolved && /(^|\/)entities\/drizzle(\.[a-z]+)?$/.test(resolved)) return { what: "表の定義(entities/drizzle)" };
  if (DB_DRIVER.test(source)) return { what: `接続のドライバ(${source})` };
  if (source === "drizzle-orm" && (specifiers === null || specifiers.some((sp) => sp.name === "sql" && !sp.typeOnly))) return { what: "生 SQL(drizzle-orm の sql)" };
  return null;
}

/** ドメインのシード(src/domains/<ドメイン>/seed.ts)を、シードのランナーの外から読む import か */
export const isSeedReaderViolation = (importerRel, resolved) =>
  Boolean(resolved) && /^src\/domains\/(?:.+\/)?seed(?:\.ts)?$/.test(resolved) && !isUnder(importerRel, "scripts/runner/seed");

const seedReader = {
  meta: {
    type: "problem",
    docs: { description: "ドメインのシード(seed.ts)を読むのはシードのランナーだけ(D52)" },
    messages: {
      seedReader: '"{{source}}" はドメインのシード(データだけ)です。読むのはシードのランナー scripts/runner/seed だけです(pnpm ops db seed、src/lib/seed/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source }) => {
      if (isSeedReaderViolation(importerRel, resolveImport(source, context.filename, repoRoot))) context.report({ node, messageId: "seedReader", data: { source } });
    });
  },
};

/** 地区の地図の集約ファイルを指す import か(目録 D12。解決できない書き方も字面で見る) */
export const DISTRICT_MAP_JSONL = /(^|\/)district-map\.jsonl$/;
export const isSrcDistrictMapImport = (importerRel, source, resolved) => isUnder(importerRel, "src") && (DISTRICT_MAP_JSONL.test(source) || DISTRICT_MAP_JSONL.test(resolved ?? ""));

const srcNoDistrictMap = {
  meta: {
    type: "problem",
    docs: { description: "src/** から地区の地図の集約ファイル district-map.jsonl を import しない(テストも、目録 D12)" },
    messages: {
      srcDistrictMap: '"{{source}}" は地区の地図の写し(人と agent・差分用)です。src のコードは import しません。地区の一覧が要るときは読み手 src/lib/districtMap を呼びます(道具・検査・生成だけ。src/lib/districtMap/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source }) => {
      if (isSrcDistrictMapImport(importerRel, source, resolveImport(source, context.filename, repoRoot))) context.report({ node, messageId: "srcDistrictMap", data: { source } });
    });
  },
};

const srcNoScripts = {
  meta: {
    type: "problem",
    docs: { description: "src/** から scripts/** を import しない(テストも、D78)" },
    messages: {
      srcScripts: '"{{source}}" は道具の置き場(scripts)です。src は scripts を import しません(テストも)。アプリと道具が両方使う物は src/lib に置き、道具の側のテストは scripts の側に置きます(scripts/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source }) => {
      if (isSrcScriptsImport(importerRel, resolveImport(source, context.filename, repoRoot))) context.report({ node, messageId: "srcScripts", data: { source } });
    });
  },
};

const scriptsNoStaticWiring = {
  meta: {
    type: "problem",
    docs: { description: "道具(scripts・ドメインの scripts・codemod)から src/wiring を静的に import しない(D79。import() は可)" },
    messages: {
      toolWiring: '"{{source}}" は結線(src/wiring)です。道具は結線を静的に import しません。使うときは run の中で `await import("{{source}}")` にします(読み込みのたびに結線の束を立ち上げないため。scripts/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    if (!isToolFile(importerRel)) return {};
    return moduleVisitors(({ node, source, dynamic }) => {
      if (isToolStaticWiringImport(importerRel, resolveImport(source, context.filename, repoRoot), dynamic)) context.report({ node, messageId: "toolWiring", data: { source } });
    });
  },
};

const toolsNoDbWrite = {
  meta: {
    type: "problem",
    docs: { description: "タスク・操作・シードは DB を直接書く部品を import しない(D75・D90。移行は例外)" },
    messages: {
      dbWrite: '"{{source}}" は DB を直接書く部品({{what}})です。ドメインのタスク・操作(scripts/operations、db を除く)・seed.ts からは読みません。書くのはドメインのサービスを通します。直接の SQL が要るなら移行(src/domains/<domain>/scripts/migrations/)にします',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    if (!isDbWriteGuardedFile(importerRel)) return {};
    return moduleVisitors(({ node, source, specifiers }) => {
      const hit = classifyDbWriteImport(source, resolveImport(source, context.filename, repoRoot), specifiers);
      if (hit) context.report({ node, messageId: "dbWrite", data: { source, what: hit.what } });
    });
  },
};

const USER_DOMAIN = "src/domains/core/user";
const USER_ENTITIES = "src/domains/core/user/entities";
const USER_TABLE_NAME = "UserTable";
const DB_WRITE_METHODS = new Set(["insert", "update", "delete"]);
const MIGRATION_FILE = /^src\/domains\/.+\/scripts\/migrations\//;

/** users-single-writer を掛けるファイルか(user の中・テストと補助・移行は外す) */
export const isUsersWriteGuardedFile = (rel) =>
  !isUnder(rel, USER_DOMAIN) && !/\.test\.[cm]?[jt]sx?$/.test(rel) && !/(^|\/)__tests__\//.test(rel) && !MIGRATION_FILE.test(rel);

const usersSingleWriter = {
  meta: {
    type: "problem",
    docs: { description: "users を書くのは user の services/server だけ: user の外で UserTable を insert / update / delete に渡さない(user.singleWriter)" },
    messages: {
      write:
        "UserTable を {{method}} に渡しています。users の行を書くのは user の services/server だけです(状態の履歴・節目 userLifecycle を通すため)。userService の入口(changeStatus・withdrawUser・pauseUser・reactivateUser・invalidateSessionBoundary・update 等)を呼びます。読み・join・FK の参照は可",
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    if (!isUsersWriteGuardedFile(repoRelative(context.filename, repoRoot))) return {};
    const tableNames = new Set();
    const namespaces = new Set();
    const isUserTable = (arg) => {
      if (!arg) return false;
      if (arg.type === "Identifier") return tableNames.has(arg.name);
      return (
        arg.type === "MemberExpression" &&
        !arg.computed &&
        arg.object.type === "Identifier" &&
        namespaces.has(arg.object.name) &&
        arg.property.type === "Identifier" &&
        arg.property.name === USER_TABLE_NAME
      );
    };
    return {
      ImportDeclaration(node) {
        if (node.importKind === "type" || typeof node.source.value !== "string") return;
        const resolved = resolveImport(node.source.value, context.filename, repoRoot);
        if (!resolved || !isUnder(resolved, USER_ENTITIES)) return;
        for (const spec of node.specifiers) {
          if (spec.type === "ImportNamespaceSpecifier") namespaces.add(spec.local.name);
          else if (spec.type === "ImportSpecifier" && spec.importKind !== "type") {
            const imported = spec.imported.type === "Identifier" ? spec.imported.name : String(spec.imported.value);
            if (imported === USER_TABLE_NAME) tableNames.add(spec.local.name);
          }
        }
      },
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression" || callee.computed || callee.property.type !== "Identifier") return;
        if (!DB_WRITE_METHODS.has(callee.property.name)) return;
        if (isUserTable(node.arguments[0])) context.report({ node, messageId: "write", data: { method: callee.property.name } });
      },
    };
  },
};

const GENERATED_MARK = "// 生成物・編集不可: ";
/** src 直下のゲートの無いファイル(地区の外の仕組みの入口) */
const GATELESS_ROOT_FILES = ["src/proxy.ts", "src/instrumentation.ts"];
/** テストとテストの補助(数えない) */
export const isTestOrHelper = (rel) => /\.test\.[cm]?[jt]sx?$/.test(rel) || /(^|\/)__tests__\//.test(rel);

/** @type {Map<string, string[]>} リポ → ゲートの無い地区のフォルダ(1 回の lint で 1 回だけ読む) */
const gatelessDirsCache = new Map();
/**
 * ゲートの無い地区のフォルダ: 種類の表の hasGate: false の種類のうち、置き場が決まった物(src 直下の 1 地区)と lib(src/lib の下全部)、
 * 枠は地区の地図の読み手が見つけた _layout(宣言 frame: のある物)
 * @param {string} repoRoot
 */
export function gatelessDirsAt(repoRoot) {
  const cached = gatelessDirsCache.get(repoRoot);
  if (cached) return cached;
  const dirs = [LIB];
  for (const k of KINDS) if (!k.hasGate && k.dir) dirs.push(k.dir);
  for (const d of readDistrictMapAt(repoRoot).districts) if (d.kind === "frame") dirs.push(d.dir);
  gatelessDirsCache.set(repoRoot, dirs);
  return dirs;
}

/** ゲートの無い地区のファイルか(テスト・補助を除く) */
export const isGatelessFile = (importerRel, dirs) => !isTestOrHelper(importerRel) && (GATELESS_ROOT_FILES.includes(importerRel) || dirs.some((dir) => isUnder(importerRel, dir)));

const districtNoDomains = {
  meta: {
    type: "problem",
    docs: { description: "ゲートの無い地区(lib・枠・門番・登録表・結線・proxies)と proxy.ts・instrumentation.ts は src/domains を import しない(値も型も、D22)" },
    messages: {
      districtDomains:
        '"{{source}}": ゲートの無い地区はドメインを読みません(値も型も、D22)。要る物は地区が点を宣言してドメインが項目で差す(読めるのは生成された一覧だけ)。型は地区が持つか型引数で受ける(テストと __tests__/ の補助は対象外)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = context.cwd ?? process.cwd();
    const importerRel = repoRelative(context.filename, repoRoot);
    if (!isGatelessFile(importerRel, gatelessDirsAt(repoRoot))) return {};
    if ((context.sourceCode ?? context.getSourceCode()).text.startsWith(GENERATED_MARK)) return {};
    return moduleVisitors(({ node, source }) => {
      if (!isUnder(resolveImport(source, context.filename, repoRoot) ?? "", FEATURES)) return;
      context.report({ node, messageId: "districtDomains", data: { source } });
    });
  },
};

// ── points-entry ──
const POINTS_FILE = "points";
/** @type {Map<string, { dir: string, entry: string, names: Set<string>, kind: string }[]>} */
const pointsOwnersCache = new Map();
/** 型だけの入口の出す名前(export type { A } from …・export type A = …) */
export function pointsNamesOf(text) {
  const names = new Set();
  for (const m of text.matchAll(/export\s+type\s*\{([^}]*)\}/g)) for (const part of m[1].split(",")) if (part.trim()) names.add(part.trim().split(/\s+as\s+/).pop().trim());
  for (const m of text.matchAll(/export\s+(?:type|interface)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  return names;
}
/**
 * 型だけの入口を持つ持ち主: 宣言の type.from が @/<持ち主>/points の点の持ち主(ドメインでない)
 * @param {string} repoRoot
 */
export function pointsOwnersAt(repoRoot) {
  const cached = pointsOwnersCache.get(repoRoot);
  if (cached) return cached;
  const owners = new Map();
  for (const p of collectPoints(repoRoot).points) {
    if (isUnder(p.owner, FEATURES) || !p.spec.type) continue;
    const entry = `@/${p.owner.slice("src/".length)}/${POINTS_FILE}`;
    if (p.spec.type.from !== entry || owners.has(p.owner)) continue;
    const file = ["ts", "tsx"].map((ext) => join(repoRoot, `${p.owner}/${POINTS_FILE}.${ext}`)).find((f) => existsSync(f));
    if (!file) continue;
    owners.set(p.owner, { dir: p.owner, entry, names: pointsNamesOf(readFileSync(file, "utf8")), kind: isUnder(p.owner, LIB) || isUnder(p.owner, FEATURE_GATE) ? "lib" : "frame" });
  }
  const list = [...owners.values()].sort((a, b) => b.dir.length - a.dir.length);
  pointsOwnersCache.set(repoRoot, list);
  return list;
}

/** 型だけの入口のファイルの文が型だけか(違う文の範囲を返す) */
const isTypeOnlyStatement = (st) =>
  (st.type === "ImportDeclaration" && st.importKind === "type") ||
  (st.type === "ExportNamedDeclaration" && (st.exportKind === "type" || (st.declaration && /^TS(TypeAlias|Interface)Declaration$/.test(st.declaration.type)))) ||
  (st.type === "ExportAllDeclaration" && st.exportKind === "type");

const pointsEntry = {
  meta: {
    type: "problem",
    docs: { description: "差す側の項目は点の約束の型を持ち主の型だけの入口 points からだけ読む。points.ts は型だけ(D33)" },
    messages: {
      viaPoints: '"{{source}}" の {{names}}: 点の約束の型は持ち主の型だけの入口 "{{entry}}" から import type で読む(D33。区切り district-stage3 の道具 points-entries(notice 20261123-040814-district-stage3、区切りの commit にある) が書き換える)',
      frameValue: '"{{source}}": 項目は枠・proxies から値を読まない(型は "{{entry}}" から import type で、D33)',
      pointsTypeOnly: "型だけの入口 points.ts は export type / import type だけを書く(値・ほかの文は置かない、D33)",
    },
    schema: [],
  },
  create(context) {
    const repoRoot = context.cwd ?? process.cwd();
    const importerRel = repoRelative(context.filename, repoRoot);
    const owners = pointsOwnersAt(repoRoot);
    // 型だけの入口のファイル
    if (owners.some((o) => importerRel === `${o.dir}/${POINTS_FILE}.ts` || importerRel === `${o.dir}/${POINTS_FILE}.tsx`)) {
      return {
        Program(program) {
          for (const st of program.body) if (!isTypeOnlyStatement(st)) context.report({ node: st, messageId: "pointsTypeOnly" });
        },
      };
    }
    if (!/(^|\/)plugs\//.test(importerRel) || !isUnder(importerRel, "src")) return {};
    return moduleVisitors(({ node, source, specifiers, typeOnly }) => {
      const resolved = resolveImport(source, context.filename, repoRoot);
      if (!resolved) return;
      const owner = owners.find((o) => isUnder(resolved, o.dir));
      if (!owner || resolved === `${owner.dir}/${POINTS_FILE}`) return;
      if (owner.kind === "frame" && !typeOnly) {
        context.report({ node, messageId: "frameValue", data: { source, entry: owner.entry } });
        return;
      }
      const hit = (specifiers ?? []).filter((s) => owner.names.has(s.name)).map((s) => s.name);
      if (hit.length > 0) context.report({ node, messageId: "viaPoints", data: { source, names: hit.join("・"), entry: owner.entry } });
    });
  },
};

/** src/hooks・src/utils のファイルが features を指す import か(D87) */
export const isHooksUtilsDomainsImport = (importerRel, resolved) =>
  (isUnder(importerRel, "src/hooks") || isUnder(importerRel, "src/utils")) && isUnder(resolved, FEATURES);

const hooksUtilsNoDomains = {
  meta: {
    type: "problem",
    docs: { description: "src/hooks・src/utils から src/domains を import しない(値も型も)" },
    messages: {
      hooksUtilsDomains:
        '"{{source}}": src/hooks・src/utils はドメインを読みません(値も型も)。ドメインの物はそのドメインの hooks / utils に置くか、値と型は引数・型引数で受けます(D87)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = context.cwd ?? process.cwd();
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source }) => {
      if (!isHooksUtilsDomainsImport(importerRel, resolveImport(source, context.filename, repoRoot))) return;
      context.report({ node, messageId: "hooksUtilsDomains", data: { source } });
    });
  },
};

const featureGateEntries = {
  meta: {
    type: "problem",
    docs: { description: "門番 src/featureGate の外からは入口(index.ts・client.ts・node.ts)だけを読む。lib は読まない、node.ts は scripts とテストだけ" },
    messages: {
      gateFromLib: '"{{source}}": lib は門番(src/featureGate)を読みません(値も型も)。規則や判定は引数で受けます(例 routeMap の gateRules)',
      gateInternal: '"{{source}}": 門番の中(rules・evaluate・tools・extensions など)は外から読みません。入口 @/featureGate・@/featureGate/client・@/featureGate/node を使います(src/featureGate/README.md)',
      gateNode: '"{{source}}": @/featureGate/node は道具の入口(scripts とテストだけ)。アプリ・proxy は @/featureGate(gate.enabled / gate.path)を使います',
      gateWiringOnly:
        '"{{name}}" は門番の client への受け渡しの配線用です(root の layout.tsx・src/wiring/AppProviders.tsx・admin の守りの layout 2 つだけ)。画面・部品は useGate()(@/featureGate/client)か gate(@/featureGate)を使います',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source, specifiers }) => {
      const resolved = resolveImport(source, context.filename, repoRoot);
      const messageId = classifyFeatureGateImport(importerRel, resolved);
      if (messageId) {
        context.report({ node, messageId, data: { source } });
        return;
      }
      const name = featureGateWiringNameOutside(importerRel, resolved, specifiers);
      if (name) context.report({ node, messageId: "gateWiringOnly", data: { name } });
    });
  },
};

const linkViaShelf = {
  meta: {
    type: "problem",
    docs: { description: "next/link を直接 import しない(棚の Link を使う)。fork は閉じられる住所の字面を持つファイルだけ" },
    messages: {
      rawNextLink:
        '"next/link" を直接 import しません。棚の Link(import { Link } from "@/components/Navigation/Link")を使うと閉じた機能の住所へのリンクが自動で消えます(閉じていても出すなら gate="always"。src/components/Navigation/Link/README.md)',
      rawNextLinkClosable:
        '"next/link" のリンクが閉じられる住所 "{{text}}"(門番の規則 {{pattern}})を指しています。棚の Link(import { Link } from "@/components/Navigation/Link")を使うと機能を閉じたとき自動で消えます(src/components/Navigation/Link/README.md)',
    },
    schema: [
      {
        type: "object",
        properties: { closableOnly: { type: "boolean" } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    if (importerRel === SHELF_LINK) return {};
    const closableOnly = context.options[0]?.closableOnly === true;
    const imports = [];
    const texts = [];
    const visitors = moduleVisitors(({ node, source, typeOnly }) => {
      if (source === "next/link" && !typeOnly) imports.push(node);
    });
    return {
      ...visitors,
      Literal(node) {
        if (closableOnly && typeof node.value === "string") texts.push(node.value);
      },
      TemplateLiteral(node) {
        if (closableOnly) texts.push(node.quasis[0]?.value.cooked ?? "");
      },
      "Program:exit"() {
        if (imports.length === 0) return;
        if (!closableOnly) {
          for (const node of imports) context.report({ node, messageId: "rawNextLink" });
          return;
        }
        const patterns = readClosablePatterns(repoRoot);
        for (const text of texts) {
          const pattern = closablePatternOf(text, patterns);
          if (!pattern) continue;
          for (const node of imports) context.report({ node, messageId: "rawNextLinkClosable", data: { text, pattern } });
          return;
        }
      },
    };
  },
};

// ── router-via-guard(D11、指令 18) ──
// next/navigation の useRouter を直接 import しない。移動は未保存の編集の守り付きの router(import { useRouter } from "@/lib/unsavedGuard"、
// 同じ名前・同じ形)を使う(棚の部品は useShelfRouter from "@/components/Navigation/NavigationPort")。例外は守りの lib の中だけ。
// 上流 = error・fork = warn(link-via-shelf の対)。置き換え: 区切り shared-shelf-admin-header-band の道具 guarded-router(notice 20261106-094557-shared-shelf-admin-header-band、区切りの commit にある)
const routerViaGuard = {
  meta: {
    type: "problem",
    docs: { description: "next/navigation の useRouter を直接 import しない(守り付きの router を使う)" },
    messages: {
      rawUseRouter:
        '"next/navigation" の useRouter を直接 import しません。編集中の離脱を確かめる守り付きの router(import { useRouter } from "@/lib/unsavedGuard"、同じ形)を使います(棚の部品は useShelfRouter from "@/components/Navigation/NavigationPort"。置き換え: 区切り shared-shelf-admin-header-band の道具 guarded-router(notice 20261106-094557-shared-shelf-admin-header-band、区切りの commit にある)。src/lib/unsavedGuard/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    if (isUnder(repoRelative(context.filename, repoRoot), UNSAVED_GUARD_LIB)) return {};
    return {
      ImportDeclaration(node) {
        if (node.source.value !== "next/navigation" || node.importKind === "type") return;
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier" || specifier.importKind === "type") continue;
          const imported = specifier.imported.type === "Identifier" ? specifier.imported.name : specifier.imported.value;
          if (imported === "useRouter") context.report({ node: specifier, messageId: "rawUseRouter" });
        }
      },
    };
  },
};

/** 個別の Radix のパッケージ(@radix-ui/<名前>。統合版の radix-ui は除く) */
export const isScopedRadixSource = (source) => typeof source === "string" && source.startsWith("@radix-ui/");

/** 外部の UI ライブラリ(値で読めるのは src/components/Primitives/** の中だけ) */
export const isUiLibSource = (source) =>
  typeof source === "string" &&
  (/^(radix-ui|cmdk|react-day-picker)(\/.*)?$/.test(source) || isScopedRadixSource(source) || /^embla-carousel(-[^/]+)?(\/.*)?$/.test(source));

const PRIMITIVES_DIR = "src/components/Primitives";
const isInsidePrimitives = (context) => isUnder(repoRelative(context.filename, repoRootOf(context)), PRIMITIVES_DIR);

const uiLibsInPrimitives = {
  meta: {
    type: "problem",
    docs: { description: "外部の UI ライブラリ(radix-ui・@radix-ui/*・cmdk・react-day-picker・embla-carousel*)を値で読むのは src/components/Primitives の中だけ" },
    messages: {
      uiLibOutsidePrimitives:
        '"{{source}}" は src/components/Primitives の外では値として読みません。部品は入口 @/components/Primitives/<部品> から読みます(足りない物はその入口に足す。fork は自分の Primitives の部品を作る)。型だけの import は可',
    },
    schema: [],
  },
  create(context) {
    if (isInsidePrimitives(context)) return {};
    return moduleVisitors(({ node, source, typeOnly }) => {
      if (!typeOnly && isUiLibSource(source)) context.report({ node, messageId: "uiLibOutsidePrimitives", data: { source } });
    });
  },
};

const radixUnified = {
  meta: {
    type: "problem",
    docs: { description: "Radix は統合版の radix-ui から読む(個別の @radix-ui/* パッケージを読まない)" },
    messages: {
      scopedRadix:
        '"{{source}}" は読みません。Radix は統合版の "radix-ui" から読みます(例: import { Dialog as DialogPrimitive } from "radix-ui"。Slot は名前空間 Slot.Root / Slot.Slottable)。部品は @/components/Primitives/<部品>',
    },
    schema: [],
  },
  create(context) {
    const inside = isInsidePrimitives(context);
    return moduleVisitors(({ node, source, typeOnly }) => {
      if (!isScopedRadixSource(source)) return;
      // Primitives の外の値の import は ui-libs-in-primitives の受け持ち(2 度報告しない)
      if (!inside && !typeOnly) return;
      context.report({ node, messageId: "scopedRadix", data: { source } });
    });
  },
};

/**
 * `const { a, b: c } = await import("x")` の形なら読む名前の一覧({ name, typeOnly: false }[])、名前が分からない形は null。
 * node = import() の指定子のリテラル
 */
export function destructuredNamesOfDynamicImport(sourceNode) {
  const call = sourceNode?.parent;
  if (call?.type !== "ImportExpression") return null;
  const awaited = call.parent?.type === "AwaitExpression" ? call.parent : null;
  const decl = awaited?.parent;
  if (decl?.type !== "VariableDeclarator" || decl.id.type !== "ObjectPattern") return null;
  const names = [];
  for (const prop of decl.id.properties) {
    if (prop.type !== "Property" || prop.computed || prop.key.type !== "Identifier") return null;
    names.push({ name: prop.key.name, typeOnly: false });
  }
  return names;
}

const axiosInClientLayer = {
  meta: {
    type: "problem",
    docs: { description: "axios を値で読めるのは src/lib/** と **/services/client/** だけ(画面・部品・hook は ClientService を hook から呼ぶ)" },
    messages: {
      axiosOutsideClient:
        '"{{source}}" を読めるのは HTTP の層(src/lib/**・**/services/client/**)だけです。通信はドメインの services/client に関数を置き(normalizeHttpError を通す)、画面・部品は hook から呼びます(詳細: src/lib/errors/README.md、CLAUDE.md ARCHITECTURE)',
    },
    schema: [],
  },
  create(context) {
    const importerRel = repoRelative(context.filename, repoRootOf(context));
    return moduleVisitors(({ node, source, typeOnly }) => {
      const id = classifyAxiosImport(importerRel, source, typeOnly);
      if (id) context.report({ node, messageId: id, data: { source } });
    });
  },
};

const mailSendViaMessaging = {
  meta: {
    type: "problem",
    docs: { description: "lib/mail の send を読めるのは messaging の送り口(channels/email)・確認の道具 pnpm ops mail test-send・lib/mail 自身だけ" },
    messages: {
      mailSend:
        '"{{source}}" の {{name}} は送信の本体です。利用者への連絡は messagingService.sendMessage / sendMessageToMany(@/domains/messaging/services/server、plugs/messages/<名前>.ts の定義)を使います。send を読めるのは messaging の送り口 src/domains/core/messaging/plugs/messagingChannels/email/** と確認の道具 scripts/operations/mail/test-send.ts だけ(テンプレートの部品・型・MAIL_THEME_COLORS は可。詳細: src/domains/core/messaging/README.md)',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    const importerRel = repoRelative(context.filename, repoRoot);
    return moduleVisitors(({ node, source, typeOnly, specifiers, dynamic }) => {
      const resolved = resolveImport(source, context.filename, repoRoot);
      const names = dynamic ? destructuredNamesOfDynamicImport(node) : specifiers;
      const name = classifyMailSendImport(importerRel, resolved, typeOnly, names);
      if (name) context.report({ node, messageId: "mailSend", data: { source, name: name === "*" ? "名前を問わない import" : name } });
    });
  },
};

const clientNoDomainJson = {
  meta: {
    type: "problem",
    docs: { description: "client のコードはドメインの宣言(domain.json・entity.json)を import しない(写し entities/display.ts を読む)" },
    messages: {
      clientDomainJson:
        '"{{source}}": client のコードはドメインの宣言(domain.json・entities/<登録名>/entity.json)を import しません。写し entities/display.ts の domainDisplay を読みます。写しに無いキーが要るときは理由を書いて eslint-disable(詳細: src/lib/domain/README.md。置き換え: 区切り domain-display-client の道具 domain-json-client-display(notice 20261101-121000-domain-display-client、区切りの commit にある))',
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    if (!isClientCodeFile(repoRelative(context.filename, repoRoot), context.sourceCode.text)) return {};
    return moduleVisitors(({ node, source }) => {
      if (isDomainJsonPath(resolveImport(source, context.filename, repoRoot))) {
        context.report({ node, messageId: "clientDomainJson", data: { source } });
      }
    });
  },
};

const LIB_RULE_SCHEMA = [
  {
    type: "object",
    properties: { root: { type: "string" } },
    additionalProperties: false,
  },
];


/** 宣言の読み手が見る repo の根と、import する側のファイルの lib・その宣言 */
function libContextOf(context) {
  const root = context.options[0]?.root ?? repoRootOf(context);
  const importerRel = repoRelative(context.filename, root);
  const ownLib = libOfPath(importerRel);
  return { root, ownLib, ownPkg: ownLib ? readLibPackage(root, ownLib) : null };
}

const libSelfRelative = {
  meta: {
    type: "problem",
    docs: { description: "宣言済みの lib の中では自分を @/lib/<自分> で読まず、相対パスで読む" },
    messages: {
      selfAlias: '"{{source}}": lib {{own}} の中では自分を相対パスで読みます(@/lib/{{own}} は外から読む入口の書き方。D100)',
    },
    schema: LIB_RULE_SCHEMA,
  },
  create(context) {
    const { root, ownLib, ownPkg } = libContextOf(context);
    if (!ownPkg) return {};
    return moduleVisitors(({ node, source }) => {
      if (source.startsWith(".")) return;
      if (libOfPath(resolveImport(source, context.filename, root)) !== ownLib) return;
      context.report({ node, messageId: "selfAlias", data: { source, own: ownLib } });
    });
  },
};

// ── shelf-purity(D50) ──
// 棚(src/components、テストを除く)は見た目と振る舞いの部品だけを持つ。値で読まないもの:
//   (a) src/domains・src/app・src/wiring・src/registry・src/stores・services/ の道(別名でも相対でも)
//   (b) react-hook-form・@/lib/domain・@/lib/crud(フォームとデータの lib)
//   (c) firebase(/*)・axios・@/lib/firebase・@/lib/firestore・@/lib/drizzle(SDK と SDK を包む lib)と、素の fetch の呼び出し
//   (d) 棚を値で読む lib(自分のファイルが直接、またはほかの lib を通して src/components を値で読む。src/lib の実際のファイルから毎回求める)
// 型だけの import は数えない。上流も fork も error(eslint.config.mjs)。
const SHELF = "src/components";
const SHELF_PATH_BANS = ["src/domains", "src/app", "src/wiring", "src/registry", "src/stores"];
const SHELF_LIB_BANS = ["src/lib/domain", "src/lib/crud", "src/lib/firebase", "src/lib/firestore", "src/lib/drizzle"];
const SHELF_PACKAGE_BAN = /^(react-hook-form|axios|firebase)(\/.*)?$/;
const SHELF_CODE_FILE = /\.(ts|tsx|mts|mjs|js|jsx)$/;
const SHELF_TEST_FILE = /\.test\.[^.]+$/;
const STATEMENT =
  /\b(import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\bimport\s+["']([^"']+)["']/g;

/** テキストの値の import / export from / import() の指定子(型だけの文は除く) */
export function valueSpecifiersOfText(text) {
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  const out = [];
  for (const m of bare.matchAll(STATEMENT)) {
    if (m[4]) {
      if (m[2]) continue;
      const clause = m[3].trim();
      const braces = /^\{([^}]*)\}$/.exec(clause);
      if (braces) {
        const items = braces[1].split(",").map((t) => t.trim()).filter(Boolean);
        if (items.length > 0 && items.every((t) => t.startsWith("type "))) continue;
      }
      out.push(m[4]);
    } else out.push(m[5] ?? m[6]);
  }
  return out;
}

const libOfShelfPath = (resolved) => /^src\/lib\/([^/.]+)/.exec(resolved ?? "")?.[1] ?? null;
const shelfLibsCache = new Map();

/**
 * 棚を値で読む lib の名前(src/lib/<名前> の自分のファイル(テストを除く)が src/components を値で読む lib と、
 * 値で読む lib を通してそこへ届く lib)。リポジトリごとに 1 度だけ求める
 * @param {string} repoRoot
 */
export function libsReachingShelf(repoRoot) {
  if (shelfLibsCache.has(repoRoot)) return shelfLibsCache.get(repoRoot);
  const direct = new Set();
  const edges = new Map();
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(join(repoRoot, dir), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && !entry.name.startsWith(".")) walk(rel);
        continue;
      }
      if (!SHELF_CODE_FILE.test(entry.name) || SHELF_TEST_FILE.test(entry.name)) continue;
      const own = libOfShelfPath(rel);
      if (!own) continue;
      const file = join(repoRoot, rel);
      for (const spec of valueSpecifiersOfText(readFileSync(file, "utf8"))) {
        const resolved = resolveImport(spec, file, repoRoot);
        if (isUnder(resolved, SHELF)) direct.add(own);
        const other = libOfShelfPath(resolved);
        if (other && other !== own) {
          if (!edges.has(own)) edges.set(own, new Set());
          edges.get(own).add(other);
        }
      }
    }
  };
  walk("src/lib");
  const reaching = new Set(direct);
  let grown = true;
  while (grown) {
    grown = false;
    for (const [lib, targets] of edges) {
      if (reaching.has(lib)) continue;
      if ([...targets].some((t) => reaching.has(t))) {
        reaching.add(lib);
        grown = true;
      }
    }
  }
  shelfLibsCache.set(repoRoot, reaching);
  return reaching;
}

/** 棚のファイルの値の import の違反の種類(無ければ null) */
export function classifyShelfImport(source, resolved, reachingLibs) {
  if (SHELF_PACKAGE_BAN.test(source)) return "package";
  if (!resolved) return null;
  if (isUnder(resolved, SHELF)) return null;
  if (SHELF_PATH_BANS.some((base) => isUnder(resolved, base)) || /(^|\/)services(\/|$)/.test(resolved)) return "place";
  if (SHELF_LIB_BANS.some((base) => isUnder(resolved, base))) return "lib";
  const lib = libOfShelfPath(resolved);
  if (lib && reachingLibs.has(lib)) return "cycle";
  return null;
}

const isFetchCallee = (callee) =>
  (callee.type === "Identifier" && callee.name === "fetch") ||
  (callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.type === "Identifier" &&
    callee.property.name === "fetch" &&
    callee.object.type === "Identifier" &&
    ["window", "globalThis", "self"].includes(callee.object.name));

const shelfPurity = {
  meta: {
    type: "problem",
    docs: { description: "棚(src/components)は features・app・wiring・registry・stores・services・フォームとデータの lib・SDK と SDK を包む lib・棚を読む lib を値で読まず、fetch を呼ばない(D50)" },
    messages: {
      place: '"{{source}}": 棚(src/components)は features・app・wiring・registry・stores・services を値で読みません。判断と値は外から props か口(provider / port)で受けます',
      lib: '"{{source}}": 棚は lib/domain・lib/crud(フォームとデータ)と SDK を包む lib(lib/firebase・lib/firestore・lib/drizzle)を値で読みません。読む部品は使う側(ドメイン。根に 1 度描く物は持ち主の lib の入口か <ドメイン>/plugs/rootMounts)に置きます',
      package: '"{{source}}": 棚は react-hook-form・axios・firebase を値で読みません(フォームは @/lib/formSuite、通信はドメインの client・フック)',
      cycle: '"{{source}}": この lib は棚を値で読む(直接か、ほかの lib を通して)ので、棚から値で読むと輪になります。部品を lib の側に置くか、使う側で組みます',
      fetch: "棚は fetch を呼びません。通信はドメインの client・フックが持ち、部品は結果を props で受けます",
    },
    schema: [],
  },
  create(context) {
    const repoRoot = repoRootOf(context);
    if (!isUnder(repoRelative(context.filename, repoRoot), SHELF)) return {};
    const visitors = moduleVisitors(({ node, source, typeOnly }) => {
      if (typeOnly) return;
      const kind = classifyShelfImport(source, resolveImport(source, context.filename, repoRoot), libsReachingShelf(repoRoot));
      if (kind) context.report({ node, messageId: kind, data: { source } });
    });
    const onRequire = visitors.CallExpression;
    return {
      ...visitors,
      CallExpression(node) {
        onRequire(node);
        if (isFetchCallee(node.callee)) context.report({ node, messageId: "fetch" });
      },
    };
  },
};

const plugin = {
  meta: { name: "eslint-plugin-local-import-boundaries", version: "1.0.0" },
  rules: {
    "route-factory-via-wiring": routeFactoryViaWiring,
    "page-guard-via-wiring": pageGuardViaWiring,
    "cron-route-via-wiring": cronRouteViaWiring,
    "domains-index-no-server-reexport": domainsIndexNoServerReexport,
    "lib-no-registry": libNoRegistry,
    "district-no-domains": districtNoDomains,
    "points-entry": pointsEntry,
    "hooks-utils-no-domains": hooksUtilsNoDomains,
    "client-no-domain-json": clientNoDomainJson,
    "feature-gate-entries": featureGateEntries,
    "link-via-shelf": linkViaShelf,
    "router-via-guard": routerViaGuard,
    "radix-unified": radixUnified,
    "ui-libs-in-primitives": uiLibsInPrimitives,
    "axios-in-client-layer": axiosInClientLayer,
    "mail-send-via-messaging": mailSendViaMessaging,
    "src-no-scripts": srcNoScripts,
    "src-no-district-map": srcNoDistrictMap,
    "seed-reader": seedReader,
    "scripts-no-static-wiring": scriptsNoStaticWiring,
    "tools-no-db-write": toolsNoDbWrite,
    "users-single-writer": usersSingleWriter,
    "lib-self-relative": libSelfRelative,
    "shelf-purity": shelfPurity,
  },
};

export default plugin;
