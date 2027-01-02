// scripts/operations/setup/lib.status.ts
//
// pnpm ops setup status の部品(純関数): セットアップ定義ごと・env ファイルごとの 済 / 足りない / 使わない / 選択表に無い の判定(本番は Vercel にある名前も満たし、手元にだけある名前を分ける)、after の順、
// 区分ごとの箱の表(区分 / 採用サービス / 利用機能 / 開発環境 / 本番環境 + ホスティングの行)と未設定の内訳。
// 値は受け取らない: env ファイルごとに「名前に値が入っているか」「手元の URL を指すか」の判定だけを渡す(値を出さないことを形で守る)。
// 規則と使い方: scripts/operations/setup/README.md

import { renderGrid } from "../../workflow/init/lib.grid";

/** セットアップ定義の読んだ形(scripts/structure/extensions/setupServices.mjs の readSetupService が返す物から要る所だけ) */
export type StatusService = {
  /** セットアップ定義の名前(ファイル名) */
  name: string;
  title: string;
  /** 表の採用サービスに出す短い名前 */
  label: string;
  /** 区分(lib setup の SETUP_CATEGORIES の id) */
  category: string;
  /**
   * connection = 用途が開いていれば出る外部の提供元の名前(lib setup の SetupNeed.connection)、
   * messagingChannel = 入っていれば出る送信チャンネル "<鍵>" か "<鍵>.<業者>"(SetupNeed.messagingChannel)
   */
  need: { backend: readonly string[]; feature: readonly string[]; always: boolean; connection?: readonly string[]; messagingChannel?: readonly string[] };
  after: readonly string[];
  /** セットアップ定義の env の名前 */
  env: readonly string[];
  /** env の項目の印(印のある名前だけ。lib setup の SetupEnvEntry の optionalIn・publicUrlIn・fallback) */
  envMarks?: Readonly<Record<string, EnvMark>>;
  humanOnly: readonly string[];
  guide: string;
};

/** env の 1 項目の印。段 = env ファイルの段(.env.development = development、.env.production = production) */
export type EnvMark = { optionalIn: readonly string[]; publicUrlIn: readonly string[]; fallback: string };

/** セットアップ定義が出るかを決める事実 */
export type StatusFacts = {
  /** backend-selection.json(口 → 実装の名前) */
  selection: Readonly<Record<string, string>>;
  /** 在る口(選ぶ点の select.port)。選択表に鍵の無い口を見分ける */
  ports?: readonly string[];
  /** 機能の規則の名前 → 開いているか */
  features: Readonly<Record<string, boolean>>;
  /** 機能の規則の名前 → 人の言葉の名前(規則の label。無い名前は規則の名前のまま出す) */
  featureLabels?: Readonly<Record<string, string>>;
  /** 外部の提供元の名前 → 開いた用途の人の言葉の名前(auth の openConnectionUses と用途の項目の label。開いた用途の無い提供元は無い) */
  connections?: Readonly<Record<string, readonly string[]>>;
  /** 入っている送信チャンネルの鍵 → 業者の名前(項目が持たなければ null)と人の言葉の名前 */
  messagingChannels?: Readonly<Record<string, { provider: string | null; label: string }>>;
  /**
   * 区分 → env でない設定で、まだ直していない物(人が読む 1 行「<何が> → <直す所>」)。その区分の使っている定義は、env が揃っていても未設定にする。
   * 区分で結ぶので、定義の型は変えず、fork が足した定義にも効く
   */
  pendingSettings?: Readonly<Record<string, readonly string[]>>;
};

/**
 * env ファイル 1 つ: 名前 → 値が入っているか・手元の URL を指すか(無いファイル = どれも入っていない)。
 * remote = その段のホスティング(Vercel)にその名前があるか(本番の段だけ、名前を読めた時だけ渡す。値は読まない)
 */
