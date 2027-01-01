// 送信の一覧(AdminDispatchList)と、一覧の上に開く送信の詳細のモーダル(AdminDispatchDetailModal、D130)の検査。
// jsdom の上で描く。hook・入力・モーダル・next/navigation・送るモーダル・送信の操作は偽物(next/navigation の検索の値は差し替えられる)。
// D46: 運営する人に鍵を打たせず見せない
// - 一覧: 定義の鍵の欄が無い / カテゴリーの選びは種別を選ぶまで押せず、選ぶとその種別のカテゴリー(表示名)/ 行に種別・カテゴリー・送信方法の表示名
// - 一覧の行は ?dispatch=<id> の住所(ほかの検索の値は残す)。?dispatch があれば一覧の上にモーダルが開き、閉じると ?dispatch を外す
//   (URL を直に開いた時 = 置き換え、行から開いた時 = 「戻る」)
// - 詳細(基本情報のタブ): 種別・カテゴリーの表示名、送り元は表示名がある時だけ、送った人は名前、出どころの行
//   (テンプレート v<n>・消したテンプレートは「削除されたテンプレート(v<n>)」、テンプレートでない送信はテンプレートと出さない)、定義の鍵・送り元の鍵・送信チャンネルの鍵は出ない
// - 詳細のタブ: サービス内通知を含む送信は「既読した利用者」のタブも出る(D210)
// - 詳細(送信状況のタブ): 配達は利用者の名前、利用者の id・お知らせの宛先は出さず、表に無い符号は決まった文
// - 詳細(左のペインのプレビュー): 前の形の送信の本文を送信チャンネルごとに(生の JSON は出さない)
// - グループ宛ての送信: 一覧の行と詳細にグループの名前(名前が無ければ「グループ」)、id は出さない
// - 詳細の「同じ内容で送る」: 自由連絡の送信(sameAs が null でない)で門 messagingBroadcast が開の時だけ、送るモーダルを sameAs で開く(D193)
// 実行: pnpm test src/domains/core/messaging/components/AdminDispatchList/AdminDispatchList.test.tsx
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, type ReactNode } from "react";
import { JSDOM } from "jsdom";

import type { AdminDeliveryRow, AdminDispatchDetail } from "@/domains/core/messaging/services/client/adminMessagingClient";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.MouseEvent = dom.window.MouseEvent;
g.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
g.IS_REACT_ACT_ENVIRONMENT = true;
g.IntersectionObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
// 行は <a href> の偽物。jsdom の移動(未実装)をさせない
dom.window.document.addEventListener("click", (event) => event.preventDefault());

// next/navigation: 住所と検索の値は検査が差し替える(useDispatchDetailParam が読む)
const nav = { pathname: "/admin/messaging", search: "" };
mock.module("next/navigation", {
  namedExports: {
    usePathname: () => nav.pathname,
    useSearchParams: () => new URLSearchParams(nav.search),
    useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, refresh: () => {}, prefetch: () => {} }),
    useParams: () => ({}),
    useSelectedLayoutSegments: () => [],
    redirect: () => {},
    notFound: () => {},
  },
});
// @/lib/unsavedGuard の router(モーダルを閉じる時の戻る・置き換えを記録する)
const routerCalls: string[] = [];
const noop = () => {};
mock.module("@/lib/unsavedGuard", {
  namedExports: {
    useRouter: () => ({
      push: (href: string) => void routerCalls.push(`push:${href}`),
      replace: (href: string) => void routerCalls.push(`replace:${href}`),
      back: () => void routerCalls.push("back"),
      refresh: noop,
      prefetch: noop,
      forward: noop,
    }),
    UnsavedGuardProvider: ({ children }: { children?: ReactNode }) => children ?? null,
    useLinkNavigateJudge: () => null,
    useUnsavedGuard: () => ({ setSource: noop, clearSource: noop }),
    useUnsavedSource: noop,
    useUnsavedSourceFactory: () => noop,
    useUnsavedTasks: () => ({ track: noop }),
    NAVIGATION_PORT_ATTR: "data-navigation-port",
    UNSAVED_REASONS: [],
    pickConfirmReason: () => null,
  },
});

