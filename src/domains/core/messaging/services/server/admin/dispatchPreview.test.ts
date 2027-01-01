// src/domains/core/messaging/services/server/admin/dispatchPreview.test.ts
// 送信のプレビューで描けない送信チャンネルの文: DomainError はその文、生の失敗は決まった文(元は記録)。要約を作れない理由にも生の文を入れない
// 実行: pnpm test src/domains/core/messaging/services/server/admin/dispatchPreview.test.ts
import { mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";
import { defineMessageLayout, type MessageLayout } from "@/lib/messaging";

import { adminDispatchPreview, type AdminDispatchPreviewDeps } from "./dispatchPreview";
import { layoutChannelView } from "./layoutChannelView";

const layout = defineMessageLayout({
  key: "card",
  label: "カード",
  fields: { title: { type: "line", label: "題", required: true } },
  summary: (values) => ({ title: values.title ?? "", body: "", shortBody: "" }),
}) as MessageLayout;

const deps = {
  context: () => ({ actorType: "system" }),
  roleCategoryOf: async () => null,
  findDispatch: async () => ({ id: "d1", layout: "card", values: { title: "題" }, vars: {} }),
  resolve: async () => ({ resolved: { key: "m", layout: "card", values: { title: "題" }, channels: ["email", "inApp"] } }),
  layouts: { card: layout },
  buildContent: async (_resolved: unknown, channel: string) => {
    throw channel === "email" ? new DomainError("描き方がありません") : new Error("Cannot read properties of undefined");
  },
  renderValue: (value: unknown) => value,
  toVariableMap: () => ({}),
  varCatalog: () => [],
  commonValues: () => ({}),
  honoursPreferences: () => false,
  channelLabel: () => null,
  channelPreview: () => null,
} as unknown as AdminDispatchPreviewDeps;

test("描けない送信チャンネルの文", async () => {
  const logged = mock.method(console, "error", () => {});
  const preview = await adminDispatchPreview(deps, "d1");
  const view = layoutChannelView({ ...layout, summary: () => { throw new Error("raw"); } } as MessageLayout, { title: "題" }, "email");
  logged.mock.restore();
  assert.deepEqual(preview.channels.map((c) => c.cannotRender), ["描き方がありません", "この送信方法の表示を作れませんでした"]);
  assert.equal(view.cannotRender, "レイアウト「カード」の要約を作れません");
  assert.equal(logged.mock.callCount(), 3);
});
