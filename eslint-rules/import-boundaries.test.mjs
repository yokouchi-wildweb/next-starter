// eslint-rules/import-boundaries.test.mjs
// 層の境目の import の検査(route-factory-via-wiring・page-guard-via-wiring・cron-route-via-wiring・domains-index-no-server-reexport・lib-no-registry・feature-gate-entries・radix-unified・ui-libs-in-primitives ほか)の契約テスト。実行: pnpm test eslint-rules/import-boundaries.test.mjs (node:test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { ESLint, RuleTester } from "eslint";

import plugin, {
  classifyFeatureGateImport,
  classifyDomainsIndexReexport,
  classifyLibRegistryImport,
  classifyAxiosImport,
  classifyCronFactoryImport,
  classifyMailSendImport,
  classifyPageGuardImport,
  classifyRouteFactoryImport,
  closablePatternOf,
  isClientCodeFile,
  isDbWriteGuardedFile,
  isToolFile,
  readClosablePatterns,
  isUiLibSource,
  libsReachingShelf,
  valueSpecifiersOfText,
} from "./import-boundaries.mjs";
import { resolveImport } from "./resolve-import.mjs";
import { readForkIdentity } from "../src/lib/forkOwnership/node.mjs";

const tsParser = createRequire(import.meta.resolve("eslint-config-next"))("@typescript-eslint/parser");
const repoRoot = path.resolve(import.meta.dirname, "..");
const at = (rel) => path.join(repoRoot, rel);

test("resolveImport: エイリアス・core の別名・相対・baseUrl を同じ実パスに解き、パッケージは null", () => {
  const route = at("src/app/api/foo/route.ts");
  assert.equal(resolveImport("@/lib/routeFactory", route, repoRoot), "src/lib/routeFactory");
  assert.equal(resolveImport("@/lib/routeFactory/createApiRoute", route, repoRoot), "src/lib/routeFactory/createApiRoute");
  assert.equal(resolveImport("src/lib/routeFactory", route, repoRoot), "src/lib/routeFactory");
  assert.equal(resolveImport("../../../lib/routeFactory", route, repoRoot), "src/lib/routeFactory");
  assert.equal(resolveImport("@/domains/auth/entities/session", route, repoRoot), "src/domains/core/auth/entities/session");
  assert.equal(resolveImport("next/server", route, repoRoot), null);
});

test("classify: routeFactory の値 import は wiring と routeFactory 自身だけ、型は誰でも", () => {
  assert.equal(classifyRouteFactoryImport("src/app/api/foo/route.ts", "src/lib/routeFactory", false), "routeFactory");
  assert.equal(classifyRouteFactoryImport("src/domains/x/services/server/a.ts", "src/lib/routeFactory/enforceAccess", false), "routeFactory");
  assert.equal(classifyRouteFactoryImport("src/app/api/foo/route.ts", "src/lib/routeFactory", true), null);
  assert.equal(classifyRouteFactoryImport("src/wiring/apiRoute.ts", "src/lib/routeFactory", false), null);
  assert.equal(classifyRouteFactoryImport("src/wiring/apiRoute.acme.ts", "src/lib/routeFactory", false), null);
  assert.equal(classifyRouteFactoryImport("src/lib/routeFactory/index.ts", "src/lib/routeFactory/createApiRoute", false), null);
  assert.equal(classifyRouteFactoryImport("src/app/api/foo/route.ts", "src/lib/crud", false), null, "createCrudService は対象外");
  assert.equal(classifyRouteFactoryImport("src/app/api/cron/x/route.ts", "src/lib/cron", false), null, "lib/cron は対象外");
});

test("classify: lib → registry は値も型も禁止(例外の一覧は無い)", () => {
  assert.equal(classifyLibRegistryImport("src/lib/a/index.ts", "src/registry/fooRegistry"), "libRegistry");
  assert.equal(classifyLibRegistryImport("src/domains/x/a.ts", "src/registry/fooRegistry"), null, "lib の外は対象外");
  assert.equal(classifyLibRegistryImport("src/lib/b/index.ts", "src/lib/domain"), null);
});

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: "module", parser: tsParser },
});

test("rule route-factory-via-wiring: エイリアス・相対・baseUrl・サブパス・dynamic import を止め、型と wiring は通す", () => {
  const route = at("src/app/api/foo/route.ts");
  ruleTester.run("route-factory-via-wiring", plugin.rules["route-factory-via-wiring"], {
    valid: [
      { code: `import { createApiRoute } from "@/wiring/apiRoute";`, filename: route },
      { code: `import type { RouteAccess } from "@/lib/routeFactory";`, filename: route },
      { code: `import { type RouteAccess } from "@/lib/routeFactory";`, filename: route },
      { code: `import { createRouteFactories } from "@/lib/routeFactory";`, filename: at("src/wiring/apiRoute.ts") },
      { code: `import { createRouteFactories } from "@/lib/routeFactory";`, filename: at("src/wiring/apiRoute.acme.ts") },
      { code: `import { makeRouteCore } from "./createApiRoute";`, filename: at("src/lib/routeFactory/createRouteFactories.ts") },
    ],
    invalid: [
      { code: `import { createRouteFactories } from "@/lib/routeFactory";`, filename: route, errors: [{ messageId: "routeFactory" }] },
      { code: `import { ownerWhere } from "src/lib/routeFactory";`, filename: route, errors: [{ messageId: "routeFactory" }] },
      { code: `import { x } from "../../../lib/routeFactory/enforceAccess";`, filename: route, errors: [{ messageId: "routeFactory" }] },
      { code: `const m = await import("@/lib/routeFactory");`, filename: route, errors: [{ messageId: "routeFactory" }] },
      { code: `export { ownerWhere } from "@/lib/routeFactory";`, filename: at("src/domains/x/index.ts"), errors: [{ messageId: "routeFactory" }] },
    ],
  });
});

test("rule lib-no-registry: 値も型も止める", () => {
  ruleTester.run("lib-no-registry", plugin.rules["lib-no-registry"], {
    valid: [
      { code: `import { x } from "@/lib/domain";`, filename: at("src/lib/foo/index.ts") },
    ],
    invalid: [
      { code: `import { serviceRegistry } from "@/registry/serviceRegistry";`, filename: at("src/lib/foo/index.ts"), errors: [{ messageId: "libRegistry" }] },
      { code: `import type { PairedDeviceKind } from "@/registry/pairedDeviceKindRegistry";`, filename: at("src/lib/foo/index.ts"), errors: [{ messageId: "libRegistry" }] },
      { code: `import { x } from "../../registry/fooRegistry";`, filename: at("src/lib/foo/index.ts"), errors: [{ messageId: "libRegistry" }] },
      { code: `import { domainConfigMap } from "@/registry/domainConfigRegistry";`, filename: at("src/lib/domain/definition/createDomainConfigLookup.ts"), errors: [{ messageId: "libRegistry" }] },
    ],
  });
});

test("rule district-no-domains(D22・注文 38): ゲートの無い地区と proxy.ts・instrumentation.ts は値も型も止める。生成物・テスト・__tests__/・地区の外は通す", () => {
  ruleTester.run("district-no-domains", plugin.rules["district-no-domains"], {
    valid: [
      { code: `import { x } from "@/lib/domain";`, filename: at("src/lib/foo/index.ts") },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/domains/core/auth/x.ts") },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/app/admin/(protected)/_layout/Sidebar/x.tsx") },
      { code: `// 生成物・編集不可: pnpm generate extensions が x から生成する\nimport { plug } from "@/domains/core/auth/plugs/x";`, filename: at("src/wiring/routeFactory.ts") },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/featureGate/checks/__tests__/helper.tsx") },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/wiring/x.test.mts") },
    ],
    invalid: [
      { code: `import { x } from "@/domains/core/auth/services/server/foo";`, filename: at("src/lib/foo/index.ts"), errors: [{ messageId: "districtDomains" }] },
      { code: `import type { X } from "@/domains/core/user/types";`, filename: at("src/lib/foo/index.ts"), errors: [{ messageId: "districtDomains" }] },
      { code: `import { x } from "../../domains/sample/entities";`, filename: at("src/lib/foo/index.ts"), errors: [{ messageId: "districtDomains" }] },
      { code: `const m = await import("@/domains/sample/entities");`, filename: at("src/lib/foo/index.ts"), errors: [{ messageId: "districtDomains" }] },
      { code: `import type { X } from "@/domains/core/user/types";`, filename: at("src/wiring/x.ts"), errors: [{ messageId: "districtDomains" }] },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/proxies/x.ts"), errors: [{ messageId: "districtDomains" }] },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/featureGate/x.ts"), errors: [{ messageId: "districtDomains" }] },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/registry/x.ts"), errors: [{ messageId: "districtDomains" }] },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/app/_layout/x.tsx"), errors: [{ messageId: "districtDomains" }] },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/app/admin/_layout/x.tsx"), errors: [{ messageId: "districtDomains" }] },
      { code: `import { x } from "@/domains/core/user/types";`, filename: at("src/proxy.ts"), errors: [{ messageId: "districtDomains" }] },
      { code: `export { x } from "@/domains/core/user/types";`, filename: at("src/instrumentation.ts"), errors: [{ messageId: "districtDomains" }] },
    ],
  });
});