type SelectProps = { id?: string; options?: { value: string; label: string }[]; disabled?: boolean; placeholder?: string };
const selects: Record<string, SelectProps> = {};
mock.module("@/components/Input/DateInput", {
  namedExports: {
    DateInput: () => createElement("input"),
  },
});
mock.module("@/components/Input/DatetimeInput", {
  namedExports: {
    DatetimeInput: () => createElement("input"),
  },
});
mock.module("@/components/Input/SwitchInput", {
  namedExports: {
    // 一覧の選択(lib/tableSuite の BulkActionBar、J109)の「選択モード」の切り替え
    SwitchInput: (props: { label?: string }) => createElement("input", { type: "checkbox", "aria-label": props.label }),
  },
});
mock.module("@/components/Input/BooleanCheckboxInput", {
  namedExports: {
    BooleanCheckboxInput: (props: { name?: string; label?: ReactNode }) =>
      createElement("label", { "data-name": props.name }, createElement("input", { type: "checkbox" }), props.label),
  },
});
mock.module("@/components/Input/Input", {
  namedExports: {
    Input: (props: { id?: string }) => createElement("input", { id: props.id }),
  },
});
mock.module("@/components/Input/Select", {
  namedExports: {
    SelectInput: (props: SelectProps) => {
      if (props.id) selects[props.id] = props;
      return createElement("span", { id: props.id });
    },
  },
});
// 送った側の切り替え: 選択肢を残す
const radios: Record<string, { options?: { value: string; label: string }[]; value?: unknown }> = {};
mock.module("@/components/Input/RadioGroupInput", {
  namedExports: {
    RadioGroupInput: (props: { name?: string; options?: { value: string; label: string }[]; value?: unknown }) => {
      if (props.name) radios[props.name] = props;
      return createElement("span", { "data-name": props.name });
    },
  },
});
// 絞り込みの Popover: 中の欄も描く(開閉は検査しない)
mock.module("@/components/Overlays/Popover", {
  namedExports: {
    Popover: (props: { trigger?: ReactNode; children?: ReactNode }) =>
      createElement("div", { "data-testid": "popover" }, props.trigger, props.children),
  },
});
mock.module("@/components/Button/Button", {
  namedExports: {
    Button: (props: { children?: ReactNode; onClick?: () => void }) => createElement("button", { type: "button", onClick: props.onClick }, props.children),
  },
});
mock.module("@/components/Button/LinkButton", {
  namedExports: {
    LinkButton: (props: { href: string; children?: ReactNode }) => createElement("a", { href: props.href }, props.children),
  },
});
mock.module("@/components/Navigation/Link", {
  namedExports: {
    Link: (props: { href: string; children?: ReactNode; "data-slot"?: string }) =>
      createElement("a", { href: props.href, "data-slot": props["data-slot"] }, props.children),
  },
});
// Modal・StateTabs は Radix(portal・focus・tabs)を jsdom で動かさない偽物: 題・中身・下の帯・閉じるボタン / タブの見出し(押すと onValueChange)と中身
mock.module("@/components/Overlays/Modal", {
  defaultExport: (props: { open: boolean; title?: ReactNode; children?: ReactNode; footer?: ReactNode; onOpenChange: (open: boolean) => void }) =>
    props.open
      ? createElement(
          "section",
          { "data-testid": "modal" },
          createElement("h2", null, props.title),
          props.children,
          props.footer,
          createElement("button", { type: "button", "data-testid": "modal-close", onClick: () => props.onOpenChange(false) }, "閉じる"),
        )
      : null,
});
mock.module("@/components/Navigation/StateTabs", {
  namedExports: {
    StateTabs: (props: {
      tabs: readonly { value: string; label: ReactNode }[];
      value?: string;
      onValueChange?: (value: string) => void;
      ariaLabel?: string;
      children?: ReactNode;
    }) =>
      createElement(
        "div",
        null,
        createElement(
          "nav",
          { "aria-label": props.ariaLabel },
          props.tabs.map((tab) =>
            createElement("button", { key: tab.value, type: "button", "data-tab": tab.value, onClick: () => props.onValueChange?.(tab.value) }, tab.label),
          ),
        ),
        props.children,
      ),
    StateTabsContent: (props: { children?: ReactNode }) => props.children ?? null,
  },
});
let broadcastOpen = false;
let analyticsOpen = false;
mock.module("@/featureGate/client", {
  namedExports: {
    useGate: () => ({
      enabled: (name: string) => (name === "messagingBroadcast" ? broadcastOpen : name === "messagingAnalytics" ? analyticsOpen : false),
      plugs: <T,>(items: readonly T[]) => [...items],
    }),
  },
});
// 集計の口(既読数の列、ui.readCount): 呼ばれた値を残す。d1 だけ集計の行がある(d2 は予約などで行が無い =「-」)
const analyticsCalls: Record<string, unknown>[] = [];
let analyticsFails = false;
mock.module("@/domains/core/analytics/services/client/messagingAnalyticsClient", {
  namedExports: {
    fetchMessagingDispatches: async (params: Record<string, unknown>) => {
      analyticsCalls.push(params);
      if (analyticsFails) throw new Error("x");
      const ids = (params.dispatchIds as string[] | undefined) ?? [];
      return {
        items: ids.filter((id) => id === "d1").map((dispatchId) => ({ dispatchId, metrics: { read: 1234 } })),
        nextCursor: null,
        dispatchesEnabled: true,
        trackingEnabled: true,
      };
    },
  },
});
// 送るモーダルは偽物: 印を描き、受けた mode を控える
const sendModes: unknown[] = [];
mock.module("@/domains/core/messaging/components/MessageSendModal", {
  namedExports: {
    MessageSendModal: (props: { mode: { type: string } }) => {
      sendModes.push(props.mode);
      return createElement("span", { "data-send-modal": props.mode.type });
    },
  },
});
mock.module("@/domains/core/messaging/components/common/DispatchOperations", { namedExports: { DispatchOperations: () => null } });

