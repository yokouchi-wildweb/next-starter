// 1 ドメインの生成: 読む（context）→ 検査（checks）→ 作る（plan）→ 登録表の事前検査 → 書く（apply）→ serviceRegistry を作り直す。
// 主と従属の組（pairs.mjs、従属は主のドメインの中の登録）に属する登録は組の全員を「従属 → 主」の順に生成する（generateWithPairs）。
// 対話（-i の生成方法の選択・上書き確認）は cli/generate.mjs。ここは対話の有無によらず同じ

import path from "node:path";
import { preflightIssues, preflightWarnings } from "../checks/index.mjs";
import { profileDeclarationIssues, profileDeclarationWarnings } from "../checks/profile.mjs";
import { loadRoleConfigs } from "../domain/roles.mjs";
import { withProfileOverride } from "../domain/declarationOf.mjs";
import { readRegisteredFormInputs } from "../domain/formInputNames.mjs";
import { createDomainContext } from "../domain/context.mjs";
import { DISTRICT_MAP_FILE, toJsonl } from "../../../../src/lib/districtMap/index.mjs";
import { readDistrictMapAt } from "../../../../src/lib/districtMap/node.mjs";
import { file } from "../render/output.mjs";
import { JUNCTION_CATEGORIES, PROFILE_CATEGORIES, generateTargets, isHandManaged, narrowGenerateTargets } from "../spec/categories.mjs";
import { isProfileDeclaration } from "../../../../src/lib/domain/node.mjs";
import { applyOutputs } from "./apply.mjs";
import { reportDryRun, summarizeDryRun } from "./dryRun.mjs";
import { assertPairs, collectionChildrenOf, groupOf, pairSummary, printPairNotices, resolvePairs } from "./pairs.mjs";
import { planDomain } from "./plan.mjs";
import { precheckServiceRegistry, regenerateServiceRegistry } from "./serviceRegistry.mjs";

/** core のドメインは生成物の import（@/domains/<camel>/...）に tsconfig.json の paths の別名が要る。無ければエラー文 */
function coreAliasIssue(workspace, ctx) {
  if (ctx.kind !== "core") return null;
  const tsconfig = path.join(workspace.rootDir, "tsconfig.json");
  // 別名はドメインのフォルダの名前(登録名でない: 主でない登録もドメインのフォルダの中に書く)
  const folder = ctx.folder ?? ctx.camel;
  const alias = `"@/domains/${folder}/*"`;
  if (workspace.exists(tsconfig) && workspace.readText(tsconfig).includes(alias)) return null;
  return (
    `[${ctx.camel}] core のドメインの生成物は @/domains/${folder}/... で import します。` +
    `tsconfig.json の compilerOptions.paths に ${alias}: ["./src/domains/core/${folder}/*"] を足してください（生成器は tsconfig.json を書きません）`
  );
}

/**
 * 主の登録の entity.json を読み、生成前の検査を通す。フォルダ名のずれ・廃止した型・Firestore のメディア列などは何も書く前に止める。
 * 語彙のずれ（綴り違い・古いキー・その DB に無い型）は警告して続ける。
 * 手で管理（generate: false）のドメインは検査もしない（生成器を一切通さない。configTargets が何も書かないことを 1 行出す）
 * @returns {import("../domain/context.mjs").DomainContext}
 */
export function loadDomainForGenerate(workspace, domainInput, io = console, overrides = {}) {
  const input = (domainInput || "").trim();
  if (!input) {
    throw new Error("ドメイン名を指定してください。");
  }
  // overrides.config = この実行で書き出す従属の登録の entity.json の中身（まだディスクに無い）
  const ctx = createDomainContext(workspace, input, overrides);
  if (!ctx.config) {
    throw new Error(`設定ファイルが見つかりません: ${ctx.configPath}`);
  }
  if (isHandManaged(ctx.config)) return ctx;
  // プロフィールの登録(D376)は隣の上書き entity.override.ts(tags・searchFields・audit)を重ねた宣言で検査し、生成する
  const overrideProblems = [];
  if (isProfileDeclaration(ctx.config)) {
    const overridePath = path.join(ctx.dir, "entities", ctx.camel, "entity.override.ts");
    const merged = withProfileOverride(ctx.config, workspace.exists(overridePath) ? workspace.readText(overridePath) : null);
    ctx.config = merged.config;
    overrideProblems.push(...merged.problems.map((problem) => `[${ctx.camel}] entity.override.ts: ${problem}`));
  }
  const registeredInputs = readRegisteredFormInputs(workspace);
  const profile = isProfileDeclaration(ctx.config) ? { domain: ctx.folder, registration: ctx.camel, config: ctx.config, roles: loadRoleConfigs(workspace), registeredInputs } : null;
  const profileIssues = profile ? profileDeclarationIssues(profile).map((issue) => `[${ctx.camel}] ${issue}`) : [];
  const issues = [...overrideProblems, ...preflightIssues(ctx, registeredInputs), ...profileIssues, coreAliasIssue(workspace, ctx)].filter(Boolean);
  if (issues.length > 0) throw new Error(issues.join("\n"));
  for (const warning of preflightWarnings(ctx, registeredInputs)) io.warn(warning);
  if (profile) for (const warning of profileDeclarationWarnings(profile)) io.warn(`[${ctx.camel}] ${warning}`);
  return ctx;
}