test("rule points-entry(D33・注文 38): 項目は約束の型を持ち主の points から読む。枠・proxies の値は読まない。points.ts は型だけ", () => {
  const item = at("src/domains/core/demo/plugs/proxyHandlers/x.ts");
  ruleTester.run("points-entry", plugin.rules["points-entry"], {
    valid: [
      { code: `import type { ProxyHandler } from "@/proxies/points";`, filename: item },
      { code: `import type { RouteUserPlug } from "@/lib/routeFactory/points";`, filename: at("src/domains/core/auth/plugs/routeFactoryUser/x.ts") },
      { code: `import { gate } from "@/featureGate";`, filename: item },
      { code: `import { MAIL_THEME_COLORS } from "@/lib/mail";`, filename: at("src/domains/core/messaging/plugs/messagingLayouts/x.tsx") },
      { code: `import type { ProxyHandler } from "@/proxies/types";`, filename: at("src/domains/core/demo/services/x.ts") },
      { code: `export type { ProxyHandler } from "./types";\nimport type { X } from "./x";`, filename: at("src/proxies/points.ts") },
    ],
    invalid: [
      { code: `import type { ProxyHandler } from "@/proxies/types";`, filename: item, errors: [{ messageId: "viaPoints" }] },
      { code: `import type { RouteUserPlug } from "@/lib/routeFactory";`, filename: at("src/domains/core/auth/plugs/routeFactoryUser/x.ts"), errors: [{ messageId: "viaPoints" }] },
      { code: `import { createProxyChain } from "@/proxies";`, filename: item, errors: [{ messageId: "frameValue" }] },
      { code: `import { FrameParts } from "@/app/_layout/FrameParts";`, filename: at("src/domains/core/messaging/plugs/userOverlays/x.tsx"), errors: [{ messageId: "frameValue" }] },
      { code: `export const x = 1;`, filename: at("src/proxies/points.ts"), errors: [{ messageId: "pointsTypeOnly" }] },
    ],
  });
});

test("isClientCodeFile: use client と場所で決め、差し替えの server の Screen・loader とテストは外す", () => {
  const client = '// コメント\n\n"use client";\n';
  assert.equal(isClientCodeFile("src/domains/x/lib/a.ts", client), true);
  assert.equal(isClientCodeFile("src/app/a/_screen/AScreen.tsx", client), true);
  assert.equal(isClientCodeFile("src/domains/x/components/A.tsx", ""), true);
  assert.equal(isClientCodeFile("src/domains/x/hooks/useA.ts", ""), true);
  assert.equal(isClientCodeFile("src/app/a/_components/Part.tsx", ""), true);
  assert.equal(isClientCodeFile("src/domains/x/components/AScreen.tsx", ""), true, "components/ に例外なし");
  assert.equal(isClientCodeFile("src/domains/x/components/loader.ts", ""), true, "components/ に例外なし");
  assert.equal(isClientCodeFile("src/app/(user)/a/_components/AScreen.tsx", client), true, "use client があれば Screen でも");
  assert.equal(isClientCodeFile("src/app/a/_components/AScreen.tsx", ""), false);
  assert.equal(isClientCodeFile("src/app/admin/(protected)/users/general/_components/loader.ts", ""), false);
  assert.equal(isClientCodeFile("src/app/a/_screen/loader.ts", ""), false);
  assert.equal(isClientCodeFile("src/domains/x/services/server/a.ts", ""), false);
  assert.equal(isClientCodeFile("src/components/Form/a.test.ts", ""), false);
  assert.equal(isClientCodeFile("scripts/components/a.ts", ""), false);
  assert.equal(isClientCodeFile("src/domains/x/a.ts", '// "use client"\nconst a = 1;\n'), false, "コメントの中は数えない");
});

test("rule client-no-domain-json: import・型・import()・export from を止め、server は通す", () => {
  const part = at("src/domains/x/components/A.tsx");
  const json = "@/domains/x/domain.json";
  ruleTester.run("client-no-domain-json", plugin.rules["client-no-domain-json"], {
    valid: [
      { code: `import { domainDisplay } from "@/domains/x/entities/display";`, filename: part },
      { code: `import c from "${json}";`, filename: at("src/domains/x/services/server/xBase.ts") },
      { code: `import c from "${json}";`, filename: at("src/app/admin/samples/new/_screen/loader.ts") },
      { code: `import c from "${json}";`, filename: at("src/app/admin/(protected)/users/general/_components/loader.ts") },
      { code: `import c from "${json}";`, filename: at("src/app/admin/x/_components/XScreen.tsx") },
      { code: `import c from "${json}";`, filename: at("src/domains/x/components/A.test.ts") },
    ],
    invalid: [
      { code: `import c from "${json}";`, filename: part, errors: [{ messageId: "clientDomainJson" }] },
      { code: `import type c from "${json}";`, filename: part, errors: [{ messageId: "clientDomainJson" }] },
      { code: `import c from "../domain.json";`, filename: part, errors: [{ messageId: "clientDomainJson" }] },
      { code: `import c from "@/domains/user/domain.json";`, filename: at("src/domains/x/hooks/useA.ts"), errors: [{ messageId: "clientDomainJson" }] },
      { code: `import c from "@/domains/user/entities/user/entity.json";`, filename: at("src/domains/x/hooks/useA.ts"), errors: [{ messageId: "clientDomainJson" }] },
      { code: `const c = await import("${json}");`, filename: part, errors: [{ messageId: "clientDomainJson" }] },
      { code: `export { default } from "${json}";`, filename: part, errors: [{ messageId: "clientDomainJson" }] },
      { code: `"use client";\nimport c from "${json}";`, filename: at("src/app/a/_screen/Part.tsx"), errors: [{ messageId: "clientDomainJson" }] },
      { code: `"use client";\nimport c from "${json}";`, filename: at("src/app/a/_components/AScreen.tsx"), errors: [{ messageId: "clientDomainJson" }] },
      { code: `import c from "${json}";`, filename: at("src/app/a/_components/Part.tsx"), errors: [{ messageId: "clientDomainJson" }] },
    ],
  });
});

// eslint.config.mjs の当て方(全 Tier error・lib のテストは lib-no-registry の対象外)を実ファイルパスで確かめる
const lintAt = async (filePath, code) => {
  const eslint = new ESLint({ cwd: repoRoot, overrideConfigFile: path.join(repoRoot, "eslint.config.mjs") });
  const [result] = await eslint.lintText(code, { filePath: at(filePath) });
  return result.messages.filter((m) => m.ruleId?.startsWith("import-boundaries/")).map((m) => `${m.ruleId}:${m.severity}`);
};

test("config: route・features・scripts で routeFactory の値 import は error、lib の registry import は error(テストは対象外)", async () => {
  const RF = `import { createRouteFactories } from "@/lib/routeFactory";\nexport const x = createRouteFactories;\n`;
  const REG = `import { serviceRegistry } from "@/registry/serviceRegistry";\nexport const x = serviceRegistry;\n`;
  assert.deepEqual(await lintAt("src/app/api/foo/route.ts", RF), ["import-boundaries/route-factory-via-wiring:2"]);
  assert.deepEqual(await lintAt("src/domains/sample/services/server/foo.ts", RF), ["import-boundaries/route-factory-via-wiring:2"]);
  assert.deepEqual(await lintAt("scripts/foo/run.ts", RF), ["import-boundaries/route-factory-via-wiring:2"]);
  assert.deepEqual(await lintAt("src/wiring/apiRoute.acme.ts", RF), []);
  assert.deepEqual(await lintAt("src/lib/foo/index.ts", REG), ["import-boundaries/lib-no-registry:2"]);
  assert.deepEqual(await lintAt("src/lib/foo/foo.test.mjs", REG), []);
  const FEAT = `import type { X } from "@/domains/core/user/types";\nexport type Y = X;\n`;
  assert.deepEqual(await lintAt("src/lib/foo/index.ts", FEAT), ["import-boundaries/district-no-domains:2"]);
  assert.deepEqual(await lintAt("src/lib/foo/foo.test.mjs", FEAT), []);
  assert.deepEqual(await lintAt("src/domains/sample/services/server/foo.ts", REG), []);
});

