// 送信一覧の絞り込みの札の印(data-slot)の検査: 本物の Button で描いて、札と「すべて解除」の印が DOM に出る(fork の CSS が狙う)
// 実行: pnpm test src/domains/core/messaging/components/common/DispatchFilterChips
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { DispatchFilterChips } from ".";

const chip = (key: string) => ({ key, label: "種別", value: key, onRemove: () => {} });
const count = (html: string, slot: string) => html.split(`data-slot="${slot}"`).length - 1;

test("札ごとの印と「すべて解除」の印が出る", () => {
  const html = renderToStaticMarkup(createElement(DispatchFilterChips, { chips: [chip("a"), chip("b")], onClearAll: () => {} }));
  assert.equal(count(html, "dispatch-filter-chips"), 1);
  assert.equal(count(html, "dispatch-filter-chip"), 2);
  assert.equal(count(html, "dispatch-filter-clear"), 1);
  assert.equal(count(html, "button"), 0, "既定の印のままのボタンが無い");
});
