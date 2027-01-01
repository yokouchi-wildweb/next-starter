"use client";

// src/domains/core/user/components/common/UserAsyncCombobox.tsx

import { type ReactNode, useMemo } from "react";

import {
  AsyncComboboxInput,
  type AsyncComboboxInputProps,
} from "@/components/Input/AsyncComboboxInput";
import { SelectedNames } from "@/components/Input/AsyncOptionSource";
import type { User } from "@/domains/core/user/entities";
import type { UserRoleType } from "@/domains/core/user/types";
import { cn } from "@/lib/cn";
import type { WhereExpr } from "@/lib/crud";

import { useUserAsyncOptionSource } from "@/domains/core/user/hooks/useUserAsyncOptionSource";
import { DEFAULT_USER_SEARCH_FIELDS } from "@/domains/core/user/utils/userOption";

type OmittedProps =
  | "searchFn"
  | "getOptionFromResult"
  | "searchFields"
  | "initialOption"
  // 基底 HTMLAttributes の role(AriaRole) を遮断（ロールフィルタの role と衝突し配列形が型エラーになるため）
  | "role";

export type UserAsyncComboboxProps = Omit<
  AsyncComboboxInputProps<User>,
  OmittedProps
> & {
  /** ロールでフィルタリング */
  role?: UserRoleType | UserRoleType[];
  /** 追加の検索条件 */
  where?: WhereExpr;
  /** ラベルのカスタムフォーマット */
  formatLabel?: (user: User) => ReactNode;
  /** 検索対象フィールド（デフォルト: ["name", "email"]） */
  searchFields?: string[];
  /** 渡さなくてよい（名前は value から読む）。今までの呼び手のために受けるだけ */
  initialId?: string;
};

export function UserAsyncCombobox({
  role,
  where,
  formatLabel,
  searchFields = DEFAULT_USER_SEARCH_FIELDS,
  initialId: _initialId,
  value,
  allOption,
  className,
  ...rest
}: UserAsyncComboboxProps) {
  // 「すべて」の値は利用者ではないので、名前を聞かない
  const isUser = typeof value === "string" && value !== "" && value !== String(allOption?.value ?? "");
  const userId = isUser ? value : undefined;
  const initialIds = useMemo(() => (userId ? [userId] : undefined), [userId]);
  const { searchFn, getOptionFromResult, initialOptions, selectedNames } = useUserAsyncOptionSource({
    role,
    where,
    formatLabel,
    initialIds,
  });

  return (
    <SelectedNames state={selectedNames} className={cn("w-full", className)}>
      {(unresolvedLabel) => (
        <AsyncComboboxInput<User>
          value={value}
          allOption={allOption}
          searchFn={searchFn}
          getOptionFromResult={getOptionFromResult}
          searchFields={searchFields}
          initialOption={initialOptions?.[0]}
          unresolvedLabel={unresolvedLabel}
          placeholder="ユーザーを検索して選択"
          searchPlaceholder="名前またはメールで検索（Enter）"
          emptyMessage="該当するユーザーがいません"
          {...rest}
        />
      )}
    </SelectedNames>
  );
}
