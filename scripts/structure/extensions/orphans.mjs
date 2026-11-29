// scripts/structure/extensions/orphans.mjs
// 孤立の検査(1 つ、D165): src の下の <対象>.override.ts(x) と <名前>.replace.ts(x) を 1 回の走査で集め、どれもそれを受ける宣言・既定があるかを見る。
// - .override: 受け口のフォルダ(overrideOf の点。files の点は項目のフォルダの <ファイル名>.override.ts。項目と照らすのは extensions.mjs)/ 上書きの対象の点(宣言の overrides の隣の glob)で隣に対象がある。
//   どれでもなければ「受ける点が無い」、点はあるが対象が無ければ「孤立」。空(空白とコメントだけ)は不在と同じで見ない
// - .replace: route の _layout / _screen は src/lib/screens の findRouteReplaceProblems(_layout はスイッチの向け先か .default の隣、_screen の下は全部不可)、
//   それ以外は隣に 1 行スイッチの既定 <名前>.default.ts(x)。fork 所有の _components/ の中は見ない
// pnpm check extensions(段階 build / ship / forge)が回す。書式: ./README.md

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, matchesGlob, posix } from "node:path";

import { SEARCH_ROOT, REPLACE_FILE, isOverridePath, narrowestOverridePoint, overrideGlobOf, targetOfOverride } from "../../../src/lib/districtMap/index.mjs";
import { DEFAULT_IMPL_DIRS, FORK_OWNED_DIR, describeRouteReplaceProblem, findRouteReplaceProblems } from "../../../src/lib/screens/node.mjs";
import { isBlankSource } from "./overrides.mjs";

/** src の下を 1 回だけ歩いて全ファイル(node_modules・. 始まりは降りない)。連絡の守り ./derive/messageGuards.mjs も読む */
export function listSrcFiles(repoRoot) {
  const out = [];
  const walk = (dir) => {
    if (!existsSync(join(repoRoot, dir))) return;
    for (const entry of readdirSync(join(repoRoot, dir), { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && !entry.name.startsWith(".")) walk(path);
      } else out.push(path);
    }
  };
  walk(SEARCH_ROOT);
  return out.sort();
}

/** files の点の上書きのファイル名(項目のファイルの隣: layout.ts → layout.override.ts / .tsx) */
export const filesOverrideNamesOf = (files) => {
  const stem = files.slice("*/".length).replace(/\.tsx?$/, "");
  return [`${stem}.override.ts`, `${stem}.override.tsx`];
};

/** 上書きの対象の点の上書きのパス → 隣の対象のパス(最後の拡張子は対象の glob の物: task.override.ts → task.ts、user.role.override.ts → user.role.json) */
export const targetOf = (path, point) => targetOfOverride(path, point.spec.overrides);

/**
 * @param {string} repoRoot
 * @param {{ points: { owner: string, name: string, declaredIn: string, spec: object }[], receptacleDirs: Iterable<string> }} context
 * @returns {{ problems: string[], overrides: { path: string, point: object }[] }} overrides = 上書きの対象の点が受けた上書き(空を除く。鍵の検査 ./overrideKeys.mjs が読む)
 */
export function checkOrphans(repoRoot, { points, receptacleDirs }) {
  const files = listSrcFiles(repoRoot);
  const present = new Set(files);
  const receptacles = new Set(receptacleDirs);
  const targetPoints = points.filter((p) => p.spec.overrides !== undefined);
  // files の点の項目のフォルダの上書き(<受け口>/<項目>/<ファイル名>.override.ts、overrideOf の点。項目と鍵を照らすのは extensions.mjs)
  const filesOverridePlaces = points
    .filter((p) => p.spec.files && p.spec.overrideOf && p.spec.dir !== undefined)
    .map((p) => ({ dir: posix.normalize(posix.join(p.owner, p.spec.dir)), names: filesOverrideNamesOf(p.spec.files) }));
  const inFilesItemFolder = (dir, name) => {
    const parent = dir.slice(0, dir.lastIndexOf("/"));
    return filesOverridePlaces.some((place) => place.dir === parent && place.names.includes(name));
  };
  // plugs の点のフォルダ(<差す側>/plugs/<点>/ と files の点の項目のフォルダ)の上書きは受け口と同じ: 鍵と項目を照らすのは extensions.mjs の discoverDir(注文 25)
  const plugsFolders = new Set(points.filter((p) => p.spec.plugs === true && p.spec.itemsOf === undefined).map((p) => p.name));
  const inPlugsFolder = (dir) => {
    const segments = dir.split("/");
    const at = segments.lastIndexOf("plugs");
    return at >= 0 && plugsFolders.has(segments[at + 1] ?? "") && segments.length - at <= 3;
  };
  const problems = [];
  const accepted = [];

  for (const path of files.filter(isOverridePath)) {
    const dir = path.slice(0, path.lastIndexOf("/"));
    if (receptacles.has(dir) || inPlugsFolder(dir) || inFilesItemFolder(dir, path.slice(dir.length + 1)) || isBlankSource(readFileSync(join(repoRoot, path), "utf8"))) continue;
    // 対象に当たる点が 2 つ以上なら狭い対象の点が受ける(登録の上書きとプロフィールの登録の上書き、D376)
    const point = narrowestOverridePoint(targetPoints.filter((p) => matchesGlob(path, overrideGlobOf(p.spec.overrides))));
    if (!point) {
      const globs = targetPoints.map((p) => overrideGlobOf(p.spec.overrides)).join(" / ");
      problems.push(`${path}: この上書きを受ける点が無い(上書きできるのは受け口の項目と、宣言の overrides の点の対象だけ${globs ? `: ${globs}` : ""}。孤立した override は消すか、上書きの口が要るなら /order <上流>)`);
      continue;
    }
    const target = targetOf(path, point);
    if (!present.has(target)) {
      problems.push(`${path}: 隣に上書きの対象 ${target.slice(dir.length + 1)} が無い(孤立した override。上流が消した・改名した対象なら上書きも消すか名前を合わせる。点 ${point.name}、${point.declaredIn})`);
      continue;
    }
    accepted.push({ path, point });
  }

  const inRoute = (path) => path.startsWith("src/app/") && path.split("/").slice(0, -1).some((seg) => DEFAULT_IMPL_DIRS.includes(seg));
  const inForkDir = (path) => path.split("/").slice(0, -1).includes(FORK_OWNED_DIR);
  for (const problem of findRouteReplaceProblems(files.filter((f) => f.startsWith("src/app/")), (f) => (present.has(f) ? readFileSync(join(repoRoot, f), "utf8") : null))) problems.push(describeRouteReplaceProblem(problem));
  for (const path of files) {
    const name = path.slice(path.lastIndexOf("/") + 1);
    const match = REPLACE_FILE.exec(name);
    if (!match || inRoute(path) || inForkDir(path)) continue;
    const dir = path.slice(0, path.lastIndexOf("/"));
    if (!["ts", "tsx"].some((ext) => present.has(`${dir}/${match[1]}.default.${ext}`))) {
      problems.push(`${path}: 隣に既定 ${match[1]}.default.ts(x) が無い(孤立した .replace。置き換えられるのは 1 行スイッチの既定だけ)`);
    }
  }
  return { problems, overrides: accepted };
}