const DISPATCH: AdminDispatchDetail = {
  id: "d1",
  messageKey: "messaging.adminMarketing",
  kind: "promotion",
  category: "campaign",
  source: "messaging.adminBulk",
  status: "completed",
  channels: ["email", "inApp"],
  headings: { email: "春のセール" },
  recipientCount: 2,
  channelCounts: { email: { targeted: 1, sent: 1, failed: 0, suppressed: 0, skipped_no_address: 0, skipped_throttled: 0 } },
  actor: { id: "a1", type: "admin" },
  isTest: false,
  createdAt: "2026-11-01T00:00:00.000Z",
  completedAt: null,
  scheduledAt: null,
  deletedAt: null,
  targetGroup: null,
  record: null,
  target: null,
  tags: [],
  reason: null,
  metadata: null,
  templateId: null,
  templateVersion: null,
  templateDeleted: false,
  templateEdited: false,
  editedFields: null,
  content: null,
  targetUserIds: null,
  sourceLabel: null,
  definitionLabel: null,
  actorName: "管理者 A",
  body: null,
  vars: null,
  sameAs: null,
  operations: {
    canDelete: { allowed: true, reason: null },
    canResend: { allowed: false, reason: "no_failed", mode: null, failed: 0, unknown: 0 },
    canContinue: { allowed: false, reason: "not_processing" },
    canEdit: { allowed: false, reason: "not_scheduled", content: { allowed: false, reason: "not_scheduled" } },
  },
};
const delivery = (over: Partial<AdminDeliveryRow> & Pick<AdminDeliveryRow, "id">): AdminDeliveryRow => ({
  recipientKey: "user:x",
  userId: null,
  userName: null,
  address: null,
  channel: "email",
  status: "sent",
  reason: null,
  errorCode: null,
  attempts: 1,
  provider: null,
  targets: null,
  nextAttemptAt: null,
  sentAt: null,
  deliveredAt: null,
  failedAt: null,
  openedAt: null,
  clickedAt: null,
  complainedAt: null,
  createdAt: "2026-11-01T00:00:00.000Z",
  vars: null,
  body: null,
  ...over,
});

