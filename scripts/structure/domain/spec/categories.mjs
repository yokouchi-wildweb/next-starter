// 生成カテゴリと、ドメインごとに生成するカテゴリの決め方（登録の entity.json の generate）、`--only` による絞り込み。
//
// generate（省略 = true）: true = 全カテゴリ（集まりの従属は従属のカテゴリだけ）、false = 手で管理。
// 手で管理のドメインはどんな実行でも生成器を通さない（--all・forge・1 ドメインの名指し・--only・-i のどれでも何も書かず、生成前の検査もしない。人の決定）。
// 一度だけ作り直すときは generate を true に戻して生成する。区分ごとの generateFiles は廃止（checks/required.mjs が止める）。
// `--only` = 今回はこのカテゴリだけ（保存しない）。generate: true の全カテゴリから絞る。
// 集まりの従属は従属のカテゴリの内だけ（従属に無いカテゴリは名指ししても書かない）。

export const GENERATE_CATEGORIES = [
  "entities",
  "components",
  "hooks",
  "clientServices",
  "serverServices",
  "fieldConstants",
  "adminRoutes",
  "registry",
  "presenters",
];

/** 全カテゴリを true にした選択（「すべてのファイルを生成」） */
export const ALL_GENERATE_OPTIONS = Object.fromEntries(GENERATE_CATEGORIES.map((category) => [category, true]));

/** 集まりの従属（主の mediaCollection が持つ子）が生成するカテゴリ。管理画面・hooks・client は作らない（主の画面から扱う） */
export const COLLECTION_CHILD_CATEGORIES = ["entities", "serverServices", "fieldConstants", "registry", "presenters"];

/** 多対多の結びの登録(関係の through が名指す登録、D354)が生成するカテゴリ。表のファイルだけ(汎用の口・画面・サービスを持たない) */
export const JUNCTION_CATEGORIES = ["entities"];
/** ロールごとのプロフィールの登録(entity.json の鍵 profile、D376)が生成するカテゴリ。表の一式とサービスの土台だけ(汎用の口・画面・hooks を持たない。管理は /api/profile/[role]/*) */
export const PROFILE_CATEGORIES = ["entities"];

/** 手で管理（登録の entity.json の generate: false）。生成器を一切通さない @param {object | null | undefined} config */
export const isHandManaged = (config) => config?.generate === false;

/**
 * 登録の entity.json の generate から、そのドメインで生成するカテゴリを決める
 * @param {object} config 登録の entity.json
 * @param {{ child?: boolean, junction?: boolean, profile?: boolean }} [options] child = 集まりの従属か、junction = 多対多の結びの登録か、profile = プロフィールの登録か
 * @returns {Record<string, boolean>}
 */
export function generateTargets(config, { child = false, junction = false, profile = false } = {}) {
  const on = config?.generate === false ? [] : profile ? PROFILE_CATEGORIES : junction ? JUNCTION_CATEGORIES : child ? COLLECTION_CHILD_CATEGORIES : GENERATE_CATEGORIES;
  return Object.fromEntries(GENERATE_CATEGORIES.map((category) => [category, on.includes(category)]));
}

/**
 * 生成カテゴリを `--only` で絞り込む。only が null なら gen をそのまま返す。
 * @param {Record<string, boolean>} gen 生成するカテゴリ（generateTargets か手動選択）
 * @param {string[] | null} only
 * @returns {{ gen: Record<string, boolean>, skipped: string[] }} skipped = only に含まれるが gen で false のため生成しないカテゴリ
 */
export function narrowGenerateTargets(gen, only) {
  if (!only) return { gen, skipped: [] };
  const narrowed = Object.fromEntries(GENERATE_CATEGORIES.map((c) => [c, Boolean(gen[c]) && only.includes(c)]));
  const skipped = only.filter((c) => !gen[c]);
  return { gen: narrowed, skipped };
}
