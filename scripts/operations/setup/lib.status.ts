// scripts/operations/setup/lib.status.ts
//
// pnpm ops setup status の部品(純関数): 準備の札ごと・env ファイルごとの 済 / 足りない / 使わない の判定、after の順、出力の形。
// 値は受け取らない: env ファイルごとに「名前に値が入っているか」だけを渡す(値を出さないことを形で守る)。
// 規則と使い方: scripts/operations/setup/README.md

/** 札の読んだ形(scripts/structure/extensions/setupCards.mjs の readSetupCard が返す物から要る所だけ) */
export type StatusCard = {
  /** 札の名前(ファイル名) */
  name: string;
  title: string;
  need: { backend: readonly string[]; feature: readonly string[]; always: boolean };
  after: readonly string[];
  /** 札の env の名前 */
  env: readonly string[];
  humanOnly: readonly string[];
  guide: string;
};

/** 札が出るかを決める事実 */
export type StatusFacts = {
  /** backend-selection.json(口 → 実装の名前) */
  selection: Readonly<Record<string, string>>;
  /** 機能の規則の名前 → 開いているか */
  features: Readonly<Record<string, boolean>>;
};

/** env ファイル 1 つ: 名前 → 値が入っているか(無いファイル = どれも入っていない) */
export type EnvPresence = { file: string; isSet: (name: string) => boolean };

/** 札の要り方: always / backend・feature が合った / 合わなかった / need が空(任意、guild D3) */
export type NeedKind = "always" | "matched" | "unmatched" | "optional";

export type CardState = "done" | "missing" | "unused";

export type FileResult = { state: CardState; missing: string[] };

export type CardStatus = {
  name: string;
  title: string;
  guide: string;
  after: readonly string[];
  humanOnly: readonly string[];
  need: NeedKind;
  files: Record<string, FileResult>;
};

const STATE_LABEL: Record<CardState, string> = { done: "済", missing: "足りない", unused: "使わない" };

/**
 * 札の要り方。always、need.backend の "<口>.<実装>" が選択表の選んだ実装、need.feature の規則が開いている、のどれか 1 つで出る(OR)
 */
export function needOf(card: StatusCard, facts: StatusFacts): NeedKind {
  if (card.need.always) return "always";
  const { backend, feature } = card.need;
  if (backend.length === 0 && feature.length === 0) return "optional";
  const backendHit = backend.some((key) => {
    const dot = key.indexOf(".");
    return dot > 0 && facts.selection[key.slice(0, dot)] === key.slice(dot + 1);
  });
  const featureHit = feature.some((name) => facts.features[name] === true);
  return backendHit || featureHit ? "matched" : "unmatched";
}

/**
 * 1 つの env ファイルでの札の状態
 * - 出る札(always / matched): env が全部入っている = 済、欠け = 足りない
 * - 出ない札(unmatched): 使わない
 * - 任意の札(optional): どれも入っていない = 使わない、全部 = 済、一部 = 足りない
 */
export function judgeFile(card: StatusCard, need: NeedKind, env: EnvPresence): FileResult {
  if (need === "unmatched") return { state: "unused", missing: [] };
  const missing = card.env.filter((name) => !env.isSet(name));
  if (missing.length === 0) return { state: "done", missing: [] };
  if (need === "optional" && missing.length === card.env.length) return { state: "unused", missing: [] };
  return { state: "missing", missing };
}

/**
 * after の順(after の先を先に)。同じ段は名前の順。無い札を指す after は飛ばし、輪に残った札は名前の順で最後に置く
 */
export function orderByAfter<T extends { name: string; after: readonly string[] }>(cards: readonly T[]): T[] {
  const byName = new Map(cards.map((c) => [c.name, c]));
  const rest = [...cards].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const placed = new Set<string>();
  const out: T[] = [];
  let progressed = true;
  while (rest.length > 0 && progressed) {
    progressed = false;
    for (let i = 0; i < rest.length; i++) {
      const card = rest[i];
      if (card.after.every((a) => placed.has(a) || !byName.has(a))) {
        out.push(card);
        placed.add(card.name);
        rest.splice(i, 1);
        progressed = true;
        break;
      }
    }
  }
  return [...out, ...rest];
}

/** 札ごとの状態(after の順) */
export function cardStatuses(cards: readonly StatusCard[], facts: StatusFacts, envFiles: readonly EnvPresence[]): CardStatus[] {
  return orderByAfter(cards).map((card) => {
    const need = needOf(card, facts);
    const files: Record<string, FileResult> = {};
    for (const env of envFiles) files[env.file] = judgeFile(card, need, env);
    return { name: card.name, title: card.title, guide: card.guide, after: card.after, humanOnly: card.humanOnly, need, files };
  });
}

/** 人が読む行(値は持っていないので出ようがない) */
export function renderStatus(statuses: readonly CardStatus[]): string[] {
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
