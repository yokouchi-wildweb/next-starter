// scripts/runner/phases/watchCoverage.test.mjs — 段階 ship に乗る上流の対象の watch が、その検査の読む物を覆うこと
// 実行: pnpm test scripts/runner/phases/watchCoverage.test.mjs
//
// watch が狭すぎると、検査を落とすはずの変更で検査が飛び、壊れた変更が素通りする(README「watch」)。
// ここでは対象ごとに「読む物」を 2 つで表す:
//   entries = 検査の入口(と入口が子のプロセスで起動するファイル)。dpdm で静的・動的 import を辿り、届く全ファイルを読む物とする
//   data    = 入口が import でなく fs で読むファイル(glob)。走査する木・宣言の JSON・設定ファイル
// 届くファイルと data の全ファイルが watch の glob のどれかに当たらなければ落ち、当たらないファイルを名前で出す。
// 検査の入口に読む物を足したら、ここの表と phase.json の watch を一緒に直す。
// fork が足した対象(phases.json の名簿の外)は watch が無くても回るだけなので見ない。
import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { parseDependencyTree } from "dpdm";

import { REQUIRED_ESLINT_RULES } from "../../../eslint-rules/required-rules.mjs";
import { globToRegExp, run } from "./run.mjs";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../../..");

/** 対象 → 読む物。entries・data はリポジトリ直下からの glob */
const READS = {
  // moduleLoad.test は fork に残る src/config/ui だけを読む(上流には無い)。上流の置き場 = 持ち主の上書き src/config/lib
  config: { entries: ["scripts/structure/config/moduleLoad.test.mjs"], data: ["src/config/lib/*.config.ts"] },
  cron: {
    entries: ["scripts/structure/cron/phase-check.ts", "scripts/structure/cron/check.ts", "src/app/api/cron/*/task*.ts"],
    data: ["vercel.json", "src/app/api/cron/**", "src/featureGate/rules/*.ts"],
  },
  // 値の輪の走査は src 全体のソースを読む
  cycles: { entries: ["scripts/structure/cycles/cycles.test.mjs"], data: ["src/**/*.{ts,tsx,mts,mjs,js}"] },
  // 照らしの検査: 宣言(entity.json)から生成器で組んだ表と今の表(src のドメインの表の定義と、それが import する物)を読み込む
  "domain-tables": { entries: ["scripts/structure/domain-tables/tables.test.mjs"], data: ["src/domains/**/entities/*.ts", "src/domains/**/entities/*/*.ts", "src/domains/**/entities/*/entity.json"] },
  // 生成の --dry-run(書く先の有無を見る)
  domain: {
    entries: ["scripts/structure/domain/check.mjs", "scripts/structure/domain/index.mjs"],
    data: ["src/domains/**/domain.json", "src/domains/**/entities/*/entity.json", "src/app/admin/_template/**", "src/app/admin/(protected)/**/page.tsx", "src/registry/*.ts", "src/**/plugs/formInputs/*.ts", "src/domains/core/user/roles/*.json"],
  },
  // 規則の強さは設定とパスで決まる(代表のファイルは有無だけが効く)
  eslint: {
    entries: ["scripts/structure/eslint/requiredRules.mjs", "eslint.config.mjs"],
    data: ["eslint.config*.mjs", ...REQUIRED_ESLINT_RULES.filter((r) => !r.example).flatMap((r) => r.files)],
  },
  // 拡張点の宣言・項目・スイッチ・枠は src 全体に散る
  extensions: {
    entries: ["scripts/structure/extensions/phase-check.mjs", "scripts/structure/extensions/check.mjs"],
    data: ["src/**/extensionPoints.ts", "src/**/*.default.{ts,tsx}", "src/**/*.override.ts", "src/lib/forkOwnership/intake.txt", "src/app/**/_layout/**", "src/domains/**/plugs/messages/*.ts"],
  },
  // 登録表の走査(登録の entity.json・上書き entity.override.ts・pgTable・用途)と storageBindingFor の呼び出し(src 全体)
  registry: { entries: ["scripts/structure/registry/check.mjs"], data: ["src/domains/**", "src/registry/*.ts", "src/**/*.{ts,tsx,mts}"] },
  role: {
    entries: ["scripts/structure/role/check.mjs"],
    data: ["src/domains/core/user/roles/*", "src/domains/core/user/coreRoles/*", "src/domains/core/userProfile/entities/*/entity.json", "src/domains/core/user/extensions/roles.ts", "src/**/plugs/formInputs/*.ts"],
  },
  // ルート地図: src/app のページ・Screen・loader・guard と地図そのもの
  lockfile: { entries: ["scripts/structure/lockfile/generate.mjs"], data: ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"] },
  routes: { entries: ["scripts/structure/routes/check.ts", "scripts/structure/routes/map.mjs"], data: ["src/app/**", "src/app/route-map.jsonl"] },
  // 地区の地図: 4 種の地区の木(features・lib・proxies・枠の _layout)・門の規則・上書きの有無と地図そのもの
  "district-map": {
    entries: ["scripts/structure/district-map/check.mjs"],
    data: ["src/domains/**", "src/lib/**", "src/proxies/**", "src/app/**/_layout/**", "src/featureGate/rules/*.ts", "src/config/**", "src/registry/district-map.jsonl"],
  },
  // 門番の検査(機能を要する設定の値・開けた子の親)と門番のテスト(FEATURE_GATE_CHECK=all、子プロセスで src/featureGate・
  // scripts/structure/proxies のテストを回す = テストが読む src 全体)
  proxies: { entries: ["scripts/structure/proxies/check.ts", "scripts/structure/proxies/testGate.mjs"], data: ["src/**", "scripts/structure/proxies/**"] },
  // next の設定の約束(素の next.config.ts と本体、それが読む段階・fork の名の読み手)。成果物の検査(build:post)は .next を読む
  "next-config": { entries: ["scripts/structure/next-config/check.ts"], data: ["next.config.ts", "next.config.core.ts", "src/app/route-map.jsonl", "src/app/**/loader.ts"] },
  "admin-menu": { entries: ["scripts/structure/admin-menu/check.ts"], data: ["src/domains/core/admin/menu/**", "src/app/route-map.jsonl"] },
  "user-menu": { entries: ["scripts/structure/user-menu/check.ts"], data: ["src/app/route-map.jsonl", "public/**"] },
  // 宣言した lib の package.json・tsconfig.json・config.ts と、型検査が辿る lib・棚・上書き(--list の repo 全体の走査は落とす道でないので含めない)
  "lib-package": { entries: ["scripts/structure/lib-package/check.mjs"], data: ["src/lib/**", "src/components/**", "src/config/lib/**"] },
  // 上書きと持ち主の対: 地区の地図が読む木(4 種の地区・門の規則)と src/config の種類のフォルダ・lib の package.json
  "config-overrides": {
    entries: ["scripts/structure/config-overrides/check.mjs"],
    data: ["src/domains/**", "src/lib/**", "src/proxies/**", "src/app/**/_layout/**", "src/featureGate/rules/*.ts", "src/config/**"],
  },
};

const gates = JSON.parse(readFileSync(join(repo, "scripts/runner/phases/phases.json"), "utf8"));
const upstream = gates.upstreamFolders.structure;
const declOf = (name) => JSON.parse(readFileSync(join(repo, "scripts/structure", name, "phase.json"), "utf8"));
const shipTargets = upstream.filter((name) => existsSync(join(repo, "scripts/structure", name, "phase.json")) && (declOf(name).phases ?? []).includes("ship"));

const files = (patterns) => [...new Set(patterns.flatMap((p) => globSync(p, { cwd: repo })))].filter((f) => !f.includes("node_modules") && statSync(join(repo, f)).isFile());
const covered = (watch) => {
  const res = watch.map(globToRegExp);
  return (f) => res.some((re) => re.test(f));
};

async function reach(entries) {
  const cwd = process.cwd();
  process.chdir(repo);
  try {
    const tree = await parseDependencyTree(files(entries), {
      context: repo,
      tsconfig: "tsconfig.json",
      transform: true,
      extensions: [".ts", ".tsx", ".mts", ".mjs", ".js", ".jsx", ".json"],
      js: [".ts", ".tsx", ".mts", ".mjs", ".js", ".jsx"],
      onProgress: () => {},
    });
    return Object.keys(tree).filter((k) => !k.includes("node_modules") && existsSync(join(repo, k)));
  } finally {
    process.chdir(cwd);
  }
}

test("段階 ship に乗る上流の structure の対象は、どれも watch を持ち、読む物の表がある", () => {
  assert.ok(shipTargets.length >= 9, `対象: ${shipTargets.join(", ")}`);
  for (const name of shipTargets) {
    assert.ok(declOf(name).watch?.length, `${name}: phase.json に watch が無い`);
    assert.ok(READS[name], `${name}: watchCoverage.test.mjs の READS に読む物の表が無い`);
  }
});

for (const name of Object.keys(READS)) {
  test(`${name}: watch が入口から届くファイルと読むデータを覆う`, async () => {
    const watch = declOf(name).watch ?? [];
    const hit = covered(watch);
    const own = `scripts/structure/${name}/`;
    const reached = await reach(READS[name].entries);
    assert.ok(reached.length > 0, `${name}: 入口から何も辿れない(表の entries を確かめる)`);
    const data = files(READS[name].data);
    assert.ok(data.length > 0, `${name}: data の glob が何にも当たらない`);
    const missing = [...new Set([...reached, ...data, ...files([`${own}**`])])].filter((f) => !hit(f)).sort();
    assert.deepEqual(missing, [], `${name}: watch に当たらない読む物(phase.json の watch に足す): ${missing.slice(0, 20).join(", ")}`);
  });
}

test("関係ない変更では対象が飛び、対象の入力を変えると回る(実物の phase.json)", () => {
  const runs = (changedFiles) => shipTargets.filter((name) => changedFiles.some(covered(declOf(name).watch)));
  assert.deepEqual(runs(["docs/setup/x.md", "README.md", "servers/room/src/index.ts", "scripts/operations/db/inspect.ts"]), []);
  assert.deepEqual(runs(["src/domains/core/user/roles/editor.role.json"]).sort(), ["admin-menu", "config", "config-overrides", "cron", "cycles", "district-map", "domain", "domain-tables", "extensions", "proxies", "registry", "role", "routes", "user-menu"].filter((n) => shipTargets.includes(n)).sort());
  assert.deepEqual(runs(["eslint-rules/page-authz.mjs"]), ["eslint"]);
  assert.deepEqual(runs(["scripts/structure/domain/render/index.mjs"]).sort(), ["domain", "domain-tables", "eslint", "extensions", "registry", "role"].sort());
  assert.deepEqual(runs(["src/app/(user)/page.tsx"]).sort(), ["admin-menu", "config", "cron", "cycles", "domain-tables", "extensions", "proxies", "registry", "routes", "user-menu"].sort());
  for (const name of shipTargets) assert.ok(runs([`scripts/structure/${name}/phase.json`]).includes(name), `${name}: 自分のフォルダの変更で回らない`);
});

test("段階 ship: md だけの変更なら全部の対象が飛び、飛ばした行を 1 つずつ出す(入口は起動しない)", () => {
  const lines = [];
  const code = run(["check", "--phase=ship"], { repo, log: (l) => lines.push(l), changed: () => ({ files: ["docs/setup/x.md"] }) });
  assert.equal(code, 0);
  const skipped = lines.filter((l) => l.includes("変更が watch に当たらないので飛ばした"));
  // check を持つ対象だけ(生成だけの対象 = lockfile は check の段で選ばれない)
  const ship = [...shipTargets.filter((n) => declOf(n).check).map((n) => `structure/${n}`), "workflow/notices", "workflow/rules"];
  for (const label of ship) assert.ok(skipped.some((l) => l.includes(`phases: ${label}:`)), `${label} が飛ばされていない: ${lines.join(" / ")}`);
  assert.ok(!lines.some((l) => l.endsWith("通る")), `起動した対象がある: ${lines.join(" / ")}`);
});
