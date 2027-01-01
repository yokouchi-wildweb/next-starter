// src/components/Input/AsyncOptionSource/SelectedNames.tsx
//
// 部品(props だけ): 検索つきの選ぶ欄を包み、選択中の値の名前の状態を見せる。読む流れは useSelectedOptionNames。
// - 読み込み中 = 入力の既定の骨組み / 読めなかった = 文 + 入力の下に理由と再読み込み / 読めたのに無い = 見つからない項目
// - 入力はどの状態でも使えるまま(選び直せる)

import type { ReactNode } from "react";

import { Stack } from "@/components/Layout/Stack";
import { LoadPendingNotice } from "@/components/Overlays/Loading";

/** 選択中の値の名前の読み取りの状態 */
export type SelectedNamesState = {
  /** 一度も読めていない失敗か */
  failed: boolean;
  /** 読めなかった理由 */
  error: unknown;
  /** 最初の読み込み中か */
  isLoading: boolean;
  /** 読み直し中か(失敗の後の再読み込みも) */
  isReloading: boolean;
  /** 読み直す */
  reload: () => void;
};

export type SelectedNamesProps = {
  state: SelectedNamesState;
  /** 外側に足すクラス */
  className?: string;
  /** 入力。引数 = 入力の unresolvedLabel に渡す物(読み込み中は undefined = 入力の既定の骨組み) */
  children: (unresolvedLabel: ReactNode) => ReactNode;
};

export function SelectedNames({ state, className, children }: SelectedNamesProps) {
  const unresolvedLabel = state.failed
    ? "選択中（名前を取得できませんでした）"
    : state.isLoading
      ? undefined
      : "選択中（見つからない項目）";
  return (
    <Stack gap="2xs" className={className}>
      {children(unresolvedLabel)}
      {state.failed ? (
        <LoadPendingNotice
          size="sm"
          isLoading={state.isReloading}
          error={state.error}
          fallbackMessage="選択中の項目の名前を取得できませんでした"
          onReload={state.reload}
        />
      ) : null}
    </Stack>
  );
}
