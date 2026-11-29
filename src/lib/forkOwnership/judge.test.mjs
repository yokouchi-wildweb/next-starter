// 受け口の一覧・判定の核・生成器の区画の検査(pnpm test src/lib/forkOwnership/judge.test.mjs)
// - 実リポジトリの intake.txt の書式と、書かれた glob が実在のパスに当たること
// - judge の各判定(fixture は文字列)
// - 一時許可の書式・指紋・照合
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { matchIntake, parseIntake } from "./intake.mjs";
import { judge, REASONS } from "./judge.mjs";
import { unitIndex, unitPlaces } from "./unitNames.mjs";
import { blobId, checkPermits, fingerprint, parsePermits, permitsPath } from "./permits.mjs";
import { FORK_REGION_END, FORK_REGION_START, parseGeneratorRegions, stripOwnedRegions } from "./regions.mjs";

/** @import { OwnershipChange, OwnershipEntry } from "./judge.mjs" */

const ROOT = resolve(import.meta.dirname, "../../..");
const S = FORK_REGION_START;
const E = FORK_REGION_END;

describe("実リポジトリの intake.txt", () => {
  const intakeText = readFileSync(join(ROOT, "src/lib/forkOwnership/intake.txt"), "utf8");
  const { rules, errors } = parseIntake(intakeText);
  // 生成区画の行(pnpm generate extensions が宣言から書く。項目 0 の受け口はフォルダが無いので鮮度の検査から外す)
  const generatedLines = parseGeneratorRegions(intakeText);

  test("書式の誤りが無い", () => {
    assert.deepEqual(errors, []);
    assert.ok(rules.length > 0);
  });

  // fork だけが作るファイル(_components/・override.ts 等)は upstream に無いので、glob そのものではなく
  // 最初の `*` より前の固定の部分(ディレクトリまたはファイル)が実在することを見る(パスの書き違い・移動の検出)。
  // fork が作るファイルを名指しする行(upstream には .example だけ等)は、理由に「upstream には無い」と書いて外す
  test("glob の固定の部分が実在する(一覧の鮮度)", () => {
    const files = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
    const literalPrefix = (/** @type {string} */ glob) => {
      const wildcard = glob.search(/[*?[{]/);
      return wildcard === -1 ? glob : glob.slice(0, glob.lastIndexOf("/", wildcard) + 1);
    };
    const stale = rules
      .filter((rule) => rule.kind !== "generated" && rule.kind !== "debt" && !rule.note.includes("upstream には無い"))
      .filter((rule) => !generatedLines.some((region) => rule.line > region.start && rule.line < region.end))
      .filter((rule) => {
        const prefix = literalPrefix(rule.glob);
        return !files.some((file) => (prefix.endsWith("/") ? file.startsWith(prefix) : file === prefix));
      })
      .map((rule) => `intake.txt:${rule.line} ${rule.kind ?? "!"} ${rule.glob}`);
    assert.deepEqual(stale, [], `実在しない場所を指す規則:\n${stale.join("\n")}`);
  });

  test("負債の行は実在のファイルを指し、理由に受け口づくりの依頼の番号がある(件数を出す)", (t) => {
    const files = new Set(execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean));
    const debt = rules.filter((rule) => rule.kind === "debt");
    t.diagnostic(`upstream の負債の行: ${debt.length}`);
    const bad = debt
      .filter((rule) => !files.has(rule.glob) || !/upreq:\d{8}-\d{6}-[a-z0-9-]+/.test(rule.note))
      .map((rule) => `intake.txt:${rule.line} ${rule.glob}`);
    assert.deepEqual(bad, [], `実在しないか依頼の番号の無い負債の行:\n${bad.join("\n")}`);
  });

  test("代表のパスが期待の kind になる", () => {
    /** @type {[string, string | null][]} */
    const cases = [
      ["package.json", "append"],
      ["firebase.json", "append"],
      [".mcp.json", "append"],
      ["pnpm-lock.yaml", "generated"],
      [".gitignore", "marker"],
      [".env.example", "marker"],
      ["README.md", null],
      ["src/config/app/app-features.config.ts", "edit"],
      ["src/styles/palette.css", "edit"],
      ["src/styles/core/global.css", null],
      ["src/app/(user)/(legal)/terms/page.tsx", "edit"],
      // page.tsx の行は上流のルートごと(ルートから生成)。上流に無いページは fork が足した物 = fork 所有で、行は要らない
      ["src/app/(user)/(public)/about/page.tsx", null],
      ["src/app/(user)/_layout/UserLayout.replace.tsx", "add"],
      ["src/app/(user)/_layout/UserLayout.acme.tsx", null],
      ["src/app/(user)/_layout/UserLayout.test.tsx", null],
      ["src/app/(user)/_layout/UserLayout.tsx", null],
      ["src/registry/storagePurposeRegistry.ts", "generated"],
      ["src/registry/serviceRegistry.ts", "generated"],
      [".claude/rules/shortcuts.md", "self"],
      [".gitignore", "marker"],
      ["src/lib/CATALOG.md", "append"],
      [".claude/rules/lineage.md", "append"],
      ["src/domains/core/user/services/server/userService.ts", null],
      ["src/domains/core/setting/plugs/settingFields/x.ts", null],
      ["src/domains/core/setting/plugs/settingFields/adminListPerPage.override.ts", "add"],
      ["src/domains/core/setting/plugs/settingFields/adminListPerPage.ts", null],
      ["src/domains/core/userLineProfile/plugs/userLineProfileWebhookHandlers/postback.ts", null],
      ["src/domains/core/purchaseRequest/services/server/payment/sessionEnricher.replace.ts", "add"],
      ["src/domains/core/purchaseRequest/services/server/payment/sessionEnricher.ts", "edit"],
      ["src/domains/core/purchaseRequest/services/server/payment/sessionEnricher.default.ts", null],
      ["src/domains/core/user/scripts/tasks/mine.ts", null],
      ["src/featureGate/required/mine.ts", "add"],
      ["src/domains/core/user/extensionPoints.acme.ts", null],
      ["src/domains/core/user/coreRoles/user.role.override.ts", "edit"],
      ["src/domains/core/user/coreRoles/user.role.json", null],
      ["src/domains/core/user/roles/editor.role.override.ts", "edit"],
      ["src/wiring/formSuite.ts", "generated"],
      ["src/lib/formSuite/plugs/formInputs/ticketRates.ts", null],
      ["src/domains/core/userProfile/entities/userProfile/entity.override.ts", "edit"],
      ["src/domains/core/userProfile/entities/userProfile/entity.json", "add"],
      ["src/domains/core/userProfile/entities/userProfile/drizzle.ts", "generated"],
      ["src/domains/core/userProfile/services/server/userProfileBase.ts", "generated"],
      ["src/domains/core/userProfile/services/server/userProfileService.ts", null],
      ["src/domains/core/userProfile/types/index.ts", null],
      ["src/domains/core/user/roles/editor.role.json", "add"],
      ["src/registry/district-map.jsonl", "generated"],
      ["eslint.config.mjs", "self"],
      ["eslint.config.core.mjs", null],
      ["next.config.ts", "self"],
      ["next.config.core.ts", null],
      ["playwright.config.ts", "self"],
      ["playwright.config.core.ts", null],
      ["tsconfig.json", null],
      ["AGENTS.md", null],
      ["public/assets/imgs/logos/default.png", "edit"],
      ["servers/room/src/registry.ts", "region"],
      ["src/domains/core/user/seed.ts", null],
    ];
    for (const [path, kind] of cases) {
      assert.equal(matchIntake(rules, path)?.kind ?? null, kind, path);
    }
  });
});

describe("parseIntake / matchIntake", () => {
  test("書式の誤り", () => {
    const { errors } = parseIntake(["edit a/**", "bogus x  # r", "edit  # r", "!a b"].join("\n"));
    assert.equal(errors.length, 4);
  });

  test("最後に当たった規則が効き、! はそれまでの当たりを外す", () => {
    const { rules } = parseIntake(["edit src/**  # r", "region src/registry/**  # r", "!src/registry/x.ts"].join("\n"));
    assert.equal(matchIntake(rules, "src/a.ts")?.kind, "edit");
    assert.equal(matchIntake(rules, "src/registry/y.ts")?.kind, "region");
    assert.equal(matchIntake(rules, "src/registry/x.ts"), null);
  });
});

describe("生成器の区画", () => {
  test("対の 2 書式と、終わりの印の無い import の区画", () => {
    const text = [
      "// --- Core imports ---",
      'import a from "a";',
      "// --- Auto-generated imports ---",
      'import b from "b";',
      "",
      'import c from "c";',
      "export const x = [",
      "  // --- AUTO-GENERATED-START ---",
      "  b,",
      "  // --- AUTO-GENERATED-END ---",
      "  // === AUTO-GENERATED ENTRIES START ===",
      "  c,",
      "  // === AUTO-GENERATED ENTRIES END ===",
      "];",
    ].join("\n");
    assert.deepEqual(parseGeneratorRegions(text), [
      { start: 3, end: 7 },
      { start: 8, end: 10 },
      { start: 11, end: 13 },
    ]);
    assert.doesNotMatch(stripOwnedRegions(text), /import b|import c|^\s+b,|^\s+c,/m);
    assert.match(stripOwnedRegions(text), /import a/);
  });

  test("# でコメントを書くファイルの対(intake.txt の受け口の行)", () => {
    const text = ["edit a/**  # r", "# === AUTO-GENERATED intake START ===", "add b/*.ts  # r", "# === AUTO-GENERATED intake END ===", "edit c/**  # r"].join("\n");
    assert.deepEqual(parseGeneratorRegions(text), [{ start: 2, end: 4 }]);
    assert.doesNotMatch(stripOwnedRegions(text, { fork: false }), /add b/);
  });
});

describe("judge", () => {
  const { rules: intake } = parseIntake(
    [
      "edit src/config/**  # r",
      "region src/registry/**/*.ts  # r",
      "generated src/registry/serviceRegistry.ts  # r",
      "marker .gitignore  # r",
      "append src/lib/CATALOG.md  # r",
      "append .claude/rules/lineage.md  # r",
      "append package.json  # r",
      "append .mcp.json  # r",
      "marker .gitignore  # r",
      "debt src/domains/core/mail/templates/**  # r",
    ].join("\n"),
  );

  const run = (/** @type {OwnershipChange} */ change, /** @type {string | null} */ base, /** @type {string | null} */ head, /** @type {string[]} */ baseLibs = [], baseHasCore = false) =>
    judge({ changes: [change], baseText: () => base, headText: () => head, baseLibs, baseHasCore, intake }).entries[0];

  test("A: fork の物 / 祖先 lib の中は違反", () => {
    assert.equal(run({ status: "A", path: "src/domains/gacha/x.ts" }, null, "x").reason, "added");
    assert.equal(run({ status: "A", path: "src/lib/myLib/x.ts" }, null, "x", ["crud"]).reason, "added");
    const entry = run({ status: "A", path: "src/lib/crud/extra.ts" }, null, "x", ["crud"]);
    assert.equal(entry.reason, "inside-unit-add");
    assert.equal(entry.verdict, "violation");
  });

  test("A: 検査する場所で基準と同じ単位は unit-clash(x.ts と x.tsx・ファイルとフォルダ)、場所の外と新しい名前は added", () => {
    const baseFiles = ["src/wiring/apiRoute.ts", "src/wiring/oldBundle/index.ts", "src/app/(user)/_layout/Header/index.tsx", "src/domains/sample/x.ts", "src/proxies/extensionPoints.ts", "src/proxies/maintenance.ts"];
    const places = unitPlaces(baseFiles, (p) => (p === "src/proxies/extensionPoints.ts" ? 'export const extensionPoints = { h: { change: "add", dir: ".", export: "handler", type: { from: "@/t", name: "T" }, side: "server" } };' : null));
    const baseUnits = unitIndex(baseFiles);
    const one = (/** @type {string} */ path) => judge({ changes: [{ status: "A", path }], baseText: () => null, headText: () => "x", baseLibs: [], intake, places, baseUnits }).entries[0];
    const clash = one("src/wiring/apiRoute.tsx");
    assert.equal(clash.reason, "unit-clash");
    assert.equal(clash.verdict, "violation");
    assert.equal(clash.clash, "src/wiring/apiRoute.ts");
    assert.equal(one("src/wiring/oldBundle.ts").reason, "unit-clash", "ファイルとフォルダ");
    assert.equal(one("src/app/(user)/_layout/Header.tsx").reason, "unit-clash");
    assert.equal(one("src/proxies/maintenance.tsx").reason, "unit-clash", "受け口(dir: \".\")の直下");
    assert.equal(one("src/domains/sample/x.tsx").reason, "added", "場所の外は見ない");
    assert.equal(one("src/wiring/other.ts").reason, "added");
    assert.equal(one("src/app/(user)/_layout/Header.replace.tsx").reason, "added", ".replace は別の単位");
  });

  test("A: 部品の棚(oripa-do の形): 上流の単位のフォルダの中は inside-unit-add、分類の直下・hooks・utils・新しい lib は added、同名は unit-clash", () => {
    const baseFiles = [
      "src/components/Kit/Field/Manual/TextInput.tsx",
      "src/components/Kit/Group/index.ts",
      "src/components/Input/Select.tsx",
      "src/components/Input/MultiSelectInput/index.tsx",
      "src/hooks/useInView.ts",
      "src/utils/date.ts",
      "src/lib/crud/index.ts",
    ];
    const places = unitPlaces(baseFiles, () => null);
    const baseUnits = unitIndex(baseFiles);
    const one = (/** @type {string} */ path) => judge({ changes: [{ status: "A", path }], baseText: () => null, headText: () => "x", baseLibs: ["crud"], intake, places, baseUnits }).entries[0];
    const inside = one("src/components/Kit/Field/Manual/KanaInput.tsx");
    assert.equal(inside.reason, "inside-unit-add", "Form/Input/Manual の形(分類/単位/中のフォルダ)の単位のフォルダの中");
    assert.equal(inside.verdict, "violation");
    assert.equal(inside.unitFolder, "src/components/Kit/Field");
    assert.equal(one("src/components/Input/MultiSelectInput/Extra.tsx").reason, "inside-unit-add");
    assert.equal(one("src/lib/crud/extra.ts").unitFolder, "src/lib/crud");
    assert.equal(one("src/components/Kit/kanaHelper.ts").reason, "added", "分類の直下のファイル = 新しい単位");
    assert.equal(one("src/components/Input/KanaInput/index.tsx").reason, "added", "分類の直下の新しいフォルダの単位");
    assert.equal(one("src/hooks/useKana.ts").reason, "added");
    assert.equal(one("src/utils/kana.ts").reason, "added");
    assert.equal(one("src/lib/kana/index.ts").reason, "added", "新しい lib");
    assert.equal(one("src/components/Mine/X.tsx").reason, "added", "fork の分類");
    assert.equal(one("src/components/foo.ts").reason, "added", "分類の外の直下");
    const fileToFolder = one("src/components/Input/Select/index.tsx");
    assert.equal(fileToFolder.reason, "unit-clash", "基準のファイルの単位と同じ名前のフォルダ");
    assert.equal(fileToFolder.clash, "src/components/Input/Select.tsx");
    const folderToFile = one("src/components/Input/MultiSelectInput.tsx");
    assert.equal(folderToFile.reason, "unit-clash");
    assert.equal(folderToFile.clash, "src/components/Input/MultiSelectInput/index.tsx");
    assert.equal(one("src/hooks/useInView.tsx").reason, "unit-clash", "x.ts と x.tsx");
    assert.equal(one("src/lib/crud.ts").clash, "src/lib/crud/index.ts", "lib のフォルダと同じ名前のファイル");
  });

  test("A: <対象>.override の対象が基準に無ければ override-own、上の Tier の項目への override は added", () => {
    const baseFiles = ["src/domains/core/setting/fields/a.ts", "src/domains/core/user/roles/coreRoles/user.role.json", "src/app/api/cron/x/task.ts"];
    const places = unitPlaces(baseFiles, () => null);
    const baseUnits = unitIndex(baseFiles);
    const one = (/** @type {string} */ path) => judge({ changes: [{ status: "A", path }], baseText: () => null, headText: () => "x", baseLibs: [], intake, places, baseUnits }).entries[0];
    assert.equal(one("src/domains/core/setting/fields/a.override.ts").reason, "added");
    assert.equal(one("src/domains/core/user/roles/coreRoles/user.role.override.ts").reason, "added");
    const own = one("src/domains/core/setting/fields/mine.override.ts");
    assert.equal(own.reason, "override-own");
    assert.equal(own.verdict, "violation");
    assert.equal(one("src/app/api/cron/x/task.override.ts").reason, "added", "cron の task.override.ts は上流の task.ts への上書き");
    assert.equal(one("src/app/api/cron/mine/task.override.ts").reason, "override-own", "fork が足したタスクは task.ts を直接書き換える");
    assert.equal(run({ status: "A", path: "src/x/mine.override.ts" }, null, "x").reason, "added", "places を渡さなければ見ない");
  });

  test("A: 枠の宣言の上書き frame.override.ts の相手はそのルート(基準の page / layout / 枠の宣言)。ルートの無いフォルダは override-own", () => {
    const baseFiles = ["src/app/(user)/layout.tsx", "src/app/(user)/frame.default.ts", "src/app/(user)/mypage/account/email/page.tsx"];
    const places = unitPlaces(baseFiles, () => null);
    const baseUnits = unitIndex(baseFiles);
    const one = (/** @type {string} */ path) => judge({ changes: [{ status: "A", path }], baseText: () => null, headText: () => "x", baseLibs: [], intake, places, baseUnits }).entries[0];
    assert.equal(one("src/app/(user)/frame.override.ts").reason, "added", "上流の既定の上に重ねる");
    assert.equal(one("src/app/(user)/mypage/account/email/frame.override.ts").reason, "added", "上流の宣言の無いルート(空の上)");
    assert.equal(one("src/app/(user)/mine/frame.override.ts").reason, "override-own", "fork 自身のルートは frame.ts に書く");
  });

  test("A: 親のルートの隣に印なしの frame.ts を足すのは frame-plain(違反)、fork 自身のルートの frame.ts は added", () => {
    const baseFiles = ["src/app/(user)/layout.tsx", "src/app/(user)/frame.ts", "src/app/(user)/mypage/account/email/page.tsx"];
    const places = unitPlaces(baseFiles, () => null);
    const baseUnits = unitIndex(baseFiles);
    const one = (/** @type {string} */ path) => judge({ changes: [{ status: "A", path }], baseText: () => null, headText: () => "x", baseLibs: [], intake, places, baseUnits }).entries[0];
    const plain = one("src/app/(user)/mypage/account/email/frame.ts");
    assert.equal(plain.reason, "frame-plain");
    assert.equal(plain.verdict, "violation");
    assert.equal(one("src/app/(user)/mine/frame.ts").reason, "added", "fork 自身のルートはルートを作ったリポの名前");
    assert.equal(one("src/app/(user)/mypage/account/email/frame.override.ts").reason, "added");
  });

  test("既定(*.default.*): 親のファイルのあるフォルダへの追加は default-add、親の既定の書き換えは default-edit、自分のフォルダの自分の既定と隣の frame.override.ts は合格", () => {
    const baseFiles = ["src/app/(user)/(public)/news/page.tsx", "src/app/(user)/(public)/news/frame.default.ts", "src/app/(user)/(protected)/layout.tsx", "src/domains/core/x/services/server/enricher.default.ts"];
    const places = unitPlaces(baseFiles, () => null);
    const baseUnits = unitIndex(baseFiles);
    const one = (/** @type {string} */ status, /** @type {string} */ path) => judge({ changes: [{ status, path }], baseText: () => "a", headText: () => "b", baseLibs: [], intake, places, baseUnits }).entries[0];
    const add = one("A", "src/app/(user)/(protected)/frame.default.ts");
    assert.equal(add.reason, "default-add");
    assert.equal(add.verdict, "violation");
    const edit = one("M", "src/app/(user)/(public)/news/frame.default.ts");
    assert.equal(edit.reason, "default-edit");
    assert.equal(edit.verdict, "violation");
    assert.equal(one("M", "src/domains/core/x/services/server/enricher.default.ts").reason, "default-edit");
    assert.equal(one("A", "src/app/(user)/(public)/news/frame.override.ts").reason, "added", "上流のルートの隣の frame.override.ts");
    assert.equal(one("A", "src/app/(user)/(protected)/frame.override.ts").reason, "added");
    assert.equal(one("A", "src/app/(user)/(protected)/frame.ts").reason, "frame-plain", "上流のルートの隣の印なしの frame.ts");
    assert.equal(one("A", "src/app/(user)/(public)/mine/frame.default.ts").reason, "added", "自分のフォルダの自分の既定(中間 Tier の既定)");
    assert.equal(one("A", "src/domains/mine/x.default.ts").reason, "added");
    assert.equal(judge({ changes: [{ status: "M", path: "src/x/a.default.ts" }], baseText: () => "a", headText: () => "b", baseLibs: [], intake }).entries[0].reason === "default-edit", false, "places を渡さなければ見ない");
  });

  test("A: core の中は受け口の項目だけ。受け口の外・debt は core-add、基準に core が無ければ added", () => {
    const { rules } = parseIntake(["add src/domains/core/user/cleanupHandlers/*.ts  # r", "debt src/domains/core/mail/templates/**  # r"].join("\n"));
    const add = (/** @type {string} */ path, baseHasCore = true) =>
      judge({ changes: [{ status: "A", path }], baseText: () => null, headText: () => "x", baseLibs: [], baseHasCore, intake: rules }).entries[0];
    assert.equal(add("src/domains/core/user/cleanupHandlers/x.ts").reason, "added");
    const inside = add("src/domains/core/user/hooks/useMine.ts");
    assert.equal(inside.reason, "core-add");
    assert.equal(inside.verdict, "violation");
    assert.equal(add("src/domains/core/mail/templates/x.tsx").reason, "core-add");
    assert.equal(add("src/domains/core/mine/x.ts").reason, "core-add");
    assert.equal(add("src/domains/mine/x.ts").reason, "added");
    assert.equal(add("src/domains/core/mine/x.ts", false).reason, "added");
  });

  test("A: 門番の中は受け口の項目だけ。受け口の外・debt は gate-add、基準に門番が無ければ added", () => {
    const { rules } = parseIntake(["add src/featureGate/rules/*.{ts,tsx}  # r", "add src/featureGate/required/*.{ts,tsx}  # r", "debt src/featureGate/tools/**  # r"].join("\n"));
    const add = (/** @type {string} */ path, baseHasGate = true) =>
      judge({ changes: [{ status: "A", path }], baseText: () => null, headText: () => "x", baseLibs: [], baseHasCore: true, baseHasGate, intake: rules }).entries[0];
    for (const path of ["src/featureGate/rules/mine.ts", "src/featureGate/required/wallet.ts"]) assert.equal(add(path).reason, "added", path);
    const outside = add("src/featureGate/foo.ts");
    assert.equal(outside.reason, "gate-add");
    assert.equal(outside.verdict, "violation");
    assert.equal(add("src/featureGate/tools/server/mine.ts").reason, "gate-add", "debt の行も受け口でない");
    assert.equal(add("src/featureGate/foo.ts", false).reason, "added");
    assert.equal(add("src/featureGateMine/foo.ts").reason, "added", "接頭辞はフォルダの境目で見る");
  });

  test("A: 上流の決まりのファイル .claude/rules/core/ への追加は rules-core-add(受け口の行があっても)、基準に無ければ added", () => {
    const { rules } = parseIntake("add .claude/rules/items/**  # 札");
    const add = (/** @type {string} */ path, baseHasRulesCore = true) =>
      judge({ changes: [{ status: "A", path }], baseText: () => null, headText: () => "x", baseLibs: [], baseHasRulesCore, intake: rules }).entries[0];
    const mine = add(".claude/rules/core/mine.md");
    assert.equal(mine.reason, "rules-core-add");
    assert.equal(mine.verdict, "violation");
    assert.equal(add(".claude/rules/core/mine.md", false).reason, "added");
    assert.equal(add(".claude/rules/items/lib/mine.md").reason, "added", "自分の札は足してよい");
    assert.equal(add(".claude/rules/mine.md").reason, "added", "core の外の自前の決まりは足してよい");
  });

  test("M: self の行(型 5)は自分の版 = 書き換えてよい(reason self)", () => {
    const { rules, errors } = parseIntake("self .claude/rules/project.md  # 概要\nself repo.json  # 名前と段");
    assert.deepEqual(errors, []);
    const entry = judge({ changes: [{ status: "M", path: "repo.json" }], baseText: () => "a", headText: () => "b", baseLibs: [], intake: rules }).entries[0];
    assert.deepEqual([entry.kind, entry.reason, entry.verdict], ["self", "self", "ok"]);
  });

  test("A: 受け口の add / edit の行に当たる追加は上流の単位の中でも inside-unit-add にしない(core/ownership.md: outside a declared place だけ)", () => {
    const { rules } = parseIntake("add src/lib/crud/plugs/hooks/*.ts  # r");
    const one = (/** @type {string} */ path) => judge({ changes: [{ status: "A", path }], baseText: () => null, headText: () => "x", baseLibs: ["crud"], intake: rules }).entries[0];
    assert.equal(one("src/lib/crud/plugs/hooks/mine.ts").reason, "added");
    assert.equal(one("src/lib/crud/extra.ts").reason, "inside-unit-add", "行の外は今どおり");
  });

  test("A: 足しの判定の順は README の通り(unit-clash が default-add より先)", () => {
    const baseFiles = ["src/app/(user)/_layout/Header.default.ts"];
    const places = unitPlaces(baseFiles, () => null);
    const baseUnits = unitIndex(baseFiles);
    const entry = judge({ changes: [{ status: "A", path: "src/app/(user)/_layout/Header.default.tsx" }], baseText: () => null, headText: () => "x", baseLibs: [], intake, places, baseUnits }).entries[0];
    assert.equal(entry.reason, "unit-clash");
  });

  test("add: 足すのは added、基準にあるファイルの書き換えは outside-intake", () => {
    const { rules } = parseIntake("add src/domains/core/user/roles/*.role.json  # r");
    const path = "src/domains/core/user/roles/x.role.json";
    const entry = (/** @type {string} */ status, /** @type {string | null} */ baseText) =>
      judge({ changes: [{ status, path }], baseText: () => baseText, headText: () => "new", baseLibs: [], baseHasCore: true, intake: rules }).entries[0];
    assert.equal(entry("A", null).reason, "added");
    assert.equal(entry("M", "old").reason, "outside-intake");
    assert.equal(entry("M", "old").verdict, "violation");
    assert.equal(entry("D", "old").reason, "deleted");
  });

  test("D・R は受け口の中でも違反", () => {
    assert.equal(run({ status: "D", path: "src/config/app/x.config.ts" }, "x", null).reason, "deleted");
    assert.equal(run({ status: "R100", from: "src/app/a/page.tsx", path: "src/app/_a/page.tsx" }, "x", "x").reason, "renamed");
  });

  test("M: 受け口の中 / 外 / 生成物 / 負債", () => {
    assert.equal(run({ status: "M", path: "src/config/app/x.config.ts" }, "a", "b").reason, "intake");
    assert.equal(run({ status: "M", path: "src/domains/core/user/x.ts" }, "a", "b").reason, "outside-intake");
    assert.equal(run({ status: "M", path: "src/registry/serviceRegistry.ts" }, "a", "b").reason, "generated");
    assert.equal(run({ status: "M", path: "src/domains/core/mail/templates/x.tsx" }, "a", "b").reason, "debt");
  });

  test("M: 受け口の外でも生成器の区画の中だけなら合格", () => {
    const base = ["export const m = [", "  // --- AUTO-GENERATED-START ---", "  // --- AUTO-GENERATED-END ---", "];"].join("\n");
    const head = ["export const m = [", "  // --- AUTO-GENERATED-START ---", "  { a: 1 },", "  // --- AUTO-GENERATED-END ---", "];"].join("\n");
    assert.equal(run({ status: "M", path: "src/other/menu.ts" }, base, head).reason, "generator-region");
  });

  test("M: Next が AGENTS.md に書き足す区画は印の行ごと除く", () => {
    const base = "# AGENTS.md\n- rule\n";
    const head = `${base}\n<!-- BEGIN:nextjs-agent-rules -->\n\n# Next\ntext\n<!-- END:nextjs-agent-rules -->\n`;
    assert.equal(run({ status: "M", path: "AGENTS.md" }, base, head).reason, "generator-region");
    assert.equal(run({ status: "M", path: "AGENTS.md" }, base, head.replace("- rule", "- mine")).reason, "outside-intake");
  });

  test("M: 受け口の外のファイルに fork の区画の印を足しても合格にならない", () => {
    const head = ["x", S, "fork", E].join("\n");
    assert.equal(run({ status: "M", path: "src/domains/core/user/x.ts" }, "x", head).reason, "outside-intake");
  });

  test("M(region): fork の区画の中だけ / 外にも / 印が壊れている", () => {
    const base = ['import a from "a";', S, E, "export const r = [", "  a,", `  ${S}`, `  ${E}`, "];"].join("\n");
    const inside = ['import a from "a";', S, 'import f from "f";', E, "export const r = [", "  a,", `  ${S}`, "  f,", `  ${E}`, "];"].join("\n");
    const outside = inside.replace("  a,", "  a,\n  g,");
    const broken = inside.replace(`  ${E}`, "");
    const path = "src/registry/x.ts";
    assert.equal(run({ status: "M", path }, base, inside).reason, "region");
    assert.equal(run({ status: "M", path }, base, outside).reason, "outside-region");
    assert.equal(run({ status: "M", path }, base, broken).reason, "region-markers");
  });

  test("M(marker): 印より下だけ / 上も", () => {
    const base = ["node_modules/", "a.log", "# fork entries below (upstream never edits below this line)"].join("\n");
    const path = ".gitignore";
    assert.equal(run({ status: "M", path }, base, `${base}\nmine: 2`).reason, "marker");
    assert.equal(run({ status: "M", path }, base, base.replace("a.log", "b.log")).reason, "above-marker");
    assert.equal(run({ status: "M", path }, base, "a.log").reason, "above-marker");
  });

  test("M(append): 追記だけ / 基準を変えた", () => {
    const base = "## upstream\n- src/lib/a — x\n";
    const path = "src/lib/CATALOG.md";
    assert.equal(run({ status: "M", path }, base, `${base}\n## fork\n- src/lib/b — y\n`).reason, "append");
    assert.equal(run({ status: "M", path }, base, base.replace("x", "z")).reason, "not-append");
  });

  test("M(append *.json): 鍵を足すだけ / 上流の鍵を消す・値を変える・配列を変える・読めない = 違反(鍵の道を出す)", () => {
    const base = JSON.stringify({ mcpServers: { playwright: { command: "npx", args: ["@playwright/mcp@latest"] } } }, null, 2);
    const path = ".mcp.json";
    const one = (/** @type {unknown} */ head) => run({ status: "M", path }, base, typeof head === "string" ? head : JSON.stringify(head, null, 2));
    assert.equal(one({ mcpServers: { playwright: { command: "npx", args: ["@playwright/mcp@latest"] }, mine: { type: "http" } } }).reason, "append", "鍵を足す(入れ子)");
    assert.equal(one({ mcpServers: { playwright: { args: ["@playwright/mcp@latest"], command: "npx", env: { X: "1" } } } }).reason, "append", "鍵の順・入れ子の鍵の追加");
    const changed = one({ mcpServers: { playwright: { command: "pnpm", args: ["@playwright/mcp@latest"] } } });
    assert.equal(changed.reason, "json-upstream-key");
    assert.equal(changed.verdict, "violation");
    assert.equal(changed.jsonKey, "mcpServers.playwright.command");
    assert.equal(one({ mcpServers: { playwright: { command: "npx", args: ["@playwright/mcp@latest", "--browser=chromium"] } } }).jsonKey, "mcpServers.playwright.args", "配列は同じであること");
    assert.equal(one({ mcpServers: {} }).jsonKey, "mcpServers.playwright", "上流の鍵を消す");
    assert.equal(one("{ broken").reason, "json-unparsed");
  });

  test("M(append package.json): name と依存 4 欄の上流の依存の版は変えてよい、依存を消す・ほかの値を変えるのは違反(D304)", () => {
    const base = JSON.stringify({ name: "next-starter", scripts: { dev: "next dev" }, dependencies: { next: "16.0.0" }, devDependencies: { eslint: "^9" }, pnpm: { overrides: { sharp: "0.34" } } }, null, 2);
    const path = "package.json";
    const one = (/** @type {Record<string, unknown>} */ head) => run({ status: "M", path }, base, JSON.stringify({ ...JSON.parse(base), ...head }, null, 2));
    assert.equal(one({ name: "acme", dependencies: { next: "16.1.0", vexflow: "^4" }, scripts: { dev: "next dev", mine: "x" } }).reason, "append", "name・依存の版・鍵の追加");
    assert.equal(one({ devDependencies: { eslint: "^10" } }).reason, "append");
    assert.equal(one({ dependencies: {} }).jsonKey, "dependencies.next", "上流の依存を消す");
    assert.equal(one({ scripts: { dev: "next dev --turbo" } }).jsonKey, "scripts.dev");
    assert.equal(one({ pnpm: { overrides: { sharp: "0.35" } } }).jsonKey, "pnpm.overrides.sharp", "pnpm 欄は例外でない");
    assert.equal(run({ status: "M", path: "src/x/package.json" }, base, base.replace("next-starter", "x")).reason, "outside-intake", "直下の package.json だけが受け口");
  });

  test("M(marker): .gitignore の印の行より下だけ", () => {
    const base = "node_modules\n\n# fork entries below (upstream never edits below this line)\n";
    const path = ".gitignore";
    assert.equal(run({ status: "M", path }, base, `${base}.sentry\n`).reason, "marker");
    assert.equal(run({ status: "M", path }, base, `.sentry\n${base}`).reason, "above-marker");
  });

  test("M(append): 基準の最後の行に同じ行で書き足す = not-append、改行の後なら append", () => {
    const path = ".claude/rules/lineage.md";
    for (const base of ["# l\n<!-- end preamble -->\n", "# l\n<!-- end preamble -->"]) {
      const last = "# l\n<!-- end preamble -->";
      assert.equal(run({ status: "M", path }, base, `${last} x\n`).reason, "not-append");
      assert.equal(run({ status: "M", path }, base, `${last}x`).reason, "not-append");
      assert.equal(run({ status: "M", path }, base, `${last}\n## t2\n<!-- end t2 -->\n`).reason, "append");
      assert.equal(run({ status: "M", path }, base, base).reason, "append");
    }
  });

  test("M(append): 実物の src/lib/CATALOG.md に fork の節を改行の後に足す = append", () => {
    const path = "src/lib/CATALOG.md";
    const base = readFileSync(new URL("../CATALOG.md", import.meta.url), "utf8");
    const forked = `${base.replace(/\n+$/, "")}\n\n## fork-x\n- src/lib/mine — 自分のライブラリ\n`;
    assert.equal(run({ status: "M", path }, base, forked).reason, "append");
  });

  test("件数と、すべての reason に verdict がある", () => {
    const result = judge({
      changes: [
        { status: "A", path: "a" },
        { status: "A", path: "b" },
        { status: "D", path: "c" },
      ],
      baseText: () => "x",
      headText: () => null,
      baseLibs: [],
      intake,
    });
    assert.deepEqual(result.counts, { added: 2, deleted: 1 });
    for (const verdict of Object.values(REASONS)) assert.ok(verdict === "ok" || verdict === "violation");
  });
});

describe("一時許可", () => {
  const { rules: intake } = parseIntake(["region src/registry/**/*.ts  # r", "edit src/config/**  # r"].join("\n"));
  const ID = "20261029-120000-core-hook";
  const ID2 = "20261029-130000-another";

  test("置き場は fork-id ごと", () => {
    assert.equal(permitsPath("acme--shop"), ".fork-ownership/acme--shop.permits.txt");
  });

  test("blobId は git hash-object --stdin と同じ", () => {
    for (const text of ["", "a\n", "日本語\nline 2"]) {
      const expected = execFileSync("git", ["hash-object", "--stdin"], { input: text, encoding: "utf8" }).trim();
      assert.equal(blobId(text), expected);
    }
    assert.equal(blobId(null), "-");
  });

  test("指紋は区画の中身を除いて取る(region は fork の区画も、他は生成器の区画だけ)", () => {
    const a = ["x", S, "one", E].join("\n");
    const b = ["x", S, "two", E].join("\n");
    assert.equal(fingerprint(a, "region"), fingerprint(b, "region"));
    assert.notEqual(fingerprint(a, null), fingerprint(b, null));
  });

  test("書式の誤り: 依頼番号なし・番号の形・指紋の形・両方 -・理由なし・重複", () => {
    const fp = "a".repeat(40);
    const text = [
      `src/a.ts upreq: base:${fp} head:${fp}  # r`,
      `src/b.ts upreq:123 base:${fp} head:${fp}  # r`,
      `src/c.ts upreq:${ID} base:xyz head:${fp}  # r`,
      `src/d.ts upreq:${ID} base:- head:-  # r`,
      `src/e.ts upreq:${ID} base:${fp} head:${fp}`,
      `src/f.ts upreq:${ID} base:${fp} head:${fp}  # r`,
      `src/f.ts upreq:${ID} base:${fp} head:${fp}  # r`,
    ].join("\n");
    const { permits, errors } = parsePermits(text);
    assert.deepEqual([...new Set(errors.map((error) => error.line))], [1, 2, 3, 4, 5, 7]);
    assert.deepEqual(permits.map((permit) => permit.path), ["src/f.ts"]);
  });

  const BASE = "export const a = 1;\n";
  const HEAD = "export const a = 2;\n";
  const PATH = "src/domains/core/user/x.ts";
  /** @type {{ base: Record<string, string>, head: Record<string, string> }} */
  const texts = { base: { [PATH]: BASE }, head: { [PATH]: HEAD } };

  /**
   * @param {{ permitText: string, entries: OwnershipEntry[], resolved?: string[], base?: Record<string, string>, head?: Record<string, string> }} input
   */
  const run = ({ permitText, entries, resolved = [], base = texts.base, head = texts.head }) => {
    const { permits, errors } = parsePermits(permitText);
    assert.deepEqual(errors, []);
    return checkPermits({
      entries,
      permits,
      baseText: (path) => base[path] ?? null,
      headText: (path) => head[path] ?? null,
      intake,
      resolvedUpreqs: resolved,
    });
  };
  const violation = { status: "M", path: PATH, kind: null, reason: "outside-intake", verdict: "violation" };
  const line = (/** @type {string} */ path, /** @type {string} */ upreqs, /** @type {string} */ baseFp, /** @type {string} */ headFp) => `${path} upreq:${upreqs} base:${baseFp} head:${headFp}  # r`;

  test("有効な許可は違反を合格(permitted)にする / 許可の無い違反はそのまま", () => {
    const valid = run({ permitText: line(PATH, ID, blobId(BASE), blobId(HEAD)), entries: [violation] });
    assert.equal(valid.entries[0].permit, "valid");
    assert.equal(valid.entries[0].verdict, "permitted");
    const none = run({ permitText: "", entries: [violation] });
    assert.equal(none.entries[0].permit, "none");
    assert.equal(none.entries[0].verdict, "violation");
  });

  test("fork 側が変わった = 許可し直し / 基準側が変わった = 失効 / 全番号の解決 = 失効(一部だけなら有効)", () => {
    const refresh = run({ permitText: line(PATH, ID, blobId(BASE), blobId("old")), entries: [violation] });
    assert.equal(refresh.entries[0].permit, "refresh");
    const expiredBase = run({ permitText: line(PATH, ID, blobId("older base"), blobId(HEAD)), entries: [violation] });
    assert.equal(expiredBase.entries[0].permit, "expired-base");
    const resolved = run({ permitText: line(PATH, `${ID},${ID2}`, blobId(BASE), blobId(HEAD)), entries: [violation], resolved: [ID, ID2] });
    assert.equal(resolved.entries[0].permit, "expired-resolved");
    const partly = run({ permitText: line(PATH, `${ID},${ID2}`, blobId(BASE), blobId(HEAD)), entries: [violation], resolved: [ID] });
    assert.equal(partly.entries[0].permit, "valid");
    for (const result of [refresh, expiredBase, resolved]) assert.equal(result.entries[0].verdict, "violation");
  });

  test("D と R の許可は head:-、R は移動元のパスに書く。祖先 lib への追加は base:-", () => {
    const deleted = { status: "D", path: PATH, kind: null, reason: "deleted", verdict: "violation" };
    assert.equal(run({ permitText: line(PATH, ID, blobId(BASE), "-"), entries: [deleted] }).entries[0].permit, "valid");
    const renamed = { status: "R", from: PATH, path: "src/domains/core/user/_x.ts", kind: null, reason: "renamed", verdict: "violation" };
    assert.equal(run({ permitText: line(PATH, ID, blobId(BASE), "-"), entries: [renamed] }).entries[0].permit, "valid");
    const libPath = "src/lib/crud/extra.ts";
    const added = { status: "A", path: libPath, kind: null, reason: "inside-unit-add", verdict: "violation" };
    const result = run({ permitText: line(libPath, ID, "-", blobId("x")), entries: [added], head: { [libPath]: "x" } });
    assert.equal(result.entries[0].permit, "valid");
  });

  test("残骸: 基準と同じに戻った行 / 違反の無いファイルの行", () => {
    const cfg = "src/config/app/x.config.ts";
    const result = run({
      permitText: [line(PATH, ID, blobId(BASE), blobId(HEAD)), line(cfg, ID, blobId("a"), blobId("b"))].join("\n"),
      entries: [{ status: "M", path: cfg, kind: "edit", reason: "intake", verdict: "ok" }],
      head: { [PATH]: BASE, [cfg]: "b" },
      base: { [PATH]: BASE, [cfg]: "a" },
    });
    assert.deepEqual(
      result.leftovers.map(({ path, reason }) => [path, reason]),
      [
        [PATH, "same-as-base"],
        [cfg, "unused"],
      ],
    );
  });

  test("region の許可は fork の区画を除いた指紋で照合する(区画の中の追記で許可し直しにならない)", () => {
    const path = "src/registry/x.ts";
    const base = ["export const r = [", "  a,", `  ${S}`, `  ${E}`, "];"].join("\n");
    const head = ["export const r = [", "  a2,", `  ${S}`, "  f,", `  ${E}`, "];"].join("\n");
    const moreForkEntries = head.replace("  f,", "  f,\n  g,");
    const entry = { status: "M", path, kind: "region", reason: "outside-region", verdict: "violation" };
    const permitText = line(path, ID, fingerprint(base, "region"), fingerprint(head, "region"));
    const result = run({ permitText, entries: [entry], base: { [path]: base }, head: { [path]: moreForkEntries } });
    assert.equal(result.entries[0].permit, "valid");
  });
});
