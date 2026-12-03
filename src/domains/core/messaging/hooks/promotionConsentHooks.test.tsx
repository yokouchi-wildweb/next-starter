// 宣伝のメールの同意の hook usePromotionConsent と部品 PromotionConsentCheckbox の検査(jsdom の上で描く。client service は偽物)。
// - hook: 門・状態・文言を読み、grant(surface) は client を呼んで応答をそのままキャッシュに書く(取り直さない)
// - 部品: チェックの往復(呼び手の値で描き、押すと onCheckedChange)
// 実行: pnpm test src/domains/core/messaging/hooks/promotionConsentHooks.test.tsx
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, useState } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.MouseEvent = dom.window.MouseEvent;
g.getComputedStyle = dom.window.getComputedStyle;
g.IS_REACT_ACT_ENVIRONMENT = true;

let reads = 0;
const grants: string[] = [];
mock.module("@/domains/core/messaging/services/client/promotionConsentClient", {
  namedExports: {
    getPromotionConsent: async () => {
      reads += 1;
      return { open: true, state: null, text: "キャンペーン情報を受け取る" };
    },
    grantPromotionConsent: async (surface: string) => {
      grants.push(surface);
      return { open: true, state: "granted", text: "キャンペーン情報を受け取る" };
    },
  },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let SWRConfig: typeof import("swr").SWRConfig;
let usePromotionConsent: typeof import("./index").usePromotionConsent;
let PromotionConsentCheckbox: typeof import("../components/PromotionConsentCheckbox").PromotionConsentCheckbox;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ SWRConfig } = await import("swr"));
  ({ usePromotionConsent } = await import("./index"));
  ({ PromotionConsentCheckbox } = await import("../components/PromotionConsentCheckbox"));
});
after(() => dom.window.close());
beforeEach(() => {
  reads = 0;
  grants.length = 0;
});

const mount = async (element: ReturnType<typeof createElement>) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(SWRConfig, { value: { provider: () => new Map(), dedupingInterval: 0 } }, element)));
  return { container, unmount: () => act(async () => root.unmount()) };
};

test("usePromotionConsent: 読み、grant は応答をキャッシュに書く(取り直さない)", async () => {
  let current: ReturnType<typeof usePromotionConsent> | null = null;
  function Probe() {
    current = usePromotionConsent();
    return null;
  }
  const view = await mount(createElement(Probe));
  assert.deepEqual([current!.open, current!.state, current!.text], [true, null, "キャンペーン情報を受け取る"]);
  await act(async () => {
    await current!.grant("mypage.campaign");
  });
  assert.deepEqual(grants, ["mypage.campaign"]);
  assert.equal(current!.state, "granted");
  assert.equal(reads, 1);
  await view.unmount();
});

test("PromotionConsentCheckbox: 呼び手の値で描き、押すと onCheckedChange(既定オフは呼び手)", async () => {
  const changes: boolean[] = [];
  function Form() {
    const [checked, setChecked] = useState(false);
    return createElement(PromotionConsentCheckbox, {
      checked,
      onCheckedChange: (next: boolean) => {
        changes.push(next);
        setChecked(next);
      },
      label: "キャンペーン情報を受け取る",
      name: "promotionConsent",
    });
  }
  const view = await mount(createElement(Form));
  const box = view.container.querySelector('[data-slot="promotion-consent-checkbox"] button[role="checkbox"]') as HTMLButtonElement;
  assert.equal(box.getAttribute("aria-checked"), "false");
  assert.match(view.container.textContent ?? "", /キャンペーン情報を受け取る/);
  await act(async () => box.click());
  assert.equal(box.getAttribute("aria-checked"), "true");
  await act(async () => box.click());
  assert.deepEqual(changes, [true, false]);
  await view.unmount();
});
