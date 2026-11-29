// src/lib/scrollRestore/restore.ts
//
// 戻る・進むの後のスクロールの合わせ直しの芯(D157・D158・D159)。環境(window・document・sessionStorage・履歴の項目の鍵)は渡す
// (試しが DOM の道具なしで確かめる)。部品 ./ScrollRestoreRoot.tsx が本物の環境で 1 回始める。
// - 覚える: scroll(window と印 data-scroll-restore の要素、capture で拾う)のその時の履歴の項目の鍵の下に、要素ごとの位置を覚える
//   (鍵と位置はその場で取り、保存だけ 1 フレームに 1 回まとめる: リンクで移った後の rAF で前の位置を新しい項目に書かない)
// - 目印: 戻る・進むで入った項目を、Navigation API の navigate(traverse)か capture の段の popstate で、他の受け手より先に記す
// - 戻す: popstate のその場で始め(描き終わりの effect を待たない)、毎フレーム印を探し直して(後から出る要素)覚えた位置へ scrollTo。
//   全部届くか、上限の時間か、利用者の操作(wheel・touchstart・keydown・pointerdown)でやめる。覚えの無い項目では何もしない
// - ブラウザの復元(history.scrollRestoration)と history.state は読み書きしない。再読み込み・bfcache の戻り・iOS のスワイプはブラウザに任せる

/** 内側のスクロールの要素に付ける印(値 = 名前。同じ名前が並ぶ時は文書の順で分ける) */
export const SCROLL_RESTORE_ATTR = "data-scroll-restore";

/** window の位置の名前(印の名前と重ならない) */
const WINDOW = "@window";

/** sessionStorage の鍵の頭(項目ごとに 1 つ: 中身は要素の名前 → 位置) */
const STORAGE_PREFIX = "scrollRestore:";

/** 合わせ直しをやめる利用者の操作 */
const USER_INPUT_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/** 届いたとみなす差(px) */
const REACHED_PX = 1;

type Position = readonly [x: number, y: number];

/** スクロールする要素の最小の形(Element の一部) */
export type ScrollElement = {
  scrollLeft: number;
  scrollTop: number;
  getAttribute(name: string): string | null;
  scrollTo(x: number, y: number): void;
};

/** 芯が使う環境(本物は ./ScrollRestoreRoot.tsx が組む) */
export type ScrollRestoreEnv = {
  win: {
    readonly scrollX: number;
    readonly scrollY: number;
    scrollTo(x: number, y: number): void;
    addEventListener(type: string, listener: (event: { target: unknown }) => void, options?: { capture?: boolean; passive?: boolean }): void;
    removeEventListener(type: string, listener: (event: { target: unknown }) => void, options?: { capture?: boolean }): void;
    requestAnimationFrame(callback: () => void): number;
    cancelAnimationFrame(handle: number): void;
  };
  /** 印の付いた要素を文書の順で */
  marked(): readonly ScrollElement[];
  /** window のスクロールの合図の target(document か window)か */
  isDocumentTarget(target: unknown): boolean;
  storage: Pick<Storage, "getItem" | "setItem">;
  /** 今の履歴の項目の鍵(./entryKey.ts) */
  entryKey(): string;
  /** 合図を受けた今の項目を「戻る・進むで入った」と記す(./entryKey.ts の markTraversal) */
  markTraversal(key: string): void;
  /**
   * Navigation API(あれば)。navigate の合図(navigationType "traverse")は popstate より前に来るので、そこで行き先の項目を記す。
   * 無い環境は popstate を capture の段で受けて記す(どちらも他の受け手、例えば Next の router より先)
   */
  navigation?: ScrollRestoreNavigation;
  now(): number;
  timeoutMs: number;
};

/** navigate の合図の最小の形(Navigation API の NavigateEvent の一部) */
export type ScrollRestoreNavigateEvent = { readonly navigationType: string; readonly destination: { readonly key?: string | null } };

/** Navigation API の最小の形 */
export type ScrollRestoreNavigation = {
  addEventListener(type: "navigate", listener: (event: ScrollRestoreNavigateEvent) => void): void;
  removeEventListener(type: "navigate", listener: (event: ScrollRestoreNavigateEvent) => void): void;
};

/** 印の要素の名前(印の値 + 同じ値の中の文書の順) */
function elementNames(elements: readonly ScrollElement[]): Map<ScrollElement, string> {
  const seen = new Map<string, number>();
  const names = new Map<ScrollElement, string>();
  for (const element of elements) {
    const mark = element.getAttribute(SCROLL_RESTORE_ATTR) ?? "";
    const index = seen.get(mark) ?? 0;
    seen.set(mark, index + 1);
    names.set(element, `${mark}#${index}`);
  }
  return names;
}

function readEntry(env: ScrollRestoreEnv, key: string): Record<string, Position> {
  try {
    const raw = env.storage.getItem(STORAGE_PREFIX + key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, Position>) : {};
  } catch {
    return {};
  }
}

