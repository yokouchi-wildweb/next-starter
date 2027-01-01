// useCoinPurchase の失敗の文の検査(jsdom の上でフックを動かす。購入開始 API と決済の SDK は偽物で、実際の決済は呼ばない):
// - どの起動方式のどの失敗も「購入処理の開始に失敗しました」。生の文は画面に出さず、executePaymentLaunch の error.cause に残る
// - 購入開始 API のサーバーの文はそのまま出す
// - 読み込み・起動に失敗しても、押し直せば読み直して買える。PayPal の覆いはどの失敗でも残らない
// - 利用者が閉じた時は文を出さず、もう一度押せる。拒否は拒否の文
// 実行: pnpm test src/domains/core/purchaseRequest/hooks/useCoinPurchase.render.test.tsx
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import)
import { after, afterEach, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { createElement, useEffect } from "react";
import { JSDOM } from "jsdom";

import { createHttpError } from "@/lib/errors";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;
const sdkWindow = dom.window as unknown as { paypal?: unknown; Paidy?: unknown };

const START_FAILED = "購入処理の開始に失敗しました";

/** 購入開始 API の答え(起動の指示)。投げる時は関数で */
let initiate: () => unknown = () => ({});
let initiateCalls = 0;
mock.module(pathToFileURL(require.resolve("../services/client/purchaseRequestClient")).href, {
  namedExports: {
    initiatePurchase: async () => {
      initiateCalls += 1;
      return { requestId: "r1", successUrl: "", cancelUrl: "", instruction: initiate() };
    },
  },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let useCoinPurchase: typeof import("./useCoinPurchase").useCoinPurchase;
let executePaymentLaunch: typeof import("../services/client/launchers").executePaymentLaunch;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ useCoinPurchase } = await import("./useCoinPurchase"));
  ({ executePaymentLaunch } = await import("../services/client/launchers"));
});
after(() => dom.window.close());

let logged: ReturnType<typeof mock.method>;
beforeEach(() => {
  initiateCalls = 0;
  delete sdkWindow.paypal;
  delete sdkWindow.Paidy;
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  logged = mock.method(console, "error", () => {});
});
afterEach(() => logged.mock.restore());