export type EnvPresence = {
  file: string;
  isSet: (name: string) => boolean;
  isLocalUrl?: (name: string) => boolean;
  remote?: (name: string) => boolean;
  /** 値が見本(example.com)のままか */
  isSample?: (name: string) => boolean;
  /** 値が無い時に落ちる先(印 optionalIn の fallback)が見本のままか */
  fallbackIsSample?: (name: string) => boolean;
};

/** セットアップ定義の要り方: always / backend・feature・connection・messagingChannel が合った / 合わなかった / need.backend の口が選択表に無い / need が空(任意、guild D3) */
export type NeedKind = "always" | "matched" | "unmatched" | "unselected" | "optional";

/** idle = 未使用: 用途は開いているが、どの env ファイルにも Vercel にも鍵が 1 つも無い外部ログイン(D54)。unused = 出る条件に当たらない(表では 対象外) */
export type ServiceState = "done" | "missing" | "unused" | "unselected" | "idle";

/**
 * missing = 足りない名前(手元の URL・見本の値の名前も含む)、localUrl = そのうち手元の URL を指す名前、sample = そのうち値か落ち先が見本のままの名前、fallback = 無くてよい段で無かった名前の注意、
 * vercel = 手元に無い(か手元の URL を指す)が Vercel にあるので満たした名前、
 * settings = env でなく設定で直す物の 1 行(事実 pendingSettings。在れば env が揃っていても missing。missing の名前には入れない)、
 * localOnly = Vercel の名前を読めた段で、手元に値があり Vercel に無い名前(VERCEL_ で始まる名前は数えない。次の本番デプロイの揃えが Vercel に足す)
 */
export type FileResult = { state: ServiceState; missing: string[]; localUrl?: string[]; sample?: string[]; fallback?: string[]; vercel?: string[]; localOnly?: string[]; settings?: string[] };

export type ServiceStatus = {
  name: string;
  title: string;
  label: string;
  category: string;
  /** 表の利用機能の列の言葉(全機能 / 機能の名前(閉じた物は(無効))/ 任意 / -) */
  features: string;
  guide: string;
  after: readonly string[];
  humanOnly: readonly string[];
  need: NeedKind;
  files: Record<string, FileResult>;
};

/** 選択表を埋める命令(今の env から書く) */
export const SELECTION_FILL = "pnpm workflow backend-selection fill";
/** 本番の値を Vercel に置くフォークの確かめ方(Vercel の名前を読めなかった時に出す) */
export const VERCEL_CHECK = "pnpm ops vercel env-ls production";

/** env ファイルの段(.env.<段>) */
export const stageOf = (file: string): string => file.replace(/^.*\.env\./, "");

/** 選択表に鍵の無い口(在る口の名前の順) */
export function missingPorts(facts: StatusFacts): string[] {
  return [...new Set(facts.ports ?? [])].filter((port) => facts.selection[port] === undefined).sort();
}

/** need.messagingChannel の入っている送信チャンネル(業者まで書いた物は業者も同じ時だけ)の人の言葉の名前 */
function openChannelLabels(service: StatusService, facts: StatusFacts): string[] {
  return (service.need.messagingChannel ?? []).flatMap((name) => {
    const dot = name.indexOf(".");
    const channel = facts.messagingChannels?.[dot < 0 ? name : name.slice(0, dot)];
    return channel && (dot < 0 || channel.provider === name.slice(dot + 1)) ? [channel.label] : [];
  });
}

/**
 * セットアップ定義の要り方。always、need.backend の "<口>.<実装>" が選択表の選んだ実装、need.feature の規則が開いている、
 * need.connection の提供元に開いた用途がある、need.messagingChannel の送信チャンネルが入っている、のどれか 1 つで出る(OR)
 */