let kind = "";
let sentBy: "admin" | "system" = "admin";
let listItems: AdminDispatchDetail[] = [DISPATCH];
mock.module("@/domains/core/messaging/hooks/useAdminDispatchFilters", {
  namedExports: {
    useAdminDispatchFilters: () => ({
      filters: { sentBy: "admin" },
      detailCount: kind ? 1 : 0,
      clearAll: noop,
      fields: {
        sentBy,
        setSentBy: noop,
        period: "all",
        setPeriod: noop,
        fromDate: "",
        setFromDate: noop,
        toDate: "",
        setToDate: noop,
        kind,
        setKind: noop,
        category: "",
        setCategory: noop,
        channel: "",
        setChannel: noop,
        status: "",
        setStatus: noop,
        source: "",
        setSource: noop,
        actor: "",
        setActor: noop,
        subject: "",
        setSubject: noop,
      },
    }),
    DISPATCH_SUBJECT_QUERY_MAX: 100,
  },
});
// 絞りの選択肢(送り元は表示名、送った人は名前。鍵・id は値にだけ)
mock.module("@/domains/core/messaging/hooks/useAdminDispatchFilterOptions", {
  namedExports: {
    useAdminDispatchFilterOptions: () => ({
      sourceOptions: [{ value: "messaging.admin.free", label: "管理画面からの送信" }],
      actorOptions: [{ value: "11111111-1111-4111-8111-111111111111", label: "運営 太郎" }],
      loaded: true,
      error: null,
      isLoading: false,
    }),
  },
});
mock.module("@/domains/core/messaging/hooks/useAdminDispatches", {
  namedExports: {
    useAdminDispatches: () => ({
      items: listItems,
      isInitialLoading: false,
      isFetchingMore: false,
      hasMore: false,
      error: null,
      sentinelRef: noop,
      retry: noop,
      revalidate: noop,
    }),
  },
});
const CATS = [
  { key: "campaign", label: "キャンペーン", kind: "promotion" },
  { key: "operatorDirect", label: "運営からのご連絡", kind: "direct" },
];
mock.module("@/domains/core/messaging/hooks/useAdminDispatchCategories", {
  namedExports: {
    useAdminDispatchCategories: () => ({
      categories: CATS,
      loaded: true,
      error: null,
      isLoading: false,
      optionsOf: (k: string) => CATS.filter((c) => c.kind === k).map((c) => ({ value: c.key, label: c.label })),
      labelOf: (key: string | null) => CATS.find((c) => c.key === key)?.label ?? null,
    }),
  },
});
let detail: AdminDispatchDetail = { ...DISPATCH };
let deliveryItems: AdminDeliveryRow[] = [];
mock.module("@/domains/core/messaging/hooks/useAdminDispatchDetail", {
  namedExports: {
    useAdminDispatchDetail: () => ({
      dispatch: detail,
      error: null,
      isLoading: false,
      // 送信の中身の無い送信(前の形)= プレビューは残した本文
      preview: null,
      deliveries: {
        items: deliveryItems,
        isInitialLoading: false,
        isFetchingMore: false,
        hasMore: false,
        error: null,
        sentinelRef: noop,
        retry: noop,
        revalidate: noop,
      },
      deliveryFilters: { status: "", setStatus: noop, channel: "", setChannel: noop },
      includeUnknown: false,
      setIncludeUnknown: noop,
      remove: async () => {},
      deleteSummary: null,
      deleteSummaryLoading: false,
      deleteSummaryError: null,
      setDeleteConfirmOpen: noop,
      resend: async () => {},
      continueDispatch: async () => {},
    }),
  },
});

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let AdminDispatchList: typeof import("./index").AdminDispatchList;
let AdminDispatchDetailModal: typeof import("../AdminDispatchDetailModal").AdminDispatchDetailModal;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ AdminDispatchList } = await import("./index"));
  ({ AdminDispatchDetailModal } = await import("../AdminDispatchDetailModal"));
});
after(() => dom.window.close());
beforeEach(() => {
  kind = "";
  sentBy = "admin";
  nav.search = "";
  routerCalls.length = 0;
  detail = { ...DISPATCH };
  deliveryItems = [];
  listItems = [DISPATCH];
  broadcastOpen = false;
  analyticsOpen = false;
  analyticsCalls.length = 0;
  sendModes.length = 0;
});

