// src/domains/core/auth/services/server/connections/openUses.ts の検査(提供元ごとの開いた用途、D49)。
// - enabled ∧ 用途の項目のドメインと requires が開 = 開いた用途。閉じた組・閉じたドメイン・項目の無い用途・開いた用途の無い提供元は載せない
// 実行: pnpm test src/domains/core/auth/services/server/connections/openUses.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

let openConnectionUses: typeof import("./openUses").openConnectionUses;
before(async () => {
  ({ openConnectionUses } = await import("./openUses"));
});

const uses = [
  { name: "login", domain: "auth", requires: [] },
  { name: "notify", domain: "messaging", requires: [] },
  { name: "api", domain: "userXProfile", requires: [] },
  { name: "share", domain: null, requires: [] },
];

test("開いた用途: enabled で項目のドメインが開いている用途だけ、設定の順。どれも閉じた提供元は載せない", () => {
  const closed = new Set(["messaging"]);
  const out = openConnectionUses({
    connections: {
      line: { login: { enabled: true }, notify: { enabled: true } },
      x: { login: { enabled: false }, api: { enabled: true } },
      google: { login: { enabled: true } },
      apple: { login: { enabled: false } },
    },
    uses,
    domainOpen: (domain) => !closed.has(domain),
  });
  assert.deepEqual(out, { line: ["login"], x: ["api"], google: ["login"] });
});

test("閉じたドメイン・requires の閉・項目の無い用途は数えない。domain null の項目は開", () => {
  const out = openConnectionUses({
    connections: { x: { api: { enabled: true }, unknown: { enabled: true } }, y: { share: { enabled: true } }, z: { login: { enabled: true } } },
    uses: [...uses.filter((u) => u.name !== "login"), { name: "login", domain: "auth", requires: ["userXProfile"] }],
    domainOpen: (domain) => domain !== "userXProfile",
  });
  assert.deepEqual(out, { y: ["share"] });
});
