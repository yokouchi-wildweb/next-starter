// src/domains/core/auth/services/server/loginMethods/externalIdOwner.test.ts
//
// 受け口 externalIdOwners の読み手の検査(DB なし。一覧と門番は偽物)
// - 発行元の合う項目だけに聞き、最初に答えた利用者を返す / 誰も持たなければ null
// - 門番で閉じたドメインの項目は聞かない
// 実行: pnpm test src/domains/core/auth/services/server/loginMethods/externalIdOwner.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const asked: string[] = [];
const closed = new Set<string>();
const item = (domain: string, issuer: string, answers: Record<string, string>) => ({
  domain,
  name: domain,
  requires: [],
  plug: {
    issuer,
    ownerOf: async (subject: string) => {
      asked.push(`${domain}:${subject}`);
      return answers[subject] ?? null;
    },
  },
});

mock.module("@/domains/core/auth/extensions/externalIdOwners", {
  namedExports: {
    externalIdOwners: [
      item("other", "https://other.example", { S1: "u-other" }),
      item("closedOne", "https://idp.example", { S1: "u-closed" }),
      item("first", "https://idp.example", {}),
      item("second", "https://idp.example", { S1: "u-second" }),
    ],
  },
});
mock.module("@/featureGate", {
  namedExports: {
    gate: { plugs: <T extends { domain: string }>(list: T[]) => list.filter((entry) => !closed.has(entry.domain)) },
  },
});

let findExternalIdOwner: typeof import("./externalIdOwner").findExternalIdOwner;
before(async () => {
  ({ findExternalIdOwner } = await import("./externalIdOwner"));
});

beforeEach(() => {
  asked.length = 0;
  closed.clear();
  closed.add("closedOne");
});

test("発行元の合う項目だけに順に聞き、最初に答えた利用者を返す(閉じたドメインの項目は聞かない)", async () => {
  assert.equal(await findExternalIdOwner({ issuer: "https://idp.example", subject: "S1" }), "u-second");
  assert.deepEqual(asked, ["first:S1", "second:S1"]);
});

test("誰も持たなければ null", async () => {
  assert.equal(await findExternalIdOwner({ issuer: "https://idp.example", subject: "S9" }), null);
  assert.equal(await findExternalIdOwner({ issuer: "https://none.example", subject: "S1" }), null);
});