export function needOf(service: StatusService, facts: StatusFacts): NeedKind {
  if (service.need.always) return "always";
  const { backend, feature } = service.need;
  const connection = service.need.connection ?? [];
  if (backend.length === 0 && feature.length === 0 && connection.length === 0 && (service.need.messagingChannel ?? []).length === 0) return "optional";
  const backendHit = backend.some((key) => {
    const dot = key.indexOf(".");
    return dot > 0 && facts.selection[key.slice(0, dot)] === key.slice(dot + 1);
  });
  const featureHit = feature.some((name) => facts.features[name] === true);
  const connectionHit = connection.some((provider) => (facts.connections?.[provider] ?? []).length > 0);
  if (backendHit || featureHit || connectionHit || openChannelLabels(service, facts).length > 0) return "matched";
  const unselected = new Set(missingPorts(facts));
  return backend.some((key) => unselected.has(key.slice(0, key.indexOf(".")))) ? "unselected" : "unmatched";
}

/**
 * 1 つの env ファイルでのセットアップ定義の状態
 * - 出るセットアップ定義(always / matched): env が全部入っている = 済、欠け = 足りない
 * - 出ないセットアップ定義(unmatched): 使わない
 * - 任意のセットアップ定義(optional): どれも入っていない = 使わない、全部 = 済、一部 = 足りない
 * - 口が選択表に無い(unselected): 選択表に無い(選んでいないとは数えない。fill で埋めてから判定)
 * - 値が見本のまま(isSample): 足りない(sample にも)。使う側が見本を断る値なので、入っていても済にしない
 * - 印 optionalIn の段: 値が無くても足りないとせず fallback の注意を持つ。落ち先が見本のまま(fallbackIsSample)なら足りない(sample にも)。印 publicUrlIn の段: 手元の URL を指す値は足りない(localUrl にも)
 * - remote(Vercel)にある名前: 手元に無くても、手元の URL を指していても・見本のままでも満たす(vercel に記録。デプロイの揃えは Vercel にある名前を上書きしないので本番に効くのは Vercel の値)
 * - remote を読めた段で手元に値があり Vercel に無い名前: 満たすが localOnly に記録(手元の URL で足りない名前・VERCEL_ で始まる名前は除く。デプロイの揃えが足さない名前)
 */
export function judgeFile(service: StatusService, need: NeedKind, env: EnvPresence): FileResult {
  if (need === "unmatched") return { state: "unused", missing: [] };
  if (need === "unselected") return { state: "unselected", missing: [] };
  const stage = stageOf(env.file);
  const missing: string[] = [];
  const localUrl: string[] = [];
  const sample: string[] = [];
  const fallback: string[] = [];
  const vercel: string[] = [];
  const localOnly: string[] = [];
  let anySet = false;
  for (const name of service.env) {
    const mark = service.envMarks?.[name];
    const pointsLocal = env.isSet(name) && mark?.publicUrlIn.includes(stage) === true && env.isLocalUrl?.(name) === true;
    const isSample = env.isSet(name) && env.isSample?.(name) === true;
    if ((!env.isSet(name) || pointsLocal || isSample) && env.remote?.(name) === true) {
      anySet = true;
      vercel.push(name);
    } else if (env.isSet(name)) {
      anySet = true;
      if (pointsLocal) {
        missing.push(name);
        localUrl.push(name);
      } else if (isSample) {
        missing.push(name);
        sample.push(name);
      } else if (env.remote !== undefined && !env.remote(name) && !name.startsWith("VERCEL_")) {
        localOnly.push(name);
      }
    } else if (mark?.optionalIn.includes(stage) && env.fallbackIsSample?.(name) === true) {
      missing.push(name);
      sample.push(name);
    } else if (mark?.optionalIn.includes(stage)) {
      fallback.push(mark.fallback === "" ? `${name} は無くてよい` : `${name}: ${mark.fallback}`);
    } else {
      missing.push(name);
    }
  }
  if (need === "optional" && !anySet) return { state: "unused", missing: [] };
  const extra = { ...(localUrl.length > 0 ? { localUrl } : {}), ...(sample.length > 0 ? { sample } : {}), ...(fallback.length > 0 ? { fallback } : {}), ...(vercel.length > 0 ? { vercel } : {}), ...(localOnly.length > 0 ? { localOnly } : {}) };
  return { state: missing.length === 0 ? "done" : "missing", missing, ...extra };
}

