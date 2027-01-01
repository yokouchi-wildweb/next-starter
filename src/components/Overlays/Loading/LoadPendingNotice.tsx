// src/components/Overlays/Loading/LoadPendingNotice.tsx
//
// 部品(props だけ): まだ一度も読めていない内容の代わりに置く。取れなかった = 理由 + 再読み込みのボタン、取っている最中 = InlineLoader、
// どちらでもない = 何も出さない。呼び手はフックの isLoaded(無いフックは data === undefined)が false の間だけ出す。
// 失敗の後に読み直している間は理由を消さず、ボタンを読み込み中にする(自動の再取得のたびに表示が入れ替わらない)

"use client";

import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { Para } from "@/components/TextBlocks/Para";
import { cn } from "@/lib/cn";
import { err } from "@/lib/errors";

import { InlineLoader, type InlineLoaderSize } from "./InlineLoader";

export type LoadPendingNoticeProps = {
  /** 取っている最中か(フックの isLoading) */
  isLoading: boolean;
  /** 取れなかった理由(フックの error)。無ければ読み込み中だけを出す */
  error: unknown;
  /** サーバーの文が無い時に出す理由(例「残高を取得できませんでした」) */
  fallbackMessage: string;
  /** 再読み込み(フックの mutate / refresh / retry)。引数なしで呼ぶ: 押した時の event が SWR の mutate のデータとして入らない */
  onReload: () => void;
  /** ボタンの文 @default "再読み込み" */
  reloadLabel?: string;
  /** sm = 小さな枠の中の左寄せの 1 行 / md・lg = 中央の塊(InlineLoader と同じ段) @default "md" */
  size?: InlineLoaderSize;
  /** 外側に足すクラス(読み込み中・失敗の両方) */
  className?: string;
};

export function LoadPendingNotice({
  isLoading,
  error,
  fallbackMessage,
  onReload,
  reloadLabel = "再読み込み",
  size = "md",
  className,
}: LoadPendingNoticeProps) {
  const isRow = size === "sm";
  if (error) {
    return (
      <Flex
        direction={isRow ? "row" : "column"}
        align="center"
        justify={isRow ? "start" : "center"}
        gap="xs"
        wrap={isRow ? "wrap" : undefined}
        className={className}
        role="alert"
      >
        <Para tone="destructive" size={isRow ? "sm" : "md"} align={isRow ? "left" : "center"} className={isRow ? "my-0" : undefined}>
          {err(error, fallbackMessage)}
        </Para>
        <Button type="button" variant="outline" size="sm" loading={isLoading} onClick={() => onReload()}>
          {reloadLabel}
        </Button>
      </Flex>
    );
  }
  return isLoading ? <InlineLoader size={size} className={cn(isRow && "justify-start", className)} /> : null;
}