/**
 * 生成カテゴリを `--only` で絞り、絞られて生成しないカテゴリを知らせる
 * @param {Record<string, boolean>} gen generateTargets または手動選択
 * @param {string[] | null} only
 * @param {{ junction?: boolean }} [options] junction = 多対多の結びの登録(手動選択でも表のファイルだけ、D354)。
 *   プロフィールの登録(鍵 profile、D376)は宣言から決まり、手動選択でも表の一式とサービスの土台だけ
 */
export function narrowTargets(ctx, gen, only, io = console, { junction = false } = {}) {
  if (isHandManaged(ctx.config)) {
    io.log(`[${ctx.camel}] generate: false（手で管理）のため何も書きません（作り直すときは generate を true に戻す）`);
    return generateTargets(ctx.config);
  }
  const allowed = isProfileDeclaration(ctx.config) ? PROFILE_CATEGORIES : junction ? JUNCTION_CATEGORIES : null;
  const limited = allowed ? Object.fromEntries(Object.entries(gen).map(([category, on]) => [category, on && allowed.includes(category)])) : gen;
  const { gen: narrowed, skipped } = narrowGenerateTargets(limited, only ?? null);
  if (skipped.length > 0) {
    io.log(`[${ctx.camel}] このドメインでは生成しないカテゴリのためスキップ: ${skipped.join(", ")}`);
  }
  return narrowed;
}

/**
 * 登録の entity.json の generate（と集まりの従属か）で決まるカテゴリを `--only` で絞る。generate: false は --only でも何も生成しない
 * @param {import("./pairs.mjs").PairIndex} pairs
 */
export function configTargets(ctx, pairs, only, io = console) {
  const junction = pairs.junctions?.has(ctx.camel) ?? false;
  return narrowTargets(ctx, generateTargets(ctx.config, { child: pairs.ownerOf.has(ctx.camel), junction, profile: isProfileDeclaration(ctx.config) }), only, io, { junction });
}

/**
 * 地区の地図(src/registry/district-map.jsonl)を今の木に合わせて書き直し、変わったら知らせる(pnpm generate domain の書き込みの最後と削除の後)。
 * 地図に問題があれば書かずに知らせるだけ(止めるのは pnpm check district-map)。地図の中身: src/lib/districtMap/README.md
 */
export function refreshDistrictMap(workspace, io = console) {
  const { districts, problems } = readDistrictMapAt(workspace.rootDir);
  if (problems.length > 0) {
    io.warn([`! ${DISTRICT_MAP_FILE} を作り直せない(pnpm check district-map で確かめて直す):`, ...problems.map((p) => `  - ${p}`)].join("\n"));
    return false;
  }
  const text = toJsonl(districts);
  if (workspace.readDistrictMap() === text) return false;
  applyOutputs([file(workspace.districtMapPath, text, { label: `✓ ${DISTRICT_MAP_FILE} を書き直しました` })], io);
  return true;
}

/**
 * @param {import("../domain/context.mjs").DomainContext} ctx
 * @param {import("../domain/workspace.mjs").Workspace} workspace
 * @param {Record<string, boolean>} gen 生成するカテゴリ
 * @param {{ deferServiceRegistry?: boolean, dryRun?: boolean, io?: { log: Function, warn: Function } }} [options]
 *   deferServiceRegistry = 一括生成が全ドメインのサービスを書いた後に serviceRegistry.ts を 1 回だけ作り直す
 *   （ドメインごとに作り直すと、まだサービスのファイルの無い他のドメインで検査が止まるため）
 *   dryRun = 書かずに、書くはずのファイルと動作（作成 / 上書き / 変更なし / 保持 / 移行）を一覧する
 * @returns {{ registry: boolean }} registry カテゴリを生成したか
 */