test("classify: pageGuard の値 import は wiring と pageGuard 自身だけ、型は誰でも(L1.18)", () => {
  assert.equal(classifyPageGuardImport("src/app/guard.ts", "src/lib/pageGuard", false), "pageGuard");
  assert.equal(classifyPageGuardImport("src/domains/core/auth/plugs/pageGuardUser/session.default.ts", "src/lib/pageGuard", false), "pageGuard");
  assert.equal(classifyPageGuardImport("src/domains/core/auth/plugs/pageGuardUser/session.default.ts", "src/lib/pageGuard", true), null);
  assert.equal(classifyPageGuardImport("src/wiring/pageGuard.ts", "src/lib/pageGuard", false), null);
  assert.equal(classifyPageGuardImport("src/wiring/pageGuard.acme.ts", "src/lib/pageGuard", false), null);
  assert.equal(classifyPageGuardImport("src/lib/pageGuard/index.ts", "src/lib/pageGuard/createPageGuard", false), null);
});

test("classify: features の index.ts は services/server を値で再 export しない(D73 K5)", () => {
  const server = "src/domains/core/user/services/server/userService";
  assert.equal(classifyDomainsIndexReexport("src/domains/core/user/index.ts", server, false, true), "serverReexport");
  assert.equal(classifyDomainsIndexReexport("src/domains/sample/index.tsx", server, false, true), "serverReexport");
  assert.equal(classifyDomainsIndexReexport("src/domains/core/user/index.ts", server, true, true), null, "型だけは可");
  assert.equal(classifyDomainsIndexReexport("src/domains/core/user/services/server/index.ts", server, false, true), null, "services/server の中の barrel は対象外");
  assert.equal(classifyDomainsIndexReexport("src/domains/core/user/index.ts", "src/domains/core/user/hooks/useUser", false, true), null);
  assert.equal(classifyDomainsIndexReexport("src/domains/core/user/index.ts", server, false, false), null, "再 export でない import は対象外");
});

test("classifyCronFactoryImport: cron の作り手の値 import は wiring と lib/cron の中だけ、型と他の名前は誰でも", () => {
  const route = "src/app/api/cron/x/route.ts";
  const value = (name) => [{ name, typeOnly: false }];
  assert.equal(classifyCronFactoryImport(route, "src/lib/cron", false, value("createCronTaskRoute")), "createCronTaskRoute");
  assert.equal(classifyCronFactoryImport(route, "src/lib/cron/createCronRoute.ts", false, value("createCronRoute")), "createCronRoute");
  assert.equal(classifyCronFactoryImport(route, "src/lib/cron", false, null), "*", "名前を問わない形は止める");
  assert.equal(classifyCronFactoryImport(route, "src/lib/cron", true, value("createCronTaskRoute")), null, "型だけは可");
  assert.equal(classifyCronFactoryImport("src/domains/x/sweep.ts", "src/lib/cron", false, value("runBudgetedBatches")), null, "他の名前は可");
  assert.equal(classifyCronFactoryImport(route, "src/lib/cron", false, [{ name: "createCronTaskRoute", typeOnly: true }]), null);
  assert.equal(classifyCronFactoryImport("src/wiring/cronRoute.ts", "src/lib/cron", false, value("createCronTaskRoute")), null);
  assert.equal(classifyCronFactoryImport("src/lib/cron/index.ts", "src/lib/cron/createCronRoute", false, value("createCronTaskRoute")), null);
  assert.equal(classifyCronFactoryImport(route, "src/wiring/cronRoute.ts", false, value("createCronTaskRoute")), null);
  assert.equal(classifyCronFactoryImport("scripts/structure/cron/cronWiring.test.mjs", "src/lib/cron/createCronRoute.ts", false, value("createCronRoute")), null, "テストは対象外");
});

test("rule cron-route-via-wiring: cron の route は @/wiring/cronRoute、@/lib/cron の作り手は止める", () => {
  const route = at("src/app/api/cron/x/route.ts");
  ruleTester.run("cron-route-via-wiring", plugin.rules["cron-route-via-wiring"], {
    valid: [
      { code: `import { createCronTaskRoute } from "@/wiring/cronRoute";`, filename: route },
      { code: `import type { CronTaskDefinition } from "@/lib/cron";`, filename: at("src/app/api/cron/x/task.ts") },
      { code: `import { runBudgetedBatches, createDeadline } from "@/lib/cron";`, filename: at("src/domains/core/auditLog/services/server/prune.ts") },
      { code: `import { createCronTaskRoute } from "@/lib/cron";`, filename: at("src/wiring/cronRoute.ts") },
    ],
    invalid: [
      { code: `import { createCronTaskRoute } from "@/lib/cron";`, filename: route, errors: [{ messageId: "cronFactory" }] },
      { code: `import { createCronRoute } from "src/lib/cron/createCronRoute";`, filename: route, errors: [{ messageId: "cronFactory" }] },
      { code: `import * as cron from "@/lib/cron";`, filename: route, errors: [{ messageId: "cronFactory" }] },
    ],
  });
});

test("rule page-guard-via-wiring / domains-index-no-server-reexport: 値は止め、型と許可の場所は通す", () => {
  const guard = at("src/app/x/guard.ts");
  ruleTester.run("page-guard-via-wiring", plugin.rules["page-guard-via-wiring"], {
    valid: [
      { code: `import { defineRootGuard } from "@/wiring/pageGuard";`, filename: guard },
      { code: `import type { PageGuardDeps } from "@/lib/pageGuard";`, filename: at("src/domains/core/auth/plugs/pageGuardUser/session.default.ts") },
      { code: `import { createPageGuard } from "@/lib/pageGuard";`, filename: at("src/wiring/pageGuard.ts") },
    ],
    invalid: [
      { code: `import { createPageGuard } from "@/lib/pageGuard";`, filename: guard, errors: [{ messageId: "pageGuard" }] },
      { code: `import { createPageGuard } from "src/lib/pageGuard/createPageGuard";`, filename: guard, errors: [{ messageId: "pageGuard" }] },
    ],
  });
  const index = at("src/domains/core/user/index.ts");
  ruleTester.run("domains-index-no-server-reexport", plugin.rules["domains-index-no-server-reexport"], {
    valid: [
      { code: `export type { User } from "./services/server/userService";`, filename: index },
      { code: `export { type UserSignupSummary } from "./services/server/finders/findSignupSummariesByIds";`, filename: index },
      { code: `export { useUser } from "./hooks/useUser";`, filename: index },
    ],
    invalid: [
      { code: `export { userService } from "./services/server/userService";`, filename: index, errors: [{ messageId: "serverReexport" }] },
      { code: `export * from "@/domains/core/user/services/server/userService";`, filename: index, errors: [{ messageId: "serverReexport" }] },
    ],
  });
});

test("config: pageGuard の値 import は wiring の外で error、features の index.ts の services/server の値の再 export は error", async () => {
  const PG = `import { createPageGuard } from "@/lib/pageGuard";\nexport const x = createPageGuard;\n`;
  assert.deepEqual(await lintAt("src/app/x/guard.ts", PG), ["import-boundaries/page-guard-via-wiring:2"]);
  assert.deepEqual(await lintAt("src/wiring/pageGuard.acme.ts", PG), []);
  const RE = `export { userService } from "@/domains/core/user/services/server/userService";\n`;
  assert.deepEqual(await lintAt("src/domains/core/user/index.ts", RE), ["import-boundaries/domains-index-no-server-reexport:2"]);
  assert.deepEqual(await lintAt("src/domains/core/user/services/server/index.ts", RE), []);
});