const render = async (element: ReturnType<typeof createElement>) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  return {
    container,
    text: () => container.textContent ?? "",
    rerender: (next: ReturnType<typeof createElement>) => act(async () => root.render(next)),
    click: (el: Element | null | undefined) =>
      act(async () => {
        assert.ok(el, "押す物がある");
        el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
      }),
    unmount: () => act(async () => root.unmount()),
  };
};
/** 送信の詳細のモーダルを開く(既定のタブ = 基本情報) */
const renderDetail = (dispatchId = "d1") => render(createElement(AdminDispatchDetailModal, { dispatchId, onClose: noop }));
/** 右のペインのタブを押してその中身の文 / プレビュー = 左のペイン(タブにせず常に出す、D248) */
const openTab = async (view: Awaited<ReturnType<typeof render>>, tab: "summary" | "deliveries" | "preview") => {
  if (tab === "preview") return view.container.querySelector('[data-slot="dispatch-detail-preview"]')?.textContent ?? "";
  await view.click(view.container.querySelector(`[data-tab="${tab}"]`));
  return view.container.querySelector('[data-slot="dispatch-detail-tabs"]')?.textContent ?? "";
};
const KEY_LIKE = /messaging\.admin|campaign|operatorDirect|\binApp\b|\bemail\b|\bpromotion\b/;

test("一覧: 定義の鍵の欄は無く、カテゴリーは種別を選ぶまで押せない。行は表示名で鍵を出さない", async () => {
  const view = await render(createElement(AdminDispatchList));
  assert.equal(view.container.querySelector("#dispatch-filter-key"), null);
  assert.equal(selects["dispatch-filter-category"].disabled, true);
  assert.deepEqual(selects["dispatch-filter-category"].options, []);
  assert.equal(selects["dispatch-filter-kind"].options?.length, 7);
  const text = view.text();
  assert.match(text, /プロモーション/, "種別の表示名");
  assert.match(text, /キャンペーン/);
  // 送信方法は送信チャンネルごとの札(表示名)
  const channels = [...view.container.querySelectorAll('[data-slot="row-meta"][aria-label="送信方法"] [data-slot="soft-badge"]')].map((el) => el.textContent);
  assert.deepEqual(channels, ["メール", "サービス内通知"]);
  assert.doesNotMatch(text, KEY_LIKE);
  await view.unmount();

  kind = "promotion";
  const chosen = await render(createElement(AdminDispatchList));
  assert.equal(selects["dispatch-filter-category"].disabled, false);
  assert.deepEqual(selects["dispatch-filter-category"].options, [{ value: "campaign", label: "キャンペーン" }]);
  await chosen.unmount();
});

test("既読数の列: 門 messagingAnalytics が閉なら集計の口を呼ばず列も出さない。開なら行の id で取り、値と「-」", async () => {
  listItems = [DISPATCH, { ...DISPATCH, id: "d2" }];
  const closed = await render(createElement(AdminDispatchList));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
  assert.equal(analyticsCalls.length, 0, "門が閉なら集計の口を呼ばない");
  assert.equal(closed.container.querySelector('[data-slot="dispatch-read-count"]'), null);
  await closed.unmount();

  analyticsOpen = true;
  const open = await render(createElement(AdminDispatchList));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
  assert.equal(analyticsCalls.length, 1);
  assert.deepEqual(analyticsCalls[0], { dispatchIds: ["d1", "d2"] });
  const counts = [...open.container.querySelectorAll('[data-slot="dispatch-read-count"]')].map((el) => el.textContent);
  assert.deepEqual(counts, ["既読 1,234", "既読 -"]);
  await open.unmount();
});

test("既読数を読めなかった時: 前に読めた数は残し、新しい行は「取得できません」。一覧の上の再読み込みで直る", async () => {
  analyticsOpen = true;
  const wait = () => act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
  const texts = () => [...view.container.querySelectorAll('[data-slot="dispatch-read-count"]')].map((el) => el.textContent);
  listItems = [DISPATCH, { ...DISPATCH, id: "d3" }];
  const view = await render(createElement(AdminDispatchList));
  await wait();
  assert.deepEqual(texts(), ["既読 1,234", "既読 -"]);

  analyticsFails = true;
  listItems = [...listItems, { ...DISPATCH, id: "d4" }];
  await view.rerender(createElement(AdminDispatchList, { limit: 51 }));
  await wait();
  assert.deepEqual(texts(), ["既読 1,234", "既読 -", "既読 取得できません"]);
  assert.match(view.container.textContent ?? "", /既読数を取得できませんでした/);

  analyticsFails = false;
  const reload = [...view.container.querySelectorAll("button")].find((button) => button.textContent === "再読み込み")!;
  await act(async () => reload.click());
  await wait();
  assert.deepEqual(texts(), ["既読 1,234", "既読 -", "既読 -"]);
  await view.unmount();
});