export function generateDomain(ctx, workspace, gen, { deferServiceRegistry = false, dryRun = false, io = console } = {}) {
  const outputs = planDomain(ctx, workspace, gen);
  if (dryRun) {
    const counts = reportDryRun(outputs, workspace, io);
    io.log(`[dry-run] ${ctx.camel}: ${summarizeDryRun(counts) || "書くものなし"}${gen.registry ? "（serviceRegistry.ts は実行時に作り直す）" : ""}`);
    return { registry: Boolean(gen.registry) };
  }
  // 登録表が作れない状態（登録名・表の重なり・他ドメインのサービスのファイル欠け）なら、何も書かずに止める
  if (gen.registry && !deferServiceRegistry) {
    precheckServiceRegistry(workspace, outputs, { errorPrefix: "✗ " });
  }
  applyOutputs(outputs, io);
  if (gen.registry && !deferServiceRegistry) {
    regenerateServiceRegistry(workspace, { errorPrefix: "✗ " });
  }
  if (!deferServiceRegistry) refreshDistrictMap(workspace, io);
  if (gen.registry && !deferServiceRegistry) io.log("src/registry の一覧は pnpm generate registry で作り直してください");
  return { registry: Boolean(gen.registry) };
}

/**
 * 1 ドメインの pnpm generate domain。組に属さなければ generateDomain と同じ。組なら全員を plan してから登録表の事前検査をまとめて行い、
 * 従属 → 主の順に書き、serviceRegistry.ts を最後に 1 回作り直して一覧を出す。
 * 対象の生成カテゴリ（gen）は対象だけに使い、組の他の員は自分の generate で決まるカテゴリを --only で絞ったもの
 * @param {{ only?: string[] | null, dryRun?: boolean, io?: { log: Function, warn: Function }, pairs?: import("./pairs.mjs").PairIndex }} [options]
 *   pairs = 解いた組（対話の確認の前に組の誤りを出すため、呼び出し側が先に解いて渡してよい）
 */
export function generateWithPairs(ctx, workspace, gen, { only = null, dryRun = false, io = console, pairs = resolvePairs(workspace) } = {}) {
  const group = groupOf(pairs, ctx.camel);
  assertPairs(pairs, group);
  if (group.length === 1) return generateDomain(ctx, workspace, gen, { dryRun, io });
  printPairNotices(pairs, group, io);

  const members = group.map((registration) => {
    if (registration === ctx.camel) return { ctx, gen };
    const domain = pairs.domainOf.get(registration) ?? ctx.folder;
    const pendingConfig = pairs.pending.get(registration);
    const overrides = registration === domain ? {} : { registration, firstUnit: false, ...(pendingConfig ? { config: pendingConfig } : {}) };
    const memberCtx = loadDomainForGenerate(workspace, domain, io, overrides);
    return { ctx: memberCtx, gen: configTargets(memberCtx, pairs, only, io) };
  });
  // 主の生成物（Fields）が従属の file を読む
  for (const member of members) member.ctx.collectionChildren = collectionChildrenOf(workspace, pairs, member.ctx.camel);
  const plans = members.map((member) => ({ ...member, outputs: planDomain(member.ctx, workspace, member.gen) }));
  const registry = plans.some((plan) => plan.gen.registry);
  if (registry && !dryRun) {
    precheckServiceRegistry(workspace, plans.flatMap((plan) => plan.outputs), { errorPrefix: "✗ " });
  }
  for (const plan of plans) {
    io.log(`\n[${plan.ctx.camel}] の生成を開始します。`);
    if (dryRun) {
      const counts = reportDryRun(plan.outputs, workspace, io);
      io.log(`[dry-run] ${plan.ctx.camel}: ${summarizeDryRun(counts) || "書くものなし"}`);
    } else {
      applyOutputs(plan.outputs, io);
    }
  }
  if (registry && !dryRun) regenerateServiceRegistry(workspace, { errorPrefix: "✗ " });
  if (!dryRun) refreshDistrictMap(workspace, io);
  if (registry && !dryRun) io.log("src/registry の一覧は pnpm generate registry で作り直してください");
  io.log("");
  for (const line of pairSummary(workspace, pairs, group, { registry, dryRun })) io.log(line);
  return { registry };
}