test("eslint.config: client-no-domain-json は src の client のコードに error で当たる", async () => {
  const code = `import c from "@/domains/sample/domain.json";\nexport default c;\n`;
  assert.ok((await lintAt("src/domains/sample/components/Probe.tsx", code)).includes("import-boundaries/client-no-domain-json:2"));
  assert.ok(!(await lintAt("src/domains/sample/services/server/probe.ts", code)).includes("import-boundaries/client-no-domain-json:2"));
});

test("classify: 門番の外からは入口 3 つだけ、lib は読まない、node.ts は scripts とテストだけ(D7・L1.3)", () => {
  const C = classifyFeatureGateImport;
  assert.equal(C("src/proxies/featureGate.ts", "src/featureGate"), null);
  assert.equal(C("src/app/(user)/demo/_screen/loader.ts", "src/featureGate/index"), null);
  assert.equal(C("src/app/x/Client.tsx", "src/featureGate/client.ts"), null);
  assert.equal(C("scripts/operations/db/push.ts", "src/featureGate/node"), null);
  assert.equal(C("scripts/structure/routes/map.mjs", "src/featureGate/node.ts"), null);
  assert.equal(C("src/featureGate/extensions/rules.ts", "src/featureGate/rules/wallet"), null, "門番の中どうしは自由");
  assert.equal(C("src/featureGate/rules/wallet.ts", "src/featureGate"), null);
  assert.equal(C("src/lib/screens/routeMap.test.mjs", "src/featureGate/node.ts"), null, "テストは対象外");
  assert.equal(C("scripts/structure/proxies/proxyFrame.test.mjs", "src/featureGate/checks/alwaysOnEntries.mjs"), null, "テストは対象外");
  assert.equal(C("src/app/x/page.tsx", "src/lib/pathPattern/index.mjs"), null, "門番の外の import は見ない");
  assert.equal(C("src/lib/screens/routeMap.mjs", "src/featureGate/node.ts"), "gateFromLib");
  assert.equal(C("src/lib/foo/index.ts", "src/featureGate"), "gateFromLib", "lib は入口も読まない");
  assert.equal(C("src/proxies/x.ts", "src/featureGate/evaluate"), "gateInternal");
  assert.equal(C("src/app/x/page.tsx", "src/featureGate/rules/wallet"), "gateInternal");
  assert.equal(C("scripts/foo.mjs", "src/featureGate/extensions/rules.ts"), "gateInternal");
  assert.equal(C("src/app/api/x/route.ts", "src/featureGate/node"), "gateNode");
  assert.equal(C("src/proxies/x.ts", "src/featureGate/node.ts"), "gateNode");
});

test("rule feature-gate-entries: 型も別名も相対も dynamic import も止め、入口は通す", () => {
  ruleTester.run("feature-gate-entries", plugin.rules["feature-gate-entries"], {
    valid: [
      { code: `import { gate } from "@/featureGate";`, filename: at("src/proxies/featureGate.ts") },
      { code: `import type { FeatureName } from "@/featureGate";`, filename: at("src/app/x/page.tsx") },
      { code: `const m = await import("@/featureGate/node");`, filename: at("scripts/operations/db/push.ts") },
      { code: `import { rule } from "@/featureGate/rules/wallet";`, filename: at("src/featureGate/extensions/rules.ts") },
      { code: `import { rules } from "../../featureGate/node.ts";`, filename: at("src/lib/screens/routeMap.test.mjs") },
      { code: `import { clientGateState } from "@/featureGate";`, filename: at("src/app/layout.tsx") },
      { code: `import { GateProvider, type ClientGateState } from "@/featureGate/client";`, filename: at("src/wiring/AppProviders.tsx") },
      { code: `import { GateProvider } from "@/featureGate/client";`, filename: at("src/app/admin/(protected)/layout.tsx") },
      { code: `import { useGate, type ClientGateState } from "@/featureGate/client";`, filename: at("src/app/x/_components/Menu.tsx") },
      { code: `import { gate } from "@/featureGate";`, filename: at("src/app/x/page.tsx") },
    ],
    invalid: [
      { code: `import type { FeatureGateRule } from "@/featureGate";`, filename: at("src/lib/foo/index.ts"), errors: [{ messageId: "gateFromLib" }] },
      { code: `import { resolvePath } from "@/featureGate/evaluate";`, filename: at("src/proxies/x.ts"), errors: [{ messageId: "gateInternal" }] },
      { code: `import { rule } from "../../featureGate/rules/wallet";`, filename: at("src/app/x/page.tsx"), errors: [{ messageId: "gateInternal" }] },
      { code: `const m = await import("@/featureGate/node");`, filename: at("src/app/api/x/route.ts"), errors: [{ messageId: "gateNode" }] },
      { code: `export { rules } from "src/featureGate/node";`, filename: at("src/proxies/x.ts"), errors: [{ messageId: "gateNode" }] },
      { code: `import { clientGateState } from "@/featureGate";`, filename: at("src/app/x/_screen/loader.ts"), errors: [{ messageId: "gateWiringOnly" }] },
      { code: `import { useGate, GateProvider } from "@/featureGate/client";`, filename: at("src/app/admin/layout.tsx"), errors: [{ messageId: "gateWiringOnly" }] },
      { code: `export { GateProvider } from "@/featureGate/client";`, filename: at("src/components/x.ts"), errors: [{ messageId: "gateWiringOnly" }] },
    ],
  });
});

test("config: feature-gate-entries は src と scripts で error、テストは対象外", async () => {
  const DEEP = `import { rules } from "@/featureGate/extensions/rules";\nexport const x = rules;\n`;
  assert.deepEqual(await lintAt("src/app/api/foo/route.ts", DEEP), ["import-boundaries/feature-gate-entries:2"]);
  assert.deepEqual(await lintAt("scripts/foo/run.ts", DEEP), ["import-boundaries/feature-gate-entries:2"]);
  assert.deepEqual(await lintAt("src/lib/foo/index.ts", `import { gate } from "@/featureGate";\nexport const x = gate;\n`), ["import-boundaries/feature-gate-entries:2"]);
  assert.deepEqual(await lintAt("scripts/foo/run.test.mjs", DEEP), []);
});

test("rule link-via-shelf: 既定は棚の Link の外の next/link を全部止め、棚の Link の中と型だけの import は通す", () => {
  ruleTester.run("link-via-shelf", plugin.rules["link-via-shelf"], {
    valid: [
      { code: `import NextLink from "next/link";`, filename: at("src/components/Navigation/Link/index.tsx") },
      { code: `import type { LinkProps } from "next/link";`, filename: at("src/app/x/page.tsx") },
      { code: `import { Link } from "@/components/Navigation/Link";`, filename: at("src/app/x/page.tsx") },
    ],
    invalid: [
      { code: `import Link from "next/link";\nconst a = "/somewhere";`, filename: at("src/app/x/page.tsx"), errors: [{ messageId: "rawNextLink" }] },
      { code: `import NextLink from "next/link";`, filename: at("src/domains/core/user/components/X.tsx"), errors: [{ messageId: "rawNextLink" }] },
    ],
  });
});

test("rule link-via-shelf closableOnly(fork): 規則の住所の字面(文字列・テンプレートの頭)を持つファイルだけ止める", () => {
  const options = [{ closableOnly: true }];
  ruleTester.run("link-via-shelf", plugin.rules["link-via-shelf"], {
    valid: [
      { code: `import Link from "next/link";\nconst a = "/my-own-page";`, filename: at("src/app/x/page.tsx"), options },
      { code: `import Link from "next/link";\nconst a = "/api/wallet";`, filename: at("src/app/x/page.tsx"), options },
      { code: `import Link from "next/link";\nconst a = "https://example.com/wallet";`, filename: at("src/app/x/page.tsx"), options },
      { code: `import Link from "next/link";\nconst href = base + "/x";`, filename: at("src/app/x/page.tsx"), options },
    ],
    invalid: [
      { code: `import Link from "next/link";\nconst a = "/wallet/history?x=1";`, filename: at("src/app/x/page.tsx"), options, errors: [{ messageId: "rawNextLinkClosable" }] },
      { code: "import Link from \"next/link\";\nconst a = `/wallet/${slug}`;", filename: at("src/app/x/page.tsx"), options, errors: [{ messageId: "rawNextLinkClosable" }] },
    ],
  });
});

