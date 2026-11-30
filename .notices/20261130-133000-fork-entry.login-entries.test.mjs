// .notices/20261130-133000-fork-entry.login-entries.test.mjs
// 実行: pnpm test .notices

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { run, TARGET, transformSource } from "./20261130-133000-fork-entry.login-entries.mjs";

const HEAD = `// src/config/domains/auth.config.ts
import type { AuthOverride } from "@/domains/auth/config";
`;

test("boardgame-site の形: thirdPartyProviders → loginEntries、Extra の oauthFlow を消して Record<never, never>、値の oauthFlow は残す", () => {
  const source = `${HEAD}
export type Extra = {
  /**
   * Google等(Firebase Auth)のログイン方式
   */
  oauthFlow: "redirect" | "popup";
};

export default {
  thirdPartyProviders: { google: true },
  oauthFlow: "redirect",
} satisfies AuthOverride<Extra>;
`;
  const { text, changed, stops } = transformSource(source);
  assert.equal(changed, true);
  assert.deepEqual(stops, []);
  assert.equal(
    text,
    `${HEAD}
export type Extra = Record<never, never>;

export default {
  loginEntries: ["google"],
  oauthFlow: "redirect",
} satisfies AuthOverride<Extra>;
`,
  );
  // 何度走らせても同じ
  const again = transformSource(text);
  assert.equal(again.changed, false);
  assert.deepEqual(again.stops, []);
});

test("true の名前を google, yahoo, facebook, twitter の順で。Extra の他の鍵は残す", () => {
  const source = `${HEAD}
export type Extra = { myKey: number; oauthFlow: "redirect" | "popup" };

export default {
  ownPasswordRoleCategories: ["admin", "user"],
  thirdPartyProviders: { twitter: true, google: true, yahoo: false, facebook: true },
  myKey: 1,
} satisfies AuthOverride<Extra>;
`;
  const { text, stops } = transformSource(source);
  assert.deepEqual(stops, []);
  assert.match(text, /loginEntries: \["google", "facebook", "twitter"\],\n  myKey: 1,/);
  assert.match(text, /export type Extra = \{ myKey: number; \};/);
  assert.doesNotMatch(text, /thirdPartyProviders|oauthFlow/);
});

test("true が 1 つも無い・loginEntries が既にある: thirdPartyProviders を行ごと消す", () => {
  const allFalse = `${HEAD}
export type Extra = Record<never, never>;

export default {
  thirdPartyProviders: { google: false, yahoo: false },
  ownPasswordRoleCategories: ["admin"],
} satisfies AuthOverride<Extra>;
`;
  assert.equal(
    transformSource(allFalse).text,
    `${HEAD}
export type Extra = Record<never, never>;

export default {
  ownPasswordRoleCategories: ["admin"],
} satisfies AuthOverride<Extra>;
`,
  );

  const both = `${HEAD}
export type Extra = Record<never, never>;

export default {
  loginEntries: ["line"],
  thirdPartyProviders: { google: true },
} satisfies AuthOverride<Extra>;
`;
  const result = transformSource(both);
  assert.match(result.text, /loginEntries: \["line"\],\n\} satisfies/);
  assert.match(result.done.join("\n"), /loginEntries が既にある/);
});

test("移し済み・上流の既定のまま: 何もしない", () => {
  const upstream = `${HEAD}
export type Extra = Record<never, never>;

export default {} satisfies AuthOverride<Extra>;
`;
  const result = transformSource(upstream);
  assert.equal(result.changed, false);
  assert.deepEqual(result.stops, []);
});

test("読めない形は書き換えずに止める", () => {
  const nonLiteral = `${HEAD}
const providers = { google: true };
export type Extra = { oauthFlow: "redirect" | "popup" } & { other: string };
export default {
  thirdPartyProviders: providers,
} satisfies AuthOverride<Extra>;
`;
  const result = transformSource(nonLiteral);
  assert.equal(result.changed, false);
  assert.equal(result.stops.length, 2);
  assert.match(result.stops.join("\n"), /オブジェクトの字面でない/);
  assert.match(result.stops.join("\n"), /Extra が型の字面でない/);

  const nonBoolean = `${HEAD}
export type Extra = Record<never, never>;
export default {
  thirdPartyProviders: { google: process.env.X === "1" },
} satisfies AuthOverride<Extra>;
`;
  const second = transformSource(nonBoolean);
  assert.equal(second.changed, false);
  assert.match(second.stops.join("\n"), /true \/ false の字面でない/);
});

test("run: リポのルートで dry-run は書かず、--apply で書く。ファイルが無ければすることなし", () => {
  const root = mkdtempSync(join(tmpdir(), "login-entries-"));
  try {
    assert.equal(run(root).missing, true);
    const path = join(root, TARGET);
    mkdirSync(dirname(path), { recursive: true });
    const source = `${HEAD}
export type Extra = Record<never, never>;
export default { thirdPartyProviders: { yahoo: true } } satisfies AuthOverride<Extra>;
`;
    writeFileSync(path, source);
    const dry = run(root);
    assert.equal(dry.changed, true);
    assert.equal(readFileSync(path, "utf8"), source);
    run(root, { apply: true });
    assert.match(readFileSync(path, "utf8"), /export default \{ loginEntries: \["yahoo"\] \} satisfies/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