/**
 * 未使用か: 外部の提供元の開いた用途(need.connection)だけで出る定義で、どの env ファイルにも、読めた Vercel の本番にも、名前が 1 つも入っていない。
 * 列ごとでなく定義ごとに決める: 片方のファイルか Vercel にだけ鍵があれば、足りない方は入れ忘れなので未設定のまま
 */
export function isIdle(service: StatusService, facts: StatusFacts, envFiles: readonly EnvPresence[]): boolean {
  if (needOf(service, facts) !== "matched") return false;
  if (needOf({ ...service, need: { ...service.need, connection: [] } }, facts) === "matched") return false;
  return envFiles.every((env) => service.env.every((name) => !env.isSet(name) && env.remote?.(name) !== true));
}

/** 使っている定義(済・足りない)に、直していない設定を載せて足りないにする。使わない・選択表に無い定義はそのまま */
export function withPendingSettings(result: FileResult, settings: readonly string[]): FileResult {
  if (settings.length === 0 || (result.state !== "done" && result.state !== "missing")) return result;
  return { ...result, state: "missing", settings: [...settings] };
}

/**
 * after の順(after の先を先に)。同じ段は名前の順。無いセットアップ定義を指す after は飛ばし、輪に残ったセットアップ定義は名前の順で最後に置く
 */
export function orderByAfter<T extends { name: string; after: readonly string[] }>(services: readonly T[]): T[] {
  const byName = new Map(services.map((c) => [c.name, c]));
  const rest = [...services].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const placed = new Set<string>();
  const out: T[] = [];
  let progressed = true;
  while (rest.length > 0 && progressed) {
    progressed = false;
    for (let i = 0; i < rest.length; i++) {
      const service = rest[i];
      if (service.after.every((a) => placed.has(a) || !byName.has(a))) {
        out.push(service);
        placed.add(service.name);
        rest.splice(i, 1);
        progressed = true;
        break;
      }
    }
  }
  return [...out, ...rest];
}

/** セットアップ定義ごとの状態(after の順) */
export function serviceStatuses(services: readonly StatusService[], facts: StatusFacts, envFiles: readonly EnvPresence[]): ServiceStatus[] {
  return orderByAfter(services).map((service) => {
    const need = needOf(service, facts);
    const idle = isIdle(service, facts, envFiles);
    const files: Record<string, FileResult> = {};
    for (const env of envFiles) files[env.file] = idle ? { state: "idle", missing: [] } : withPendingSettings(judgeFile(service, need, env), facts.pendingSettings?.[service.category] ?? []);
    const { name, title, label, category, guide, after, humanOnly } = service;
    return { name, title, label, category, features: featuresOf(service, facts), guide, after, humanOnly, need, files };
  });
}

/** 区分の語彙の 1 行(lib setup の SETUP_CATEGORIES と同じ形) */
export type StatusCategory = { id: string; label: string; rows: "one" | "each"; summary?: "generated" };

/** 表の 1 行。cells = env ファイル → 状態の言葉 */
export type TableRow = { category: string; categoryLabel: string; service: string; services: string[]; features: string; cells: Record<string, string> };

/**
 * ホスティング(Vercel)の連携: 手元のリンクのファイル(.vercel/project.json か .vercel/repo.json)があるか、
 * 本番の環境変数の名前を read = 読んだ / offline = 読まない指定 / unread = 読めなかった(why = 理由)。リンクが無ければ vercel は無い
 */
export type HostingStatus = { service: string; linked: boolean; vercel?: "read" | "offline" | "unread"; why?: string };