test("readClosablePatterns: 実リポの規則から字面のパターンを読み、/api の下は除く", () => {
  const patterns = readClosablePatterns(repoRoot);
  assert.ok(patterns.includes("/wallet"), "wallet の住所");
  assert.ok(patterns.every((p) => !/^=?\/api(\/|$)/.test(p)), "/api の下は除く");
  assert.equal(closablePatternOf("/wallet/history#a", patterns), "/wallet");
  assert.equal(closablePatternOf("//wallet", patterns), null);
});

test("config: link-via-shelf は Tier1 で error、fork で warn(テストは対象外)", async () => {
  // 閉じられる住所(/wallet)を持つ見本: fork の closableOnly でも止まる形で、両方の段の重さを確かめる
  const RAW = `import Link from "next/link";\nexport const x = Link;\nexport const href = "/wallet";\n`;
  const severity = readForkIdentity(repoRoot).isTier1 ? 2 : 1;
  assert.deepEqual(await lintAt("src/app/foo/_components/Part.tsx", RAW), [`import-boundaries/link-via-shelf:${severity}`]);
  assert.deepEqual(await lintAt("src/app/foo/_components/Part.test.tsx", RAW), []);
});

test("rule radix-unified: 個別の @radix-ui/* は値・型・副作用・dynamic・require・再輸出のどれも止め、統合版の radix-ui は通す", () => {
  const file = at("src/components/Primitives/Dialog/Dialog.tsx");
  const err = (source) => [{ messageId: "scopedRadix", data: { source } }];
  ruleTester.run("radix-unified", plugin.rules["radix-unified"], {
    valid: [
      { code: `import { Dialog as DialogPrimitive } from "radix-ui";`, filename: file },
      { code: `import type { Checkbox } from "radix-ui";`, filename: file },
      { code: `export { Slot } from "radix-ui";`, filename: file },
      { code: `import { Command } from "cmdk";`, filename: file },
    ],
    invalid: [
      { code: `import * as DialogPrimitive from "@radix-ui/react-dialog";`, filename: file, errors: err("@radix-ui/react-dialog") },
      { code: `import type { CheckedState } from "@radix-ui/react-checkbox";`, filename: file, errors: err("@radix-ui/react-checkbox") },
      { code: `import "@radix-ui/react-tooltip";`, filename: file, errors: err("@radix-ui/react-tooltip") },
      { code: `export { Slot } from "@radix-ui/react-slot";`, filename: file, errors: err("@radix-ui/react-slot") },
      { code: `const m = import("@radix-ui/react-popover");`, filename: file, errors: err("@radix-ui/react-popover") },
      { code: `const m = require("@radix-ui/primitive");`, filename: file, errors: err("@radix-ui/primitive") },
    ],
  });
});

test("rule radix-unified: Primitives の外の値の @radix-ui/* は ui-libs-in-primitives の受け持ちなので報告せず、外でも型だけなら報告する", () => {
  const err = (source) => [{ messageId: "scopedRadix", data: { source } }];
  ruleTester.run("radix-unified", plugin.rules["radix-unified"], {
    valid: [{ code: `import * as LabelPrimitive from "@radix-ui/react-label";`, filename: at("src/app/foo/_components/Part.tsx") }],
    invalid: [
      { code: `import type { CheckedState } from "@radix-ui/react-checkbox";`, filename: at("src/app/foo/_components/Part.tsx"), errors: err("@radix-ui/react-checkbox") },
    ],
  });
});

test("config: @radix-ui/* は Primitives の中なら radix-unified(Tier1 error・fork warn)、外の値の import は ui-libs-in-primitives(どの Tier も error)の 1 件だけ", async () => {
  const RAW = `import * as LabelPrimitive from "@radix-ui/react-label";\nexport const x = LabelPrimitive;\n`;
  const severity = readForkIdentity(repoRoot).isTier1 ? 2 : 1;
  assert.deepEqual(await lintAt("src/components/Primitives/Label/Label.tsx", RAW), [`import-boundaries/radix-unified:${severity}`]);
  for (const file of ["src/app/foo/_components/Part.tsx", "src/domains/core/user/components/X.tsx"]) {
    assert.deepEqual(await lintAt(file, RAW), ["import-boundaries/ui-libs-in-primitives:2"], file);
  }
  assert.deepEqual(await lintAt("src/components/Primitives/Label/Label.tsx", `import { Label } from "radix-ui";\nexport const x = Label;\n`), []);
});

test("isUiLibSource: radix-ui・@radix-ui/*・cmdk・react-day-picker・embla-carousel* と下の道だけ", () => {
  for (const s of ["radix-ui", "@radix-ui/react-dialog", "cmdk", "react-day-picker", "react-day-picker/locale", "embla-carousel", "embla-carousel-react", "embla-carousel-autoplay", "embla-carousel-react/x"]) {
    assert.equal(isUiLibSource(s), true, s);
  }
  for (const s of ["react", "radix-uix", "cmdk-extra", "react-day-picker-x", "embla", "@/components/Primitives/Dialog", "./radix-ui"]) {
    assert.equal(isUiLibSource(s), false, s);
  }
});

test("rule ui-libs-in-primitives: Primitives の外の値の import・再輸出・副作用・dynamic・require を止め、型だけと Primitives の中は通す", () => {
  const app = at("src/components/Overlays/Sheet/Sheet.tsx");
  const lib = at("src/lib/x/thing.ts");
  const spec = at("src/domains/core/user/components/X.test.tsx");
  const err = (source) => [{ messageId: "uiLibOutsidePrimitives", data: { source } }];
  ruleTester.run("ui-libs-in-primitives", plugin.rules["ui-libs-in-primitives"], {
    valid: [
      { code: `import { Dialog } from "radix-ui";`, filename: at("src/components/Primitives/Dialog/DialogBase.tsx") },
      { code: `import useEmblaCarousel from "embla-carousel-react";`, filename: at("src/components/Primitives/Carousel/Carousel.tsx") },
      { code: `import type { DayPickerProps } from "react-day-picker";`, filename: app },
      { code: `import { type Locale } from "react-day-picker/locale";`, filename: lib },
      { code: `export type { EmblaCarouselType } from "embla-carousel";`, filename: app },
      { code: `import { Dialog } from "@/components/Primitives/Dialog";`, filename: app },
      { code: `import { useState } from "react";`, filename: app },
    ],
    invalid: [
      { code: `import { Dialog as DialogPrimitive } from "radix-ui";`, filename: app, errors: err("radix-ui") },
      { code: `import * as LabelPrimitive from "@radix-ui/react-label";`, filename: app, errors: err("@radix-ui/react-label") },
      { code: `import { Command } from "cmdk";`, filename: lib, errors: err("cmdk") },
      { code: `import { DayPicker } from "react-day-picker";`, filename: app, errors: err("react-day-picker") },
      { code: `import { ja } from "react-day-picker/locale";`, filename: app, errors: err("react-day-picker/locale") },
      { code: `import { ja, type Locale } from "react-day-picker/locale";`, filename: app, errors: err("react-day-picker/locale") },
      { code: `import useEmblaCarousel from "embla-carousel-react";`, filename: app, errors: err("embla-carousel-react") },
      { code: `import Autoplay from "embla-carousel-autoplay";`, filename: spec, errors: err("embla-carousel-autoplay") },
      { code: `export { Slot } from "radix-ui";`, filename: lib, errors: err("radix-ui") },
      { code: `import "cmdk";`, filename: app, errors: err("cmdk") },
      { code: `const m = import("react-day-picker");`, filename: app, errors: err("react-day-picker") },
      { code: `const m = require("embla-carousel");`, filename: lib, errors: err("embla-carousel") },
    ],
  });
});

test("config: ui-libs-in-primitives は src の全部(lib・テストも)で Tier1 も fork も error、Primitives の中は通す", async () => {
  const RAW = `import { Command } from "cmdk";\nexport const x = Command;\n`;
  for (const file of ["src/app/foo/_components/Part.tsx", "src/lib/x/thing.ts", "src/domains/core/user/components/X.test.tsx", "src/lib/x/thing.mjs"]) {
    assert.deepEqual(await lintAt(file, RAW), ["import-boundaries/ui-libs-in-primitives:2"], file);
  }
  assert.deepEqual(await lintAt("src/components/Primitives/Command/Command.tsx", RAW), []);
});