test("一覧の絞り: 手動送信 / 自動送信の切り替え、送り元・送った人は表示名・名前の選択肢、件名の欄。自動送信は送った人の欄を出さない(D210)", async () => {
  const view = await render(createElement(AdminDispatchList));
  const side = radios["dispatch-filter-sent-by"];
  assert.deepEqual(side?.options?.map((option) => option.label), ["手動送信", "自動送信"]);
  assert.equal(side?.value, "admin", "既定 = 手動送信");
  assert.deepEqual(selects["dispatch-filter-source"].options, [{ value: "messaging.admin.free", label: "管理画面からの送信" }]);
  assert.deepEqual(selects["dispatch-filter-actor"].options, [{ value: "11111111-1111-4111-8111-111111111111", label: "運営 太郎" }]);
  assert.ok(view.container.querySelector("#dispatch-filter-subject"), "件名の欄");
  assert.equal(view.container.querySelector('[data-slot="dispatch-filter-chips"]'), null, "絞り込みが無ければ札を出さない");
  await view.unmount();

  sentBy = "system";
  delete selects["dispatch-filter-actor"];
  const auto = await render(createElement(AdminDispatchList));
  assert.equal(selects["dispatch-filter-actor"], undefined, "自動送信は送った人で絞らない");
  await auto.unmount();
});

test("一覧の絞り: かけている詳しい絞り込みは表示名の札で出る(鍵は出さない)", async () => {
  kind = "promotion";
  const view = await render(createElement(AdminDispatchList));
  const chips = view.container.querySelector('[data-slot="dispatch-filter-chips"]')?.textContent ?? "";
  assert.match(chips, /種別:プロモーション/);
  assert.match(chips, /すべて解除/);
  assert.doesNotMatch(chips, /promotion/);
  await view.unmount();
});

test("一覧: 行は ?dispatch の住所。?dispatch があれば一覧の上に詳細のモーダルが開き、閉じると ?dispatch を外す", async () => {
  const closed = await render(createElement(AdminDispatchList));
  const row = () => closed.container.querySelector('a[data-slot="dispatch-row"]');
  assert.equal(row()?.getAttribute("href"), "/admin/messaging?dispatch=d1");
  assert.equal(closed.container.querySelector('[data-testid="modal"]'), null, "?dispatch が無ければ開かない");
  await closed.unmount();

  // URL を直に開いた: ほかの検索の値は残し、閉じると ?dispatch を外して置き換える
  nav.search = "foo=1&dispatch=d1";
  const direct = await render(createElement(AdminDispatchList));
  assert.equal(direct.container.querySelector('a[data-slot="dispatch-row"]')?.getAttribute("href"), "/admin/messaging?foo=1&dispatch=d1");
  const modal = direct.container.querySelector('[data-testid="modal"]');
  assert.ok(modal, "一覧の上にモーダルが開く");
  assert.equal(modal.querySelector("h2")?.textContent, "送信の詳細: 春のセール");
  // 右のペインのタブ(プレビューは左のペインに常に出す、D248)
  assert.deepEqual(
    [...modal.querySelectorAll('nav[aria-label="送信の詳細のタブ"] button')].map((el) => el.textContent),
    ["基本情報", "送信状況", "既読した利用者"],
  );
  assert.ok(modal.querySelector('[data-slot="dispatch-detail-preview"]'), "プレビューは左のペイン");
  await direct.click(direct.container.querySelector('[data-testid="modal-close"]'));
  assert.deepEqual(routerCalls, ["replace:/admin/messaging?foo=1"]);
  await direct.unmount();

  // 行から開いた: 閉じると「戻る」
  routerCalls.length = 0;
  nav.search = "dispatch=d1";
  const fromRow = await render(createElement(AdminDispatchList));
  await fromRow.click(fromRow.container.querySelector('a[data-slot="dispatch-row"]'));
  await fromRow.click(fromRow.container.querySelector('[data-testid="modal-close"]'));
  assert.deepEqual(routerCalls, ["back"]);
  await fromRow.unmount();
});