/** 表の状態の言葉 */
export const CELL_WORD = { done: "設定済み", vercel: "設定済み（Vercel）", localOnly: "手元のみ（デプロイ時に反映）", missing: "未設定", idle: "未使用", outside: "対象外" } as const;
/** env ファイルの段 → 表の列の見出し(無い段はファイル名) */
const STAGE_COLUMN: Record<string, string> = { development: "開発環境", production: "本番環境" };
/** 利用機能の列の言葉 */
export const FEATURE_WORD = { all: "全機能", optional: "任意", none: "-" } as const;
const ITEM_JOIN = "・";

/**
 * 利用機能の列: always か選んだ実装で出る = 全機能、need.feature = 規則の名前(閉じた物は「(無効)」)と need.connection の開いた用途の名前と need.messagingChannel の入っている送信チャンネルの名前、need が空 = 任意、どれも無い = -
 */
export function featuresOf(service: StatusService, facts: StatusFacts): string {
  if (service.need.always) return FEATURE_WORD.all;
  const backendHit = service.need.backend.some((key) => {
    const dot = key.indexOf(".");
    return dot > 0 && facts.selection[key.slice(0, dot)] === key.slice(dot + 1);
  });
  if (backendHit) return FEATURE_WORD.all;
  const connection = service.need.connection ?? [];
  const named = [
    ...service.need.feature.map((name) => `${facts.featureLabels?.[name] ?? name}${facts.features[name] === true ? "" : "(無効)"}`),
    ...new Set(connection.flatMap((provider) => facts.connections?.[provider] ?? [])),
    ...openChannelLabels(service, facts),
  ];
  if (named.length > 0) return named.join(ITEM_JOIN);
  return service.need.backend.length === 0 && connection.length === 0 && (service.need.messagingChannel ?? []).length === 0 ? FEATURE_WORD.optional : FEATURE_WORD.none;
}

/** 1 つのファイルでの定義の状態 → 表の言葉(選択表に無い口の定義は未設定に数える。済で手元にだけある名前がある = 手元のみ（デプロイ時に反映）、でなく Vercel で満たした名前がある = 設定済み（Vercel）) */
const cellOf = (r: FileResult | undefined): string => {
  if (r === undefined || r.state === "unused") return CELL_WORD.outside;
  if (r.state === "idle") return CELL_WORD.idle;
  if (r.state !== "done") return CELL_WORD.missing;
  if ((r.localOnly ?? []).length > 0) return CELL_WORD.localOnly;
  return (r.vercel ?? []).length > 0 ? CELL_WORD.vercel : CELL_WORD.done;
};

/** 定義が今のリポで使われているか(出る / 口が選択表に無い / 任意で値が 1 つでもある) */
const inUse = (s: ServiceStatus): boolean => s.need === "always" || s.need === "matched" || s.need === "unselected" || Object.values(s.files).some((r) => r.state !== "unused");

/** 複数の定義の 1 つのファイルの言葉: 未設定 > 手元のみ（デプロイ時に反映）> 設定済み（Vercel）> 設定済み > 未使用 の最初にあるもの、どれも無い = 対象外 */
function mergeCell(words: string[]): string {
  for (const word of [CELL_WORD.missing, CELL_WORD.localOnly, CELL_WORD.vercel, CELL_WORD.done, CELL_WORD.idle]) if (words.includes(word)) return word;
  return CELL_WORD.outside;
}

/** 複数の定義の利用機能: どれかが全機能 = 全機能、でなく機能の名前を重ねず、なければ任意 か - */
function mergeFeatures(values: string[]): string {
  if (values.includes(FEATURE_WORD.all)) return FEATURE_WORD.all;
  const named = [...new Set(values.filter((v) => v !== FEATURE_WORD.optional && v !== FEATURE_WORD.none).flatMap((v) => v.split(ITEM_JOIN)))];
  if (named.length > 0) return named.join(ITEM_JOIN);
  return values.includes(FEATURE_WORD.optional) ? FEATURE_WORD.optional : FEATURE_WORD.none;
}