test("rule router-via-guard: next/navigation の useRouter を止め(別名・ほかの名前と一緒でも)、守りの lib の中・型だけ・ほかの名前は通す", () => {
  ruleTester.run("router-via-guard", plugin.rules["router-via-guard"], {
    valid: [
      { code: `import { useRouter, usePathname } from "next/navigation";`, filename: at("src/lib/unsavedGuard/UnsavedGuardProvider.tsx") },
      { code: `import { usePathname, useSearchParams, redirect } from "next/navigation";`, filename: at("src/app/x/page.tsx") },
      { code: `import { useRouter } from "@/lib/unsavedGuard";`, filename: at("src/domains/core/user/components/X.tsx") },
      { code: `import type { useRouter } from "next/navigation";`, filename: at("src/app/x/page.tsx") },
    ],
    invalid: [
      { code: `import { useRouter } from "next/navigation";`, filename: at("src/domains/core/user/components/X.tsx"), errors: [{ messageId: "rawUseRouter" }] },
      { code: `import { usePathname, useRouter as useNav } from "next/navigation";`, filename: at("src/components/AppFrames/X.tsx"), errors: [{ messageId: "rawUseRouter" }] },
      { code: `import { useRouter } from "next/navigation";`, filename: at("src/lib/crud/hooks/x.ts"), errors: [{ messageId: "rawUseRouter" }] },
    ],
  });
});

test("rule src-no-scripts: src(テストも)から scripts への import・型・import()・require を止め、src の中と scripts の側は通す(D78)", () => {
  ruleTester.run("src-no-scripts", plugin.rules["src-no-scripts"], {
    valid: [
      { code: `import { x } from "@/lib/cron/discover";`, filename: at("src/featureGate/checks/a.test.ts") },
      { code: `import { x } from "../../src/lib/task";`, filename: at("scripts/runner/task/a.ts") },
    ],
    invalid: [
      { code: `import { x } from "../../../scripts/structure/extensions/extensions.mjs";`, filename: at("src/featureGate/checks/a.test.mjs"), errors: [{ messageId: "srcScripts" }] },
      { code: `import type { X } from "../../scripts/runner/task/discover";`, filename: at("src/lib/x.ts"), errors: [{ messageId: "srcScripts" }] },
      { code: `const m = await import("../../scripts/runner/task/a");`, filename: at("src/lib/x.ts"), errors: [{ messageId: "srcScripts" }] },
      { code: `const m = require("../../scripts/runner/task/a");`, filename: at("src/lib/x.ts"), errors: [{ messageId: "srcScripts" }] },
    ],
  });
});

test("rule src-no-district-map: src(テストも)から district-map.jsonl を import・import()・require で読むのを止め、scripts の側と読み手の lib は通す(目録 D12)", () => {
  ruleTester.run("src-no-district-map", plugin.rules["src-no-district-map"], {
    valid: [
      { code: `import { readDistrictMap } from "@/lib/districtMap";`, filename: at("src/featureGate/checks/a.ts") },
      { code: `import map from "../../src/registry/district-map.jsonl";`, filename: at("scripts/structure/x/a.mjs") },
      { code: `import { x } from "@/registry/serviceRegistry";`, filename: at("src/wiring/a.ts") },
    ],
    invalid: [
      { code: `import map from "@/registry/district-map.jsonl";`, filename: at("src/wiring/a.ts"), errors: [{ messageId: "srcDistrictMap" }] },
      { code: `import map from "../../registry/district-map.jsonl";`, filename: at("src/lib/x/a.test.mjs"), errors: [{ messageId: "srcDistrictMap" }] },
      { code: `const m = await import("@/registry/district-map.jsonl");`, filename: at("src/domains/sample/a.ts"), errors: [{ messageId: "srcDistrictMap" }] },
      { code: `const m = require("../registry/district-map.jsonl");`, filename: at("src/lib/x.ts"), errors: [{ messageId: "srcDistrictMap" }] },
    ],
  });
});

test("rule scripts-no-static-wiring: 道具から wiring の静的 import(別名も相対も、型も)を止め、import()・require と道具の外は通す(D79)", () => {
  assert.ok(isToolFile("scripts/a.ts") && isToolFile("src/domains/sample/scripts/tasks/x.ts") && isToolFile(".notices/20260101-000000-a.tool.mjs"));
  assert.ok(!isToolFile("src/wiring/a.ts") && !isToolFile(".notices/README.md") && !isToolFile("src/domains/sample/services/server/a.ts"));
  ruleTester.run("scripts-no-static-wiring", plugin.rules["scripts-no-static-wiring"], {
    valid: [
      { code: `const { getService } = await import("@/wiring/domainRegistry");`, filename: at("scripts/runner/task/a.ts") },
      { code: `const w = require("@/wiring/domainRegistry");`, filename: at("scripts/runner/task/a.ts") },
      { code: `const s = 'import { x } from "@/wiring/domains";';`, filename: at(".notices/20260101-000000-a.tool.test.mjs") },
      { code: `import { x } from "@/wiring/domainRegistry";`, filename: at("src/domains/sample/services/server/a.ts") },
    ],
    invalid: [
      { code: `import { getService } from "@/wiring/domainRegistry";`, filename: at("scripts/runner/task/a.ts"), errors: [{ messageId: "toolWiring" }] },
      { code: `import type { X } from "../../src/wiring/apiRoute";`, filename: at("scripts/operations/a.ts"), errors: [{ messageId: "toolWiring" }] },
      { code: `export { x } from "@/wiring/cronRoute";`, filename: at("src/domains/sample/scripts/tasks/a.ts"), errors: [{ messageId: "toolWiring" }] },
      { code: `import { x } from "../src/wiring/domainRegistry.ts";`, filename: at(".notices/20260101-000000-a.tool.mjs"), errors: [{ messageId: "toolWiring" }] },
    ],
  });
});

test("rule tools-no-db-write: ドメインのタスク・operations(db を除く)・seed.ts で db・表の定義・生 SQL・ドライバを止め、移行・operations/db・型・サービスは通す(D75・D90)", () => {
  assert.ok(isDbWriteGuardedFile("src/domains/sample/scripts/tasks/x.ts") && isDbWriteGuardedFile("scripts/operations/features/set.ts") && isDbWriteGuardedFile("src/domains/sample/seed.ts") && isDbWriteGuardedFile("scripts/workflow/dev-admin/run.ts"));
  assert.ok(!isDbWriteGuardedFile("src/domains/sample/scripts/migrations/001.ts") && !isDbWriteGuardedFile("src/domains/sample/scripts/migrations/001.local.ts"));
  assert.ok(!isDbWriteGuardedFile("scripts/operations/db/push.ts") && !isDbWriteGuardedFile("scripts/workflow/dev-tab/run.ts") && !isDbWriteGuardedFile("scripts/runner/seed/run.ts"));
  ruleTester.run("tools-no-db-write", plugin.rules["tools-no-db-write"], {
    valid: [
      { code: `import { sampleService } from "@/domains/sample/services/server/sampleService";`, filename: at("src/domains/sample/scripts/tasks/x.ts") },
      { code: `import { eq, type SQL } from "drizzle-orm";`, filename: at("scripts/operations/x/a.ts") },
      { code: `import { db } from "@/lib/drizzle";
import { sql } from "drizzle-orm";`, filename: at("src/domains/sample/scripts/migrations/001.ts") },
      { code: `import { db } from "@/lib/drizzle";`, filename: at("scripts/operations/db/clear.ts") },
    ],
    invalid: [
      { code: `import { db } from "@/lib/drizzle";`, filename: at("src/domains/sample/scripts/tasks/x.ts"), errors: [{ messageId: "dbWrite" }] },
      { code: `const { db } = await import("@/lib/drizzle");`, filename: at("scripts/operations/x/a.ts"), errors: [{ messageId: "dbWrite" }] },
      { code: `import { SampleTable } from "@/domains/sample/entities/drizzle";`, filename: at("src/domains/sample/seed.ts"), errors: [{ messageId: "dbWrite" }] },
      { code: `import { sql } from "drizzle-orm";`, filename: at("src/domains/sample/seed.ts"), errors: [{ messageId: "dbWrite" }] },
      { code: `import * as orm from "drizzle-orm";`, filename: at("scripts/operations/x/a.ts"), errors: [{ messageId: "dbWrite" }] },
      { code: `import postgres from "postgres";`, filename: at("scripts/operations/x/a.ts"), errors: [{ messageId: "dbWrite" }] },
      { code: `const m = await import("drizzle-orm/postgres-js");`, filename: at("src/domains/sample/scripts/tasks/x.ts"), errors: [{ messageId: "dbWrite" }] },
    ],
  });
});