test("詳細: 種別・カテゴリーの表示名、送り元は表示名がある時だけ、鍵は出さない", async () => {
  const view = await renderDetail();
  const text = view.text();
  assert.match(text, /種別プロモーション/);
  assert.match(text, /カテゴリーキャンペーン/);
  assert.match(text, /送信方法メール \/ サービス内通知/);
  assert.doesNotMatch(text, /送信元/, "表示名が無ければ行ごと出さない");
  assert.doesNotMatch(text, /定義の鍵/);
  assert.doesNotMatch(text, KEY_LIKE);
  await view.unmount();

  detail = { ...DISPATCH, sourceLabel: "管理者の一括送信", category: "gone" };
  const labeled = await renderDetail();
  assert.match(labeled.text(), /送信元管理者の一括送信/);
  assert.match(labeled.text(), /削除されたカテゴリー/);
  assert.doesNotMatch(labeled.text(), /messaging\.adminBulk|\bgone\b/);
  await labeled.unmount();
});

test("詳細: 出どころの行はテンプレートの版の番号、消したテンプレートは「削除されたテンプレート(v<n>)」、テンプレートでない送信はテンプレートと出さない", async () => {
  const none = await renderDetail();
  assert.doesNotMatch(none.text(), /テンプレート/, "テンプレートからの送信でなければテンプレートと出さない");
  await none.unmount();

  const cases: { over: Partial<AdminDispatchDetail>; expected: RegExp }[] = [
    // テンプレートからの送信は定義連絡でない(messageKey null)
    { over: { messageKey: null, templateId: "t1", templateVersion: 3 }, expected: /出どころテンプレート v3作成日時/ },
    { over: { messageKey: null, templateId: "t1", templateVersion: 2, templateEdited: true }, expected: /出どころテンプレート v2\(文言を直して送信\)作成日時/ },
    { over: { messageKey: null, templateId: null, templateVersion: 3, templateDeleted: true }, expected: /出どころ削除されたテンプレート\(v3\)作成日時/ },
    {
      over: { messageKey: null, templateId: null, templateVersion: 4, templateDeleted: true, templateEdited: true },
      expected: /出どころ削除されたテンプレート\(v4・文言を直して送信\)作成日時/,
    },
  ];
  for (const { over, expected } of cases) {
    detail = { ...DISPATCH, ...over };
    const view = await renderDetail();
    assert.match(view.text(), expected, JSON.stringify(over));
    assert.doesNotMatch(view.text(), /\bt1\b/, "テンプレートの id は出さない");
    await view.unmount();
  }
});

test("詳細: 送信者は名前、配達は利用者の名前・表に無い符号は決まった文", async () => {
  const UID = "60ce3c85-1111-4111-8111-111111111111";
  deliveryItems = [
    delivery({ id: "v1", recipientKey: `user:${UID}`, userId: UID, userName: "山田", address: UID, channel: "inApp", status: "failed", reason: "weird_reason", errorCode: "http_403" }),
    delivery({ id: "v2", recipientKey: "user:x", userId: "x", userName: null, address: "a@example.test", channel: "email", status: "sent" }),
  ];
  const view = await renderDetail();
  assert.match(view.text(), /送信者管理者 A/);
  assert.doesNotMatch(view.text(), /\ba1\b/, "送った人の id は出さない");
  const deliveries = await openTab(view, "deliveries");
  assert.match(deliveries, /宛先 山田/);
  assert.match(deliveries, /宛先 \(名前未設定のユーザー\)/);
  assert.match(deliveries, /a@example\.test/, "メールの宛先は出す");
  assert.doesNotMatch(view.text(), new RegExp(UID), "利用者の id・お知らせの宛先は出さない");
  assert.match(deliveries, /送信できませんでした/);
  assert.doesNotMatch(view.text(), /http_403|weird_reason/);
  assert.match(deliveries, /その他/);
  await view.unmount();

  detail = { ...DISPATCH, actorName: null, actor: { id: null, type: "system" } };
  const system = await renderDetail();
  assert.match(system.text(), /送信者システム/);
  await system.unmount();
});