/**
 * 区分ごとの表の行(語彙の順、語彙に無い区分は id のまま最後)
 * - rows one: 区分で 1 行。採用サービス = 使われている定義の label を「・」で(summary generated = 「自動生成(N 件)」、無ければ -)
 * - rows each: 定義ごとに 1 行
 */
export function tableRows(statuses: readonly ServiceStatus[], categories: readonly StatusCategory[], files: readonly string[]): TableRow[] {
  const known = new Set(categories.map((c) => c.id));
  const extra = [...new Set(statuses.map((s) => s.category).filter((id) => !known.has(id)))].map((id): StatusCategory => ({ id, label: id, rows: "each" }));
  const rows: TableRow[] = [];
  const row = (category: StatusCategory, members: readonly ServiceStatus[], service: string): TableRow => ({
    category: category.id,
    categoryLabel: category.label,
    service,
    services: members.map((m) => m.name),
    features: mergeFeatures(members.map((m) => m.features)),
    cells: Object.fromEntries(files.map((file) => [file, mergeCell(members.map((m) => cellOf(m.files[file])))])),
  });
  for (const category of [...categories, ...extra]) {
    const members = statuses.filter((s) => s.category === category.id);
    if (members.length === 0) continue;
    if (category.rows === "each") {
      for (const m of members) rows.push(row(category, [m], m.label));
      continue;
    }
    const used = members.filter(inUse);
    const service = used.length === 0 ? FEATURE_WORD.none : category.summary === "generated" ? `自動生成(${used.length} 件)` : used.map((m) => m.label).join(ITEM_JOIN);
    rows.push(row(category, used.length > 0 ? used : members, service));
  }
  return rows;
}

/** ホスティングの行(表の最後): 開発環境は -、本番環境は 連携済み / 未連携 */
export function hostingRow(hosting: HostingStatus, files: readonly string[]): string[] {
  return ["ホスティング", hosting.service, FEATURE_WORD.all, ...files.map((file) => (stageOf(file) === "production" ? (hosting.linked ? "連携済み" : "未連携") : "-"))];
}

/** 箱の表(区分 / 採用サービス / 利用機能 / env ファイルごとの列) */
export function renderTable(rows: readonly TableRow[], hosting: HostingStatus, files: readonly string[]): string {
  const header = ["区分", "採用サービス", "利用機能", ...files.map((file) => STAGE_COLUMN[stageOf(file)] ?? file)];
  const body = rows.map((r) => [r.categoryLabel, r.service, r.features, ...files.map((file) => r.cells[file])]);
  return renderGrid(header, [...body, hostingRow(hosting, files)]);
}

/** 表の下の行: 自動生成の中身(summary generated の区分)と、未設定の内訳(足りない名前・設定で直す所・手順のページ・注意・手元にだけある名前)。値は持っていないので出ようがない */
export function detailLines(statuses: readonly ServiceStatus[], categories: readonly StatusCategory[]): string[] {
  const lines: string[] = [];
  const labelOf = (id: string) => categories.find((c) => c.id === id)?.label ?? id;
  for (const category of categories.filter((c) => c.rows === "one" && c.summary === "generated")) {
    const used = statuses.filter((s) => s.category === category.id && inUse(s));
    if (used.length > 0) lines.push(`${category.label}の自動生成(${used.length} 件): ${used.map((s) => s.label).join(ITEM_JOIN)}(pnpm ops setup env が作る)`);
  }
  const short = statuses.filter((s) => Object.values(s.files).some((r) => r.state === "missing" || r.state === "unselected" || (r.fallback ?? []).length > 0 || (r.localOnly ?? []).length > 0));
  if (short.length === 0) return lines;
  if (lines.length > 0) lines.push("");
  lines.push("未設定の内訳・注意:");
  for (const s of short) {
    const hints = [s.after.length > 0 ? `after: ${s.after.join(", ")}` : "", s.humanOnly.length > 0 ? `人: ${s.humanOnly.join(", ")}` : ""].filter(Boolean);
    lines.push(`- ${labelOf(s.category)} ${s.label}(${s.name}: ${s.title})${hints.length > 0 ? `  (${hints.join(" / ")})` : ""}  ${s.guide}`);
    for (const [file, r] of Object.entries(s.files)) {
      const names = r.missing.map((name) => (r.localUrl?.includes(name) ? `${name}(手元の URL)` : r.sample?.includes(name) ? `${name}(見本の値のまま)` : name));
      if (r.missing.length > 0) lines.push(`  ${file}: 未設定 ${names.join(", ")}`);
      else if (r.state === "unselected") lines.push(`  ${file}: 未設定(選択表に口が無い)`);
      for (const note of r.fallback ?? []) lines.push(`  ${file}: 注意: ${note}`);
      if ((r.localOnly ?? []).length > 0) lines.push(`  ${file}: 手元のみ ${(r.localOnly ?? []).join(", ")}(次の本番デプロイ pnpm live で Vercel に足される)`);
    }
    // 設定は env ファイルの段によらず 1 つなので、定義ごとに 1 回だけ出す
    for (const line of new Set(Object.values(s.files).flatMap((r) => r.settings ?? []))) lines.push(`  設定: 未設定 ${line}`);
  }
  return lines;
}

