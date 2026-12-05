// scripts/operations/setup/lib.status.ts
//
// pnpm ops setup status の部品(純関数): セットアップ定義ごと・env ファイルごとの 済 / 足りない / 使わない の判定、after の順、出力の形。
// 値は受け取らない: env ファイルごとに「名前に値が入っているか」だけを渡す(値を出さないことを形で守る)。
// 規則と使い方: scripts/operations/setup/README.md

/** セットアップ定義の読んだ形(scripts/structure/extensions/setupServices.mjs の readSetupService が返す物から要る所だけ) */
export type StatusService = {
  /** セットアップ定義の名前(ファイル名) */
  name: string;
  title: string;
  need: { backend: readonly string[]; feature: readonly string[]; always: boolean };
  after: readonly string[];
  /** セットアップ定義の env の名前 */
  env: readonly string[];
  humanOnly: readonly string[];
  guide: string;
};

/** セットアップ定義が出るかを決める事実 */
export type StatusFacts = {
  /** backend-selection.json(口 → 実装の名前) */
  selection: Readonly<Record<string, string>>;
  /** 機能の規則の名前 → 開いているか */
  features: Readonly<Record<string, boolean>>;
};

/** env ファイル 1 つ: 名前 → 値が入っているか(無いファイル = どれも入っていない) */
export type EnvPresence = { file: string; isSet: (name: string) => boolean };

/** セットアップ定義の要り方: always / backend・feature が合った / 合わなかった / need が空(任意、guild D3) */
export type NeedKind = "always" | "matched" | "unmatched" | "optional";

export type ServiceState = "done" | "missing" | "unused";

export type FileResult = { state: ServiceState; missing: string[] };

export type ServiceStatus = {
  name: string;
  title: string;
  guide: string;
  after: readonly string[];
  humanOnly: readonly string[];
  need: NeedKind;
  files: Record<string, FileResult>;
};

const STATE_LABEL: Record<ServiceState, string> = { done: "済", missing: "足りない", unused: "使わない" };

/**
 * セットアップ定義の要り方。always、need.backend の "<口>.<実装>" が選択表の選んだ実装、need.feature の規則が開いている、のどれか 1 つで出る(OR)
 */
export function needOf(service: StatusService, facts: StatusFacts): NeedKind {
  if (service.need.always) return "always";
  const { backend, feature } = service.need;
  if (backend.length === 0 && feature.length === 0) return "optional";
  const backendHit = backend.some((key) => {
    const dot = key.indexOf(".");
    return dot > 0 && facts.selection[key.slice(0, dot)] === key.slice(dot + 1);
  });
  const featureHit = feature.some((name) => facts.features[name] === true);
  return backendHit || featureHit ? "matched" : "unmatched";
}

/**
 * 1 つの env ファイルでのセットアップ定義の状態
 * - 出るセットアップ定義(always / matched): env が全部入っている = 済、欠け = 足りない
 * - 出ないセットアップ定義(unmatched): 使わない
 * - 任意のセットアップ定義(optional): どれも入っていない = 使わない、全部 = 済、一部 = 足りない
 */
export function judgeFile(service: StatusService, need: NeedKind, env: EnvPresence): FileResult {
  if (need === "unmatched") return { state: "unused", missing: [] };
  const missing = service.env.filter((name) => !env.isSet(name));
  if (missing.length === 0) return { state: "done", missing: [] };
  if (need === "optional" && missing.length === service.env.length) return { state: "unused", missing: [] };
  return { state: "missing", missing };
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
    const files: Record<string, FileResult> = {};
    for (const env of envFiles) files[env.file] = judgeFile(service, need, env);
    return { name: service.name, title: service.title, guide: service.guide, after: service.after, humanOnly: service.humanOnly, need, files };
  });
}

/** 人が読む行(値は持っていないので出ようがない) */
export function renderStatus(statuses: readonly ServiceStatus[]): string[] {
  const lines: string[] = [];
  for (const s of statuses) {
    const hints = [s.after.length > 0 ? `after: ${s.after.join(", ")}` : "", s.humanOnly.length > 0 ? `人: ${s.humanOnly.join(", ")}` : ""].filter(Boolean);
    lines.push(`${s.name}  ${s.title}${hints.length > 0 ? `  (${hints.join(" / ")})` : ""}  ${s.guide}`);
    for (const [file, r] of Object.entries(s.files)) {
      lines.push(`  ${file}: ${STATE_LABEL[r.state]}${r.state === "missing" ? ` ${r.missing.join(", ")}` : ""}`);
    }
  }
  return lines;
}