/** 起動の処理が待ちに入るまで進める */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** フックを描いて 1 回押す。during = 起動の途中でする操作(スクリプトの失敗・閉じるボタンなど) */
async function press(during?: () => void) {
  const latest = {} as { current: ReturnType<typeof useCoinPurchase> };
  const Probe = () => {
    const value = useCoinPurchase({ amount: 100, paymentAmount: 100, paymentMethod: "credit_card" });
    useEffect(() => {
      latest.current = value;
    }, [value]);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
  const run = (inner?: () => void) =>
    act(async () => {
      const done = latest.current.purchase();
      await tick();
      inner?.();
      await done;
    });
  await run(during);
  return { latest, again: run };
}

const paypal = (config: Record<string, unknown>) => ({ type: "client_sdk", sdkName: "paypal", config });
const paypalConfig = (clientId: string) => ({ clientId, orderId: "o1", amount: 100, currency: "JPY" });
const paidyConfig = { publicKey: "pk", amount: 100 };

/** 足されたスクリプトの読み込みを失敗させる */
const failScript = () => {
  const script = document.head.querySelector("script");
  assert.ok(script, "スクリプトを足している");
  script.dispatchEvent(new dom.window.Event("error"));
};

/** 足されたスクリプトが読めた(install = SDK が window に入口を置く) */
const loadScript = (install: () => void) => () => {
  const scripts = document.head.querySelectorAll("script");
  assert.equal(scripts.length, 1, "失敗した要素が残っている");
  install();
  scripts[0]!.dispatchEvent(new dom.window.Event("load"));
};

/** PayPal の覆い */
const cover = () => document.body.querySelector('[role="dialog"]');

/** 偽の PayPal SDK。渡された操作を返す */
function fakePayPal(render: () => Promise<void> = async () => {}) {
  const captured: { actions?: { onError: (e: unknown) => void } } = {};
  sdkWindow.paypal = {
    Buttons: (actions: { onError: (e: unknown) => void }) => {
      captured.actions = actions;
      return { render };
    },
  };
  return captured;
}

const failures: { name: string; raw: RegExp; instruction: unknown; during?: () => void; setup?: () => void }[] = [
  { name: "paypal: スクリプトを読めない", raw: /PayPal JS SDK の読み込み/, instruction: paypal(paypalConfig("load-fails")), during: failScript },
  { name: "paypal: 設定が無い", raw: /config\.clientId が未指定/, instruction: paypal({}) },
  {
    name: "paypal: SDK が投げる",
    raw: /zoid destroyed/,
    instruction: paypal(paypalConfig("throws")),
    setup: () => {
      sdkWindow.paypal = {
        Buttons: () => {
          throw new Error("zoid destroyed all components");
        },
      };
    },
  },
  {
    name: "paidy: スクリプトを読めない",
    raw: /paidy\.js の読み込み/,
    instruction: { type: "client_sdk", sdkName: "paidy", config: paidyConfig },
    during: failScript,
  },
  { name: "client_sdk: ローダーが無い", raw: /"nope" のローダーが未登録/, instruction: { type: "client_sdk", sdkName: "nope", config: {} } },
  { name: "redirect: URL が空", raw: /LaunchRedirect\.url が空/, instruction: { type: "redirect", url: "" } },
  { name: "知らない起動方式", raw: /"qr_poll" に対応するハンドラ/, instruction: { type: "qr_poll" } },
];

for (const { name, raw, instruction, during, setup } of failures) {
  test(`${name} → 画面の文。生の失敗はコンソール`, async () => {
    setup?.();
    initiate = () => instruction;
    const { latest } = await press(during);
    assert.equal(latest.current.error, START_FAILED);
    assert.equal(latest.current.isLoading, false);
    assert.equal(cover(), null, "覆いが残っている");
    const entry = logged.mock.calls.find((call) => String(call.arguments[0]).startsWith("[launch]"));
    assert.match(String((entry?.arguments[1] as Error)?.message), raw);
  });
}

test("executePaymentLaunch の失敗は HttpError で、元の失敗は cause に残る", async () => {
  const context = { purchaseRequestId: "r1", successUrl: "", cancelUrl: "" };
  const result = await executePaymentLaunch({ type: "redirect", url: "" } as never, context);
  assert.ok(result.kind === "failed");
  assert.equal(result.error.message, "決済を開始できませんでした");
  assert.equal(result.error.isFallbackMessage, true);
  assert.match(String((result.error.cause as Error).message), /LaunchRedirect\.url が空/);
});

test("購入開始 API のサーバーの文はそのまま、通信の失敗は画面の文", async () => {
  initiate = () => {
    throw createHttpError({ message: "この金額では購入できません", status: 400 });
  };
  assert.equal((await press()).latest.current.error, "この金額では購入できません");
  initiate = () => {
    throw new Error("Network Error");
  };
  assert.equal((await press()).latest.current.error, START_FAILED);
});

test("利用者が閉じた時は文を出さず、もう一度押せる", async () => {
  fakePayPal();
  initiate = () => paypal(paypalConfig("closed"));
  const close = () => document.body.querySelector<HTMLButtonElement>('button[aria-label="閉じる"]')!.click();
  const { latest, again } = await press(close);
  assert.equal(latest.current.error, null);
  assert.equal(latest.current.isLoading, false);
  await again(close);
  assert.equal(initiateCalls, 2);
  assert.equal(latest.current.error, null);
});

test("拒否は拒否の文(生の理由は出さない)", async () => {
  const captured = fakePayPal();
  initiate = () => paypal(paypalConfig("rejected"));
  const { latest } = await press(() => captured.actions!.onError(new Error("INSTRUMENT_DECLINED")));
  assert.equal(latest.current.error, "PayPal でエラーが発生しました");
  assert.equal(latest.current.isLoading, false);
});

/** 承認まで進む偽の SDK。確定 API も偽物(本物の決済は呼ばない) */
type Approve = { onApprove: (data: { orderID: string }) => void };
const approvingPayPal = () => {
  sdkWindow.paypal = {
    Buttons: (actions: Approve) => ({ render: async () => actions.onApprove({ orderID: "o1" }) }),
  };
};
const approvingPaidy = () => {
  sdkWindow.Paidy = {
    configure: ({ closed }: { closed: (result: unknown) => void }) => ({
      launch: () => closed({ id: "pay_1", status: "authorized" }),
    }),
  };
};
const paidy = { type: "client_sdk", sdkName: "paidy", config: paidyConfig };

const retries: { name: string; instruction: unknown; fail: () => void; recover: () => void; confirm: string }[] = [
  {
    name: "paypal: スクリプトを読めない",
    instruction: paypal(paypalConfig("retry-load")),
    fail: failScript,
    recover: loadScript(approvingPayPal),
    confirm: "/api/wallet/purchase/r1/paypal/confirm",
  },
  {
    name: "paypal: 読めたのに入口が無い",
    instruction: paypal(paypalConfig("retry-no-global")),
    fail: loadScript(() => {}),
    recover: loadScript(approvingPayPal),
    confirm: "/api/wallet/purchase/r1/paypal/confirm",
  },
  {
    name: "paidy: スクリプトを読めない",
    instruction: paidy,
    fail: failScript,
    recover: loadScript(approvingPaidy),
    confirm: "/api/wallet/purchase/r1/paidy/confirm",
  },
];

for (const { name, instruction, fail, recover, confirm } of retries) {
  test(`${name} → 押し直すと読み直して成功`, async () => {
    const fetched = mock.method(globalThis, "fetch", async () => new Response("{}"));
    try {
      initiate = () => instruction;
      const { latest, again } = await press(fail);
      assert.equal(latest.current.error, START_FAILED);
      assert.equal(document.head.querySelector("script"), null);
      await again(recover);
      assert.equal(latest.current.error, null);
      assert.equal(cover(), null);
      assert.deepEqual(fetched.mock.calls.map((call) => call.arguments[0] as unknown), [confirm]);
    } finally {
      fetched.mock.restore();
    }
  });
}

const broken: { name: string; buttons: (actions: { onError: (e: unknown) => void }) => unknown; error: string }[] = [
  {
    name: "ボタンを作る途中に投げる",
    buttons: () => {
      throw new Error("zoid");
    },
    error: START_FAILED,
  },
  {
    name: "描く時に投げる",
    buttons: () => ({
      render: () => {
        throw new Error("zoid");
      },
    }),
    error: START_FAILED,
  },
  { name: "描画が失敗で終わる", buttons: () => ({ render: () => Promise.reject(new Error("zoid")) }), error: "PayPal ボタンの表示に失敗しました" },
  {
    name: "作る途中に onError",
    buttons: (actions) => {
      actions.onError(new Error("zoid"));
      return { render: () => assert.fail("終わった後に描いた") };
    },
    error: "PayPal でエラーが発生しました",
  },
];

for (const { name, buttons, error } of broken) {
  test(`paypal: ${name} → 覆いが消えて文が出て、押し直すと成功`, async () => {
    const fetched = mock.method(globalThis, "fetch", async () => new Response("{}"));
    try {
      sdkWindow.paypal = { Buttons: buttons };
      initiate = () => paypal(paypalConfig("broken"));
      const { latest, again } = await press();
      assert.equal(latest.current.error, error);
      assert.equal(cover(), null);
      approvingPayPal();
      await again();
      assert.equal(latest.current.error, null);
      assert.equal(cover(), null);
      assert.equal(fetched.mock.callCount(), 1);
    } finally {
      fetched.mock.restore();
    }
  });
}

test("paidy: 起動が投げる → 文が出て、押し直すと成功", async () => {
  const fetched = mock.method(globalThis, "fetch", async () => new Response("{}"));
  try {
    sdkWindow.Paidy = {
      configure: () => {
        throw new Error("paidy broke");
      },
    };
    initiate = () => paidy;
    const { latest, again } = await press();
    assert.equal(latest.current.error, START_FAILED);
    approvingPaidy();
    await again();
    assert.equal(latest.current.error, null);
    assert.equal(fetched.mock.callCount(), 1);
  } finally {
    fetched.mock.restore();
  }
});