test("rule users-single-writer: user の外で UserTable を insert / update / delete に渡すのを止め、読み・user の中・テスト・移行は通す(user.singleWriter)", () => {
  const outside = at("src/domains/core/auth/services/server/x.ts");
  ruleTester.run("users-single-writer", plugin.rules["users-single-writer"], {
    valid: [
      { code: `import { UserTable } from "@/domains/core/user/entities/drizzle";
await db.select().from(UserTable).where(eq(UserTable.id, id));`, filename: outside },
      { code: `import { UserTable } from "@/domains/core/user/entities/drizzle";
await db.select().from(Orders).innerJoin(UserTable, eq(UserTable.id, Orders.userId));`, filename: outside },
      { code: `import { UserTable } from "@/domains/core/user/entities/drizzle";
export const Orders = pgTable("orders", { userId: uuid("user_id").references(() => UserTable.id) });`, filename: outside },
      { code: `import { UserTable } from "@/domains/core/user/entities/drizzle";
await tx.update(UserTable).set({ status: "active" });`, filename: at("src/domains/core/user/services/server/x.ts") },
      { code: `import { UserTable } from "@/domains/core/user/entities/drizzle";
await db.insert(UserTable).values(row);`, filename: at("src/domains/core/wallet/services/server/x.db.test.ts") },
      { code: `import { UserTable } from "@/domains/core/user/entities/drizzle";
await db.update(UserTable).set({ name: "x" });`, filename: at("src/domains/sample/scripts/migrations/001.ts") },
      { code: `import { OrderTable } from "@/domains/sample/entities/drizzle";
const UserTable = OrderTable;
await db.update(UserTable).set({ a: 1 });`, filename: outside },
      { code: `import type { UserTable } from "@/domains/core/user/entities/drizzle";
await cache.delete(key);`, filename: outside },
    ],
    invalid: [
      { code: `import { UserTable } from "@/domains/core/user/entities/drizzle";
await db.update(UserTable).set({ sessionsInvalidatedAt: now });`, filename: outside, errors: [{ messageId: "write", data: { method: "update" } }] },
      { code: `import { UserTable as Users } from "@/domains/user/entities/drizzle";
await tx.insert(Users).values(row);`, filename: outside, errors: [{ messageId: "write", data: { method: "insert" } }] },
      { code: `import * as userTables from "@/domains/core/user/entities/drizzle";
await db.delete(userTables.UserTable).where(cond);`, filename: at("scripts/operations/x/a.ts"), errors: [{ messageId: "write", data: { method: "delete" } }] },
      { code: `import { UserTable } from "../../../user/entities/drizzle";
await db.update(UserTable).set({ status: "banned" });`, filename: at("src/domains/core/accountLifecycle/services/server/x.ts"), errors: [{ messageId: "write" }] },
    ],
  });
});

test("rule seed-reader: ドメインのシード seed.ts を読むのはシードのランナーだけ(静的・動的とも、D52)", () => {
  ruleTester.run("seed-reader", plugin.rules["seed-reader"], {
    valid: [
      { code: `const m = await import("../../../src/domains/sample/seed");`, filename: at("scripts/runner/seed/run.ts") },
      { code: `import { seed } from "@/domains/sample/seed";`, filename: at("scripts/runner/seed/seed.test.ts") },
      { code: `import { sampleService } from "@/domains/sample/services/server/sampleService";`, filename: at("src/domains/sample/components/x.tsx") },
      { code: `import { x } from "@/domains/sample/seedHelpers";`, filename: at("src/domains/sample/components/x.tsx") },
    ],
    invalid: [
      { code: `import { seed } from "@/domains/sample/seed";`, filename: at("src/domains/sample/components/x.tsx"), errors: [{ messageId: "seedReader" }] },
      { code: `const m = await import("@/domains/core/user/seed");`, filename: at("scripts/operations/db/clear.ts"), errors: [{ messageId: "seedReader" }] },
      { code: `import { seed } from "./seed";`, filename: at("src/domains/sample/index.ts"), errors: [{ messageId: "seedReader" }] },
    ],
  });
});

test("config: 置き場の境目の 3 本は src・scripts・.notices の codemod で error(全 Tier)", async () => {
  assert.deepEqual(await lintAt("src/lib/foo/foo.test.mjs", `import { x } from "../../../scripts/runner/task/a";
export const y = x;
`), ["import-boundaries/src-no-scripts:2"]);
  assert.deepEqual(await lintAt("scripts/operations/x/a.ts", `import { x } from "@/wiring/domainRegistry";
export const y = x;
`), ["import-boundaries/scripts-no-static-wiring:2"]);
  assert.deepEqual(await lintAt(".notices/20260101-000000-a.tool.mjs", `import { x } from "../src/wiring/domainRegistry.ts";
export const y = x;
`), ["import-boundaries/scripts-no-static-wiring:2"]);
  assert.deepEqual(await lintAt("scripts/operations/x/a.ts", `import { db } from "@/lib/drizzle";
export const y = db;
`), ["import-boundaries/tools-no-db-write:2"]);
});

test("classify: axios の値 import は src/lib と services/client だけ、型は誰でも", () => {
  assert.equal(classifyAxiosImport("src/lib/http/client.ts", "axios", false), null);
  assert.equal(classifyAxiosImport("src/domains/core/auth/services/client/session.ts", "axios", false), null);
  assert.equal(classifyAxiosImport("src/domains/core/auth/hooks/useX.ts", "axios", true), null);
  assert.equal(classifyAxiosImport("src/domains/core/auth/hooks/useX.ts", "lodash", false), null);
  assert.equal(classifyAxiosImport("src/domains/core/auth/hooks/useX.ts", "axios", false), "axiosOutsideClient");
  assert.equal(classifyAxiosImport("src/app/(user)/demo/x/Demo.tsx", "axios/unsafe/core/AxiosError.js", false), "axiosOutsideClient");
});

test("classify: lib/mail の send は送り口と lib/mail 自身だけ、部品・型・名前を問わない形", () => {
  const mail = "src/lib/mail";
  const named = (...names) => names.map((name) => ({ name, typeOnly: false }));
  assert.equal(classifyMailSendImport("src/domains/core/messaging/plugs/messagingChannels/email/index.tsx", mail, false, named("send")), null);
  assert.equal(classifyMailSendImport("src/lib/mail/resend.ts", "src/lib/mail/send", false, named("send")), null);
  assert.equal(classifyMailSendImport("src/domains/core/user/plugs/messages/messages.test.ts", mail, false, named("MAIL_THEME_COLORS")), null);
  assert.equal(classifyMailSendImport("src/domains/foo/x.ts", mail, false, [{ name: "send", typeOnly: true }]), null);
  assert.equal(classifyMailSendImport("src/domains/foo/x.ts", mail, true, null), null);
  assert.equal(classifyMailSendImport("src/domains/foo/x.ts", mail, false, named("MailFrame", "send")), "send");
  assert.equal(classifyMailSendImport("src/domains/foo/x.ts", mail, false, null), "*");
  assert.equal(classifyMailSendImport("src/domains/foo/x.ts", "src/lib/other", false, null), null);
  assert.equal(classifyMailSendImport("scripts/operations/mail/test-send.ts", mail, false, named("send")), null, "確認の道具 pnpm ops mail test-send は読める");
  assert.equal(classifyMailSendImport("scripts/operations/mail/other.ts", mail, false, named("send")), "send", "同じフォルダの別の道具は読めない");
});