function writeEntry(env: ScrollRestoreEnv, key: string, positions: Record<string, Position>): void {
  try {
    env.storage.setItem(STORAGE_PREFIX + key, JSON.stringify(positions));
  } catch {
    // 保存先が使えない(容量・私的な閲覧)時は覚えないだけ(戻らないだけで壊れない)
  }
}

/**
 * 覚えと合わせ直しを始め、やめる関数を返す(ScrollRestoreRoot が mount で 1 回)
 */
export function startScrollRestore(env: ScrollRestoreEnv): () => void {
  // --- 覚える: 合図の時の鍵と位置を取り、保存は 1 フレームに 1 回 ---
  const pending = new Map<string, Record<string, Position>>();
  let saveFrame = 0;
  const flush = () => {
    saveFrame = 0;
    for (const [key, changed] of pending) writeEntry(env, key, { ...readEntry(env, key), ...changed });
    pending.clear();
  };
  const remember = (key: string, name: string, position: Position) => {
    pending.set(key, { ...pending.get(key), [name]: position });
    if (!saveFrame) saveFrame = env.win.requestAnimationFrame(flush);
  };
  const onScroll = (event: { target: unknown }) => {
    const key = env.entryKey();
    if (env.isDocumentTarget(event.target)) {
      remember(key, WINDOW, [env.win.scrollX, env.win.scrollY]);
      return;
    }
    const elements = env.marked();
    const element = elements.find((candidate) => candidate === event.target);
    if (!element) return;
    remember(key, elementNames(elements).get(element)!, [element.scrollLeft, element.scrollTop]);
  };

  // --- 戻す: popstate のその場で始め、届くまで毎フレーム ---
  let restoreFrame = 0;
  let stopInput: (() => void) | null = null;
  const stopRestore = () => {
    if (restoreFrame) env.win.cancelAnimationFrame(restoreFrame);
    restoreFrame = 0;
    stopInput?.();
    stopInput = null;
  };
  const onPopState = () => {
    stopRestore();
    const key = env.entryKey();
    env.markTraversal(key);
    // 戻った先の覚え(書きかけの分も)。無ければ何もしない(ブラウザと Next のまま)
    flush();
    const targets = readEntry(env, key);
    if (Object.keys(targets).length === 0) return;
    const deadline = env.now() + env.timeoutMs;
    const onInput = () => stopRestore();
    for (const type of USER_INPUT_EVENTS) env.win.addEventListener(type, onInput, { capture: true, passive: true });
    stopInput = () => {
      for (const type of USER_INPUT_EVENTS) env.win.removeEventListener(type, onInput, { capture: true });
    };
    const step = () => {
      restoreFrame = 0;
      let reached = true;
      const names = elementNames(env.marked());
      for (const [name, [x, y]] of Object.entries(targets)) {
        if (name === WINDOW) {
          if (Math.abs(env.win.scrollY - y) > REACHED_PX || Math.abs(env.win.scrollX - x) > REACHED_PX) {
            env.win.scrollTo(x, y);
            reached &&= Math.abs(env.win.scrollY - y) <= REACHED_PX && Math.abs(env.win.scrollX - x) <= REACHED_PX;
          }
          continue;
        }
        const element = [...names].find(([, candidate]) => candidate === name)?.[0];
        if (!element) {
          reached = false; // まだ描かれていない(後から出る要素)
          continue;
        }
        if (Math.abs(element.scrollTop - y) > REACHED_PX || Math.abs(element.scrollLeft - x) > REACHED_PX) {
          element.scrollTo(x, y);
          reached &&= Math.abs(element.scrollTop - y) <= REACHED_PX && Math.abs(element.scrollLeft - x) <= REACHED_PX;
        }
      }
      if (reached || env.now() >= deadline) {
        stopRestore();
        return;
      }
      restoreFrame = env.win.requestAnimationFrame(step);
    };
    step();
  };

  // 戻る・進むの目印は、行き先の画面を描く受け手より先に付ける。React は popstate の中の更新を同期で描くので、
  // Next の router の受け手が先に走ると、作り直した画面の mount(useInfiniteScrollQuery の覚えを読む所)が目印より前になる
  const onNavigate = (event: ScrollRestoreNavigateEvent) => {
    const key = event.destination?.key;
    if (event.navigationType === "traverse" && key) env.markTraversal(key);
  };

  env.win.addEventListener("scroll", onScroll, { capture: true, passive: true });
  env.win.addEventListener("popstate", onPopState, { capture: true });
  env.navigation?.addEventListener("navigate", onNavigate);
  return () => {
    stopRestore();
    if (saveFrame) env.win.cancelAnimationFrame(saveFrame);
    saveFrame = 0;
    env.win.removeEventListener("scroll", onScroll, { capture: true });
    env.win.removeEventListener("popstate", onPopState, { capture: true });
    env.navigation?.removeEventListener("navigate", onNavigate);
  };
}
