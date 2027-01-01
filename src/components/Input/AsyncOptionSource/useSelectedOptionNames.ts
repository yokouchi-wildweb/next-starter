// src/components/Input/AsyncOptionSource/useSelectedOptionNames.ts
//
// 選択中の値(id)の名前を読む。検索つきの選ぶ欄(AsyncComboboxInput / AsyncMultiSelectInput)で、選択中の値を「未選択」や
// 骨組みのままに見せないための読み取り。読む口は呼び手が渡す。表示(文・理由・再読み込み)は SelectedNames

"use client";

import { useCallback, useMemo, useState } from "react";
import useSWR from "swr";

import type { Options } from "@/components/Input/options";

import type { SelectedNamesState } from "./SelectedNames";

export type UseSelectedOptionNamesOptions<T extends { id: string }> = {
  /** SWR のキーの頭(読む先ごとに別にする) */
  cacheKey: readonly string[];
  /** 選択中の値(1 件・配列・未選択)。空でない文字列だけを id として読む */
  value: unknown;
  /** id の行を読む(無くなった id の行は返らない) */
  fetchByIds: (ids: string[]) => Promise<T[]>;
  /** 行 → 選択肢 */
  getOption: (item: T) => Options;
};

export type SelectedOptionNames<T extends { id: string }> = SelectedNamesState & {
  /** 名前が分かった選択中の選択肢(input の initialOption / initialOptions へ) */
  options: Options[];
  /** 候補の一覧で読めた行を覚える(選んだ値の名前を聞き直さない)。参照は変わらない */
  remember: (items: T[]) => void;
};

export function useSelectedOptionNames<T extends { id: string }>({
  cacheKey,
  value,
  fetchByIds,
  getOption,
}: UseSelectedOptionNamesOptions<T>): SelectedOptionNames<T> {
  // 名前が分かった行(id → 行)。外した後に選び直しても聞き直さない
  const [known, setKnown] = useState<Record<string, T>>({});
  const remember = useCallback(
    (items: T[]) => setKnown((before) => ({ ...before, ...Object.fromEntries(items.map((item) => [item.id, item])) })),
    [],
  );

  const ids = (Array.isArray(value) ? value : [value]).filter((id): id is string => typeof id === "string" && id.length > 0);
  const idsKey = ids.join(",");
  const asked = ids.filter((id) => !known[id]);

  const { data, error, isLoading, isValidating, mutate } = useSWR(
    asked.length > 0 ? [...cacheKey, asked.join(",")] : null,
    async () => {
      const items = await fetchByIds(asked);
      remember(items);
      return items;
    },
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  );

  const options = useMemo(
    () => [...idsKey.split(",").flatMap((id) => known[id] ?? []), ...(data ?? [])].map(getOption),
    [idsKey, known, data, getOption],
  );
  // 一度も読めていない失敗だけ(読めた後の失敗では名前を残す)
  const failed = data === undefined && Boolean(error);
  return { options, remember, failed, error, isLoading, isReloading: isValidating, reload: () => void mutate() };
}