test("rule axios-in-client-layer / mail-send-via-messaging: 実際の書き方で止め、許す形は通す", () => {
  const ruleTester = new RuleTester({ languageOptions: { parser: tsParser, ecmaVersion: "latest", sourceType: "module" } });
  const hook = at("src/domains/core/auth/hooks/useX.ts");
  const client = at("src/domains/core/auth/services/client/x.ts");
  ruleTester.run("axios-in-client-layer", plugin.rules["axios-in-client-layer"], {
    valid: [
      { code: `import axios from "axios";`, filename: client },
      { code: `import type { AxiosError } from "axios";`, filename: hook },
    ],
    invalid: [
      { code: `import axios from "axios";`, filename: hook, errors: [{ messageId: "axiosOutsideClient" }] },
      { code: `const a = await import("axios");`, filename: hook, errors: [{ messageId: "axiosOutsideClient" }] },
    ],
  });
  const other = at("src/domains/foo/services/server/notify.ts");
  ruleTester.run("mail-send-via-messaging", plugin.rules["mail-send-via-messaging"], {
    valid: [
      { code: `import { send } from "@/lib/mail";`, filename: at("src/domains/core/messaging/plugs/messagingChannels/email/index.tsx") },
      { code: `import { MailFrame, type MailTheme } from "@/lib/mail";`, filename: other },
      { code: `async function f() { const { MAIL_THEME_COLORS } = await import("@/lib/mail"); }`, filename: other },
    ],
    invalid: [
      { code: `import { send } from "@/lib/mail";`, filename: other, errors: [{ messageId: "mailSend" }] },
      { code: `import * as mail from "@/lib/mail";`, filename: other, errors: [{ messageId: "mailSend" }] },
      { code: `async function f() { const { send } = await import("@/lib/mail"); }`, filename: other, errors: [{ messageId: "mailSend" }] },
      { code: `async function f() { const mail = await import("@/lib/mail"); }`, filename: other, errors: [{ messageId: "mailSend" }] },
    ],
  });
});

test("rule shelf-purity: 棚の値の import の禁止(場所・フォームとデータの lib・SDK・棚を読む lib)と fetch を止め、型だけ・棚の中・許す lib は通す", () => {
  const part = at("src/components/Layout/Thing.tsx");
  const err = (messageId, source) => [{ messageId, data: { source } }];
  ruleTester.run("shelf-purity", plugin.rules["shelf-purity"], {
    valid: [
      { code: `import { cn } from "@/lib/cn";`, filename: part },
      { code: `import { Block } from "@/components/Layout/Block";`, filename: part },
      { code: `import { type SearchParams } from "@/lib/crud";`, filename: part },
      { code: `import type { UseFormReturn } from "react-hook-form";`, filename: part },
      { code: `import type { DomainDisplay } from "@/lib/domain";`, filename: part },
      { code: `import type { User } from "@/domains/user/entities";`, filename: part },
      { code: `import { trackPageView } from "@/lib/firebase/client";`, filename: at("src/app/layout.tsx") },
      { code: `const r = await fetch("/x");`, filename: at("src/lib/x/thing.ts") },
      { code: `const r = await client.fetch("/x");`, filename: part },
    ],
    invalid: [
      { code: `import { useUser } from "@/domains/user/hooks/useUser";`, filename: part, errors: err("place", "@/domains/user/hooks/useUser") },
      { code: `import { thing } from "../../app/_layout/config";`, filename: part, errors: err("place", "../../app/_layout/config") },
      { code: `import { AppProviders } from "@/wiring/AppProviders";`, filename: part, errors: err("place", "@/wiring/AppProviders") },
      { code: `import { serviceRegistry } from "@/registry/serviceRegistry";`, filename: part, errors: err("place", "@/registry/serviceRegistry") },
      { code: `import { useStore } from "@/stores/x";`, filename: part, errors: err("place", "@/stores/x") },
      { code: `import { useForm } from "react-hook-form";`, filename: part, errors: err("package", "react-hook-form") },
      { code: `import axios from "axios";`, filename: part, errors: err("package", "axios") },
      { code: `import { getAuth } from "firebase/auth";`, filename: part, errors: err("package", "firebase/auth") },
      { code: `import { extractFields } from "@/lib/domain";`, filename: part, errors: err("lib", "@/lib/domain") },
      { code: `import { createApiClient } from "@/lib/crud";`, filename: part, errors: err("lib", "@/lib/crud") },
      { code: `import { trackPageView } from "@/lib/firebase/client";`, filename: part, errors: err("lib", "@/lib/firebase/client") },
      { code: `import { db } from "@/lib/drizzle";`, filename: part, errors: err("lib", "@/lib/drizzle") },
      { code: `import { DataTable } from "@/lib/tableSuite";`, filename: part, errors: err("cycle", "@/lib/tableSuite") },
      { code: `const m = import("@/lib/formSuite");`, filename: part, errors: err("cycle", "@/lib/formSuite") },
      { code: `const r = await fetch("/x");`, filename: part, errors: [{ messageId: "fetch" }] },
      { code: `const r = await window.fetch("/x");`, filename: part, errors: [{ messageId: "fetch" }] },
    ],
  });
});

test("libsReachingShelf: 棚を値で読む lib と、値で読む lib を通して届く lib(型だけ・テストは数えない)", () => {
  const root = mkdtempSync(path.join(tmpdir(), "shelf-purity-"));
  try {
    const put = (rel, text) => {
      mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      writeFileSync(path.join(root, rel), text);
    };
    put("tsconfig.json", JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "@/*": ["src/*"] } } }));
    put("src/lib/direct/index.ts", 'import { Block } from "@/components/Layout/Block";\nexport const a = Block;\n');
    put("src/lib/through/index.ts", 'export { a } from "@/lib/direct";\n');
    put("src/lib/typeOnly/index.ts", 'import type { X } from "@/components/Layout/Block";\nimport { type Y } from "@/components/Layout/Flex";\nexport type Z = X | Y;\n');
    put("src/lib/testOnly/index.ts", "export const b = 1;\n");
    put("src/lib/testOnly/index.test.tsx", 'import { Block } from "@/components/Layout/Block";\n');
    put("src/lib/clean/index.ts", 'import { cn } from "@/lib/cn";\nexport const c = cn;\n');
    assert.deepEqual([...libsReachingShelf(root)].sort(), ["direct", "through"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  assert.deepEqual(valueSpecifiersOfText('import type { A } from "a";\nimport { type B } from "b";\nimport { C, type D } from "c";\nexport * from "d";\nimport "e";\nconst f = import("f");\n// import { G } from "g";\n'), ["c", "d", "e", "f"]);
});

test("config: shelf-purity は src/components(テストを除く)で error、棚の外と棚のテストは対象外", async () => {
  const RAW = `import { trackPageView } from "@/lib/firebase/client";\nexport const x = trackPageView;\n`;
  assert.deepEqual(await lintAt("src/components/Functional/X.tsx", RAW), ["import-boundaries/shelf-purity:2"]);
  assert.deepEqual(await lintAt("src/components/Functional/X.test.tsx", RAW), []);
  assert.deepEqual(await lintAt("src/app/layout.tsx", RAW), []);
});

test("rule hooks-utils-no-domains: src/hooks・src/utils から features を値も型も(別名・相対)止め、ほかの場所と features 以外は通す", () => {
  const hook = at("src/hooks/useThing.ts");
  const util = at("src/utils/thing.ts");
  const err = (source) => [{ messageId: "hooksUtilsDomains", data: { source } }];
  ruleTester.run("hooks-utils-no-domains", plugin.rules["hooks-utils-no-domains"], {
    valid: [
      { code: `import { cn } from "@/lib/cn";`, filename: hook },
      { code: `import { formatDateJa } from "./date";`, filename: util },
      { code: `import { useUser } from "@/domains/user/hooks/useUser";`, filename: at("src/domains/shop/hooks/useShop.ts") },
    ],
    invalid: [
      { code: `import { useUser } from "@/domains/user/hooks/useUser";`, filename: hook, errors: err("@/domains/user/hooks/useUser") },
      { code: `import type { User } from "@/domains/core/user/entities";`, filename: util, errors: err("@/domains/core/user/entities") },
      { code: `import { x } from "../domains/sample/x";`, filename: util, errors: err("../domains/sample/x") },
      { code: `export * from "@/domains/sample";`, filename: hook, errors: err("@/domains/sample") },
    ],
  });
});

test("config: hooks-utils-no-domains は src/hooks・src/utils で error、テストは対象外", async () => {
  const RAW = `import type { User } from "@/domains/core/user/entities";\nexport type X = User;\n`;
  assert.deepEqual(await lintAt("src/hooks/useThing.ts", RAW), ["import-boundaries/hooks-utils-no-domains:2"]);
  assert.deepEqual(await lintAt("src/utils/thing.ts", RAW), ["import-boundaries/hooks-utils-no-domains:2"]);
  assert.deepEqual(await lintAt("src/utils/thing.test.ts", RAW), []);
});
