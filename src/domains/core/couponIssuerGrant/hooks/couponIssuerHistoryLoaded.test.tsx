// 発行者の利用履歴の isLoaded の検査(keepPreviousData の一覧。jsdom の上で SWR を本物のまま動かす)。
// - ページを移る間は前の結果を出すので true のまま
// - grantId が無くなったら、前の結果が data に残っていても false
// - 別の発行者に切り替えたら、読み終わるまで前の発行者の行も合計も出さない
// 実行: pnpm test src/domains/core/couponIssuerGrant/hooks/couponIssuerHistoryLoaded.test.tsx
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;

// 2 ページ目と発行者 g2 は終わらない取得(移っている途中を見る)
const history = (grantId: string, { page = 1 }: { page?: number }) =>
  page === 1 && grantId === "g1" ? Promise.resolve({ items: [{ id: "u1" }], total: 30 }) : new Promise(() => {});
mock.module("@/domains/core/couponIssuerGrant/services/client/couponIssuerGrantAdminClient", {
  namedExports: {
    fetchGrantListWithStats: async () => ({ items: [], total: 0, grandTotals: null, period: null }),
    fetchGrantStats: async () => null,
    fetchIssuerRewardHistory: history,
    fetchIssuerUsageHistory: history,
  },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let hooks: typeof import("./useCouponIssuerGrantAdmin");
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  hooks = await import("./useCouponIssuerGrantAdmin");
});
after(() => dom.window.close());

test("利用履歴・報酬履歴: ページを移る間は true のまま、grantId が無ければ前の結果が残っていても false", async () => {
  for (const name of ["useCouponIssuerUsageHistory", "useCouponIssuerRewardHistory"] as const) {
    const useHistory = hooks[name];
    type Result = { isLoaded: boolean; total: number; items: unknown[] };
    const latest: { current: Result | null } = { current: null };
    const report = (value: Result) => {
      latest.current = value;
    };
    const Probe = ({ grantId, page, report }: { grantId: string | null; page: number; report: (value: Result) => void }) => {
      report(useHistory(grantId, { page }));
      return null;
    };
    const root = createRoot(document.createElement("div"));
    const render = (grantId: string | null, page: number) =>
      act(async () => root.render(createElement(Probe, { grantId, page, report })));
    const now = () => [latest.current!.isLoaded, latest.current!.total];

    await render(null, 1);
    assert.deepEqual(now(), [false, 0], name);
    await render("g1", 1);
    assert.deepEqual(now(), [true, 30], name);
    await render("g1", 2);
    assert.deepEqual(now(), [true, 30], name);
    await render("g2", 1);
    assert.deepEqual(now(), [false, 0], name);
    assert.deepEqual(latest.current!.items, [], name);
    await render(null, 1);
    assert.equal(latest.current!.isLoaded, false, name);
    await act(async () => root.unmount());
  }
});
