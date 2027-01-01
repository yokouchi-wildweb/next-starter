// LoadPendingNotice(まだ読めていない内容の代わり)の検査。
// - 読み込み中 = InlineLoader / 失敗 = 理由 + 再読み込み / どちらでもない = 何も出さない
// - 失敗の後に読み直している間は理由を残し、ボタンを読み込み中にする
// - 理由はサーバーの文、無ければ fallbackMessage(生の英語の文は出さない)
// 実行: pnpm test src/components/Overlays/Loading(tsx + node:test、サーバー描画の文字列で比べる)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";

import { LoadPendingNotice, type LoadPendingNoticeProps } from "@/components/Overlays/Loading";
import { createHttpError } from "@/lib/errors";

const draw = (props: Partial<LoadPendingNoticeProps>) => {
  const el = createElement(LoadPendingNotice, {
    isLoading: false,
    error: undefined,
    fallbackMessage: "取得できませんでした",
    onReload: () => {},
    ...props,
  });
  return new JSDOM(renderToStaticMarkup(el)).window.document.body;
};

test("読み込み中は InlineLoader だけ、どちらでもなければ何も出さない", () => {
  const loading = draw({ isLoading: true });
  assert.equal(loading.querySelector('[role="status"]')?.textContent, "読み込み中");
  assert.equal(loading.querySelector("button"), null);
  assert.equal(draw({}).innerHTML, "");
});

test("失敗は理由と再読み込み。生の文は出さず、サーバーの文は出す", () => {
  const raw = draw({ error: new Error("Network Error") });
  assert.equal(raw.querySelector('[role="alert"] p')?.textContent, "取得できませんでした");
  assert.equal(raw.querySelector("button")?.textContent, "再読み込み");
  assert.equal(raw.querySelector("button")?.disabled, false);
  const server = draw({ error: createHttpError({ message: "権限がありません" }), reloadLabel: "再試行" });
  assert.equal(server.querySelector("p")?.textContent, "権限がありません");
  assert.equal(server.querySelector("button")?.textContent, "再試行");
});

test("失敗の後に読み直している間は理由が残り、ボタンが読み込み中になる", () => {
  const body = draw({ error: new Error("x"), isLoading: true });
  assert.equal(body.querySelector("p")?.textContent, "取得できませんでした");
  assert.equal(body.querySelector("button")?.disabled, true);
  assert.equal(body.querySelector("button")?.getAttribute("aria-busy"), "true");
});