/** 未使用の外部ログインの案内(足りない物には数えない)。Vercel につないでいて本番の名前を読んでいない時は、その旨を添える */
export function idleLines(statuses: readonly ServiceStatus[], hosting: HostingStatus): string[] {
  const idle = statuses.filter((s) => Object.values(s.files).some((r) => r.state === "idle"));
  if (idle.length === 0) return [];
  const unseen = hosting.linked && (hosting.vercel === "offline" || hosting.vercel === "unread") ? "。Vercel の本番は見ていない" : "";
  return [`使うなら設定できる(今は未使用。未設定に数えない${unseen}):`, ...idle.map((s) => `- ${s.label}(${s.features})  ${s.guide}`)];
}

/** 人が読む出力: 箱の表 + 表の下の行 */
export function renderStatus(statuses: readonly ServiceStatus[], categories: readonly StatusCategory[], hosting: HostingStatus, files: readonly string[]): string[] {
  const detail = detailLines(statuses, categories);
  const idle = idleLines(statuses, hosting);
  const below = [...detail, ...(detail.length > 0 && idle.length > 0 ? [""] : []), ...idle];
  return [renderTable(tableRows(statuses, categories, files), hosting, files), ...(below.length > 0 ? ["", ...below] : [])];
}

/** 選択表に鍵の無い口の行(一覧の前に出す) */
export function selectionLines(facts: StatusFacts): string[] {
  return missingPorts(facts).map((port) => `選択表に口 ${port} が無い → ${SELECTION_FILL}(今の env から書く。それまで口 ${port} の定義は「選択表に無い」)`);
}

/** Vercel の本番の名前を読めなかった時の 1 行(表の前に出す。読んだ・読まない指定・リンクなし = 空) */
export function vercelReadLines(hosting: HostingStatus): string[] {
  return hosting.vercel === "unread" ? [`Vercel の本番の名前を読めない(${hosting.why ?? "理由不明"})。手元の .env.production だけで判定`] : [];
}

/** 本番の env ファイルで足りない名前があり、Vercel の名前を読んでいない時、Vercel に置くフォークの確かめ方 1 行(無ければ空) */
export function vercelLines(statuses: readonly ServiceStatus[], hosting?: HostingStatus): string[] {
  if (hosting?.vercel === "read") return [];
  const short = statuses.some((s) => Object.entries(s.files).some(([file, r]) => stageOf(file) === "production" && r.missing.length > 0));
  return short ? [`本番の値を Vercel にだけ置くなら、手元の .env.production に無い名前は ${VERCEL_CHECK} で確かめる(この実行は Vercel の名前を読んでいない)`] : [];
}
