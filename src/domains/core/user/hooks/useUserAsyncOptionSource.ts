// src/domains/core/user/hooks/useUserAsyncOptionSource.ts

"use client";

import { type ReactNode, useCallback, useMemo } from "react";

import { useSelectedOptionNames, type SelectedNamesState } from "@/components/Input/AsyncOptionSource";
import type { Options } from "@/components/Input/options";
import type { PaginatedResult, SearchParams, WhereExpr } from "@/lib/crud";
import type { User } from "@/domains/core/user/entities";
import type { UserRoleType } from "@/domains/core/user/types";
import { userClient } from "@/domains/core/user/services/client/userClient";
import { getUserOption, mergeUserWhere } from "@/domains/core/user/utils/userOption";

export type UseUserAsyncOptionSourceOptions = {
  /** ロールでフィルタリング */
  role?: UserRoleType | UserRoleType[];
  /** 追加の検索条件 */
  where?: WhereExpr;
  /** ラベルのカスタムフォーマット */
  formatLabel?: (user: User) => ReactNode;
  /** 名前を読む利用者の ID = 今選んでいる値(ラベルを解決して initialOptions に返す。候補の一覧で見えた人は聞き直さない) */
  initialIds?: string[];
};

export type UserAsyncOptionSource = {
  /** AsyncComboboxInput / AsyncMultiSelectInput の searchFn(role/where を検索条件にマージ済み) */
  searchFn: (params: SearchParams) => Promise<PaginatedResult<User>>;
  /** User → Options 変換(formatLabel 適用) */
  getOptionFromResult: (user: User) => Options;
  /** initialIds のラベル解決結果。未指定・解決中・読めなかった時は undefined(無くなった人は入らない) */
  initialOptions: Options[] | undefined;
  /** 名前の読み取りの状態。components/Input/AsyncOptionSource の SelectedNames に渡すと文・理由・再読み込みが出る */
  selectedNames: SelectedNamesState;
};

/** 1 回の検索で名前を聞く人数(検索は GET なので、URL の長さに収める) */
const IDS_PER_REQUEST = 100;

async function fetchUsersByIds(ids: string[]): Promise<User[]> {
  const groups: string[][] = [];
  for (let start = 0; start < ids.length; start += IDS_PER_REQUEST) groups.push(ids.slice(start, start + IDS_PER_REQUEST));
  const pages = await Promise.all(
    groups.map((group) => userClient.search!({ where: { field: "id", op: "in", value: group }, limit: group.length })),
  );
  return pages.flatMap((page) => page.results);
}

/**
 * ユーザー選択 UI(UserAsyncCombobox / UserAsyncMultiSelect)のデータ源。
 * 非同期検索の関数と、選択中の値のラベルの解決・その状態をまとめて返す。
 * 独自のユーザー選択 UI を作るときもこのフックを使う。
 */
export function useUserAsyncOptionSource({
  role,
  where,
  formatLabel,
  initialIds,
}: UseUserAsyncOptionSourceOptions): UserAsyncOptionSource {
  const getOptionFromResult = useCallback((user: User) => getUserOption(user, formatLabel), [formatLabel]);
  const { options, remember, ...selectedNames } = useSelectedOptionNames<User>({
    cacheKey: ["userAsyncOptionSource:initial"],
    value: initialIds,
    fetchByIds: fetchUsersByIds,
    getOption: getOptionFromResult,
  });

  // where は呼び手が毎回作り直すことがあるので、中身の文字列で変化を見る
  const whereKey = JSON.stringify(where);
  const searchFn = useMemo(
    () => {
      const mergedWhere = mergeUserWhere(role, where);
      return async (params: SearchParams) => {
        const finalWhere = (() => {
          if (!mergedWhere && !params.where) return undefined;
          if (!mergedWhere) return params.where;
          if (!params.where) return mergedWhere;
          return { and: [mergedWhere, params.where] };
        })();

        const page = await userClient.search!({
          ...params,
          where: finalWhere,
        });
        remember(page.results);
        return page;
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- where は中身(whereKey)で見る。参照で見ると毎描画で作り直す
    [role, whereKey, remember],
  );

  const isUnread = !initialIds?.length || selectedNames.isLoading || selectedNames.failed;
  const initialOptions = options.length === 0 && isUnread ? undefined : options;

  return { searchFn, getOptionFromResult, initialOptions, selectedNames };
}
