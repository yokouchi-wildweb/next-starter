// プレビューの欄の印(previewMarkers)の検査(DB 不要)
// - 欄の文字を印で包み、描いた HTML で <span data-field> に置き換える。タグの中・<head> の印は消すだけ
// - span はいつも入れ子を守る: 欄を分けて描く(最初の行だけ <strong>)と、要素の閉じの前で span を閉じ、後で開き直す
// 実行: pnpm test src/domains/core/messaging/services/server/overrides/previewMarkers.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import type { MessageLayout } from "@/lib/messaging";

import { applyPreviewMarkers, stripPreviewMarkers, wrapPreviewValues } from "./previewMarkers";

const layout = { fields: { notYou: { type: "paragraph" }, heading: { type: "line" } } } as unknown as MessageLayout;
const wrap = (values: Record<string, string>) => wrapPreviewValues(layout, values) as Record<string, string>;

test("1 つの要素に入る欄: span が欄の文字を包む", () => {
  const { heading } = wrap({ heading: "見出し" });
  assert.equal(applyPreviewMarkers(`<h1>${heading}</h1>`), '<h1><span data-field="heading">見出し</span></h1>');
});

test("分けて描いた欄: <strong> の閉じの前で閉じ、後で開き直す(入れ子が崩れない)", () => {
  const { notYou } = wrap({ notYou: "お心当たりがない場合:\nご連絡ください。\nお問い合わせ先: a@example.com" });
  const [first, ...rest] = notYou.split("\n");
  const html = `<p><strong>${first}</strong>${rest.map((line) => `<br/>${line}`).join("")}</p>`;
  assert.equal(
    applyPreviewMarkers(html),
    '<p><strong><span data-field="notYou">お心当たりがない場合:</span></strong><span data-field="notYou"><br/>ご連絡ください。<br/>お問い合わせ先: a@example.com</span></p>',
  );
});

test("タグの中・<head> の印は消すだけ、文字だけのプレビューは印を消す", () => {
  const { heading } = wrap({ heading: "題" });
  assert.equal(applyPreviewMarkers(`<head><title>${heading}</title></head><p title="${heading}">x</p>`), '<head><title>題</title></head><p title="題">x</p>');
  assert.equal(stripPreviewMarkers(heading), "題");
});