test("詳細(プレビュー): 前の形の送信の本文を送信チャンネルごとに出し、生の JSON は出さない", async () => {
  detail = {
    ...DISPATCH,
    record: "vars",
    body: { email: { subject: "春のセール", paragraphs: ["本文の段落"] }, inApp: { title: "春", body: "お知らせの本文" } },
  };
  const view = await renderDetail();
  const preview = await openTab(view, "preview");
  assert.match(preview, /本文の段落/);
  assert.match(preview, /お知らせの本文/);
  assert.doesNotMatch(preview, /\{"/, "生の JSON は出さない");
  assert.doesNotMatch(preview, KEY_LIKE);
  await view.unmount();
});

test("グループ宛ての送信: 一覧の行と詳細にグループの名前、名前が無ければ「グループ」、id は出さない", async () => {
  const GROUP_ID = "44444444-4444-4444-8444-444444444444";
  const named: AdminDispatchDetail = { ...DISPATCH, id: "d2", targetGroup: { id: GROUP_ID, name: "常連" } };
  const unnamed: AdminDispatchDetail = { ...DISPATCH, id: "d3", targetGroup: { id: GROUP_ID, name: null } };
  listItems = [named, unnamed, DISPATCH];
  const list = await render(createElement(AdminDispatchList));
  const targets = [...list.container.querySelectorAll('[data-slot="dispatch-target"]')].map((el) => el.textContent);
  assert.deepEqual(targets, ["グループ「常連」・2 名", "グループ・2 名", "2 名"]);
  assert.doesNotMatch(list.text(), new RegExp(GROUP_ID));
  assert.doesNotMatch(
    [...list.container.querySelectorAll("a")].map((el) => el.getAttribute("href")).join(" "),
    new RegExp(GROUP_ID),
    "行の住所にも出さない",
  );
  await list.unmount();

  detail = named;
  const shown = await renderDetail("d2");
  assert.match(shown.text(), /宛先グループ「常連」/);
  assert.doesNotMatch(shown.text(), new RegExp(GROUP_ID));
  await shown.unmount();
  detail = unnamed;
  const bare = await renderDetail("d3");
  assert.match(bare.text(), /宛先グループ \d+ 名/);
  assert.doesNotMatch(bare.text(), new RegExp(GROUP_ID));
  await bare.unmount();
  detail = { ...DISPATCH };
  const plain = await renderDetail();
  assert.doesNotMatch(plain.text(), /宛先グループ/);
  await plain.unmount();
});

test("詳細の「同じ内容で送る」: 自由連絡の送信(sameAs あり)で門が開の時だけ出し、送るモーダルを sameAs で開く", async () => {
  const sameAs = { layout: "notice", layoutVersion: 1, values: { subject: "元の件名" }, vars: {}, template: null };
  broadcastOpen = true;
  detail = { ...DISPATCH, messageKey: null, sameAs };
  const free = await renderDetail();
  assert.ok(free.container.querySelector('[data-send-modal="sameAs"]'), "自由連絡の送信は出す");
  assert.deepEqual(sendModes.at(-1), { type: "sameAs", dispatch: detail });
  await free.unmount();

  // 定義連絡・中身の無い前の形の送信 = sameAs が null → 出さない(D193)
  sendModes.length = 0;
  detail = { ...DISPATCH, sameAs: null };
  const definition = await renderDetail();
  assert.equal(definition.container.querySelector("[data-send-modal]"), null);
  assert.equal(sendModes.length, 0);
  await definition.unmount();

  // 門 messagingBroadcast が閉なら自由連絡の送信でも出さない
  broadcastOpen = false;
  detail = { ...DISPATCH, messageKey: null, sameAs };
  const closed = await renderDetail();
  assert.equal(closed.container.querySelector("[data-send-modal]"), null);
  await closed.unmount();
});
