// src/components/Primitives/Input/useTypedBeforeReady.ts
// 画面が出てから script の準備が終わるまでに入った値(打った文字・ブラウザが入れた値・押したスイッチ)を、準備が終わった時に引き継ぐ。
// React は制御の欄の前の値を知らないので、次の描画でサーバーの値に書き戻して消す。
//   1. 最初の commit で、欄の今の値とサーバーの HTML の値を比べる。違えば、渡し終わるまでその値を出し続ける
//   2. 親(フォーム)の effect が動いた後に、欄の onChange を 1 回だけ呼ぶ。打った時と同じ口なので、絞り込み・変更あり・検証も同じになる
// 出し続けるのは、react-hook-form が準備の直後の描画で "" を書くため。DOM の input イベントは投げない: React が先に元の値を書き戻し、
// カーソルが末尾へ動いて日本語の変換の途中の文字が壊れる。
// client だけで出た欄は値の比較 1 回で終わる(描画も増えない)。
// React の実験版は同じ働きを持つ(react-dom の queueChangeEvent)。ふつうの版に入ったらこのファイルを消す。

"use client";

import * as React from "react";

type FieldNode = HTMLInputElement | HTMLTextAreaElement;
type Shown = string | number | readonly string[] | boolean | undefined;

/** 人が画面で書き換えない、または onChange へ渡し直せない種類 */
const SKIPPED_TYPES: ReadonlySet<string> = new Set(["hidden", "file", "radio", "submit", "button", "reset", "image"]);

/** サーバーの HTML の値を、ブラウザがその欄に持たせる形にした文字(type=date に合わない値は "" になる、など) */
function servedText(node: FieldNode): string {
  if (node instanceof HTMLTextAreaElement) return node.defaultValue.replace(/\r\n?/g, "\n");
  const blank = document.createElement("input");
  for (const name of ["type", "min", "max", "step"]) {
    const attribute = node.getAttribute(name);
    if (attribute !== null) blank.setAttribute(name, attribute);
  }
  blank.value = node.defaultValue;
  return blank.value;
}

/** 準備の前に入った値。無ければ null */
function typedValueOf(node: FieldNode): string | boolean | null {
  if (SKIPPED_TYPES.has(node.type)) return null;
  if (node instanceof HTMLInputElement && node.type === "checkbox") return node.checked === node.defaultChecked ? null : node.checked;
  if (node.value === node.defaultValue || node.value === servedText(node)) return null;
  return node.value;
}

/** onChange に渡す change の出来事。React の合成の出来事と同じ形(target = 欄) */
function changeEventOf<T extends FieldNode>(node: T): React.ChangeEvent<T> {
  const nativeEvent = new Event("change", { bubbles: true });
  const event = {
    type: "change",
    target: node,
    currentTarget: node,
    nativeEvent,
    bubbles: true,
    cancelable: false,
    defaultPrevented: false,
    eventPhase: 0,
    isTrusted: false,
    timeStamp: nativeEvent.timeStamp,
    preventDefault: () => {},
    isDefaultPrevented: () => false,
    stopPropagation: () => {},
    isPropagationStopped: () => false,
    persist: () => {},
  };
  return event as React.ChangeEvent<T>;
}

/**
 * 制御の欄(value か checked を渡す欄)に使う。返った ref を欄に付け、shown を value(checkbox は checked)に渡す。
 * current が undefined の欄(制御でない)には何もしない。
 */
export function useTypedBeforeReady<T extends FieldNode, V extends Shown>(
  outerRef: React.Ref<T> | undefined,
  current: V,
  onChange: ((event: React.ChangeEvent<T>) => void) | undefined,
): { ref: React.RefObject<T | null>; shown: V | string | boolean } {
  const ref = React.useRef<T>(null);
  React.useImperativeHandle(outerRef, () => ref.current as T, []);

  // undefined = まだ何も無い、null = 渡し終えた。別の値にして、手放す時に必ず描き直す: onChange が値を断った欄は state が変わらず、打った文字が画面に残ってしまう
  const [held, setHeld] = React.useState<{ value: string | boolean } | null | undefined>(undefined);
  // 比べるのは部品ごとに 1 回だけ。effect は 2 回走ることがある(開発の StrictMode・隠して戻した画面)
  const comparedRef = React.useRef(false);
  const waitingRef = React.useRef(false);

  const compare = React.useEffectEvent(() => {
    if (comparedRef.current) return;
    comparedRef.current = true;
    if (!ref.current || current === undefined) return;
    const typed = typedValueOf(ref.current);
    if (typed === null) return;
    waitingRef.current = true;
    setHeld({ value: typed });
  });
  const handOver = React.useEffectEvent(() => {
    if (!waitingRef.current || !ref.current) return;
    waitingRef.current = false;
    onChange?.(changeEventOf(ref.current));
    setHeld(null);
  });
  React.useLayoutEffect(() => compare(), []);
  React.useEffect(() => handOver(), []);

  return { ref, shown: held?.value ?? current };
}
