// src/lib/formSuite/Field/Configured/ConfiguredAsyncRelationField.tsx
// FieldConfig の asyncApiPath/asyncLabelField/asyncSearchFields を読み取り、
// 非同期検索コンポーネント（ControlledAsyncComboboxInput / ControlledAsyncMultiSelectInput）をレンダリングする。
// ConfiguredMediaField と同じパターンで FieldRenderer から呼び出される。

"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useWatch } from "react-hook-form";
import type {
  Control,
  ControllerRenderProps,
  FieldPath,
  FieldValues,
} from "react-hook-form";
import useSWR from "swr";

import { ControlledField } from "../Controlled";
import type { FieldConfig, FieldCommonProps } from "../types";
import type { Options } from "@/components/Input/options";
import { Stack } from "@/components/Layout/Stack";
import { LoadPendingNotice } from "@/components/Overlays/Loading";
import {
  ControlledAsyncComboboxInput,
} from "../../inputs/AsyncComboboxInput";
import {
  ControlledAsyncMultiSelectInput,
} from "../../inputs/AsyncMultiSelectInput";
import { createApiClient } from "@/lib/crud";
import type { SearchParams, PaginatedResult } from "@/lib/crud";
import { getBlurMode } from "./inputResolver";

// ---- 内部型 ----

/** 汎用レコード型（id + 任意フィールド） */
type RelationRecord = Record<string, unknown> & { id: string };

// ---- Props ----

export type ConfiguredAsyncRelationFieldProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>
> = FieldCommonProps & {
  /** react-hook-form の control */
  control: Control<TFieldValues, any, TFieldValues>;
  /** フィールド設定 */
  fieldConfig: FieldConfig;
  /** フィールド名（省略時は fieldConfig.name） */
  name?: TName;
  /** ラベル（省略時は fieldConfig.label） */
  label?: ReactNode;
};

// ---- 内部フック ----

/**
 * FieldConfig のメタデータから API クライアントと、候補の一覧の search 関数を生成する。
 * 読めた行の名前は known に残す(選んだ直後・外した後に同じ行を聞き直さない)
 */
function useAsyncRelationClient(apiPath: string, getOption: (item: RelationRecord) => Options) {
  const [known, setKnown] = useState<KnownOptions>({});
  const remember = useCallback(
    (items: RelationRecord[]) => setKnown((before) => ({ ...before, ...Object.fromEntries(items.map((item) => [item.id, getOption(item)])) })),
    [getOption],
  );
  const { client, searchFn } = useMemo(() => {
    const client = createApiClient<RelationRecord>(apiPath);
    const searchFn = async (params: SearchParams): Promise<PaginatedResult<RelationRecord>> => {
      const page = await client.search!(params);
      remember(page.results);
      return page;
    };
    return { client, searchFn };
  }, [apiPath, remember]);
  return { client, searchFn, known, remember };
}

/**
 * レコードから Options を生成する関数を構築
 */
function useGetOptionFromResult(labelField: string) {
  return useMemo(
    () => (item: RelationRecord): Options => ({
      value: item.id,
      label: String(item[labelField] ?? item.id),
    }),
    [labelField],
  );
}

/** 名前が分かった選択肢(id → 選択肢) */
type KnownOptions = Record<string, Options>;

/**
 * 選択中の値の名前を SWR で解決する(1 件・複数とも)。候補の一覧から選んだ値は名前が分かっているので聞かない
 */
function useSelectedOptions(
  apiPath: string,
  currentValue: unknown,
  known: KnownOptions,
  remember: (items: RelationRecord[]) => void,
  getOption: (item: RelationRecord) => Options,
  client: ReturnType<typeof createApiClient<RelationRecord>>,
) {
  const ids = (Array.isArray(currentValue) ? currentValue : [currentValue]).filter(
    (id): id is string => typeof id === "string" && id.length > 0,
  );
  const idsKey = ids.join(",");
  const asked = ids.filter((id) => !known[id]);

  const { data, error, isLoading, isValidating, mutate } = useSWR(
    asked.length > 0 ? ["asyncRelation:selected", apiPath, asked.join(",")] : null,
    async () => {
      const { results } = await client.search!({
        where: asked.length === 1 ? { field: "id", op: "eq", value: asked[0] } : { field: "id", op: "in", value: asked },
        limit: asked.length,
      });
      remember(results);
      return results.map(getOption);
    },
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  );

  const options = useMemo(
    () => [...idsKey.split(",").flatMap((id) => known[id] ?? []), ...(data ?? [])],
    [idsKey, known, data],
  );
  // 一度も読めていない失敗だけ(読めた後の失敗では名前を残す)
  const failed = data === undefined && Boolean(error);
  return { options, failed, error, isLoading, isReloading: isValidating, reload: () => void mutate() };
}

// ---- メインコンポーネント ----

/**
 * 非同期リレーションフィールドコンポーネント
 *
 * FieldConfig の asyncApiPath / asyncLabelField / asyncSearchFields を読み取り、
 * 内部で API クライアント生成・初期値解決・非同期検索コンポーネントのレンダリングを行う。
 */
export function ConfiguredAsyncRelationField<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>
>({
  control,
  fieldConfig,
  name,
  label,
  required,
  description,
  className,
  inputClassName,
  hideLabel = false,
  hideError = false,
  requiredMark,
  requiredMarkPosition,
  layout,
  labelClass,
}: ConfiguredAsyncRelationFieldProps<TFieldValues, TName>) {
  const resolvedName = (name ?? fieldConfig.name) as TName;
  const resolvedLabel = label ?? fieldConfig.label;
  const resolvedRequired = required ?? fieldConfig.required ?? false;
  const { formInput } = fieldConfig;

  const apiPath = fieldConfig.asyncApiPath ?? "";
  const labelField = fieldConfig.asyncLabelField ?? "name";
  const searchFields = fieldConfig.asyncSearchFields;

  // 選択肢の組み立てと API クライアント
  const getOptionFromResult = useGetOptionFromResult(labelField);
  const { searchFn, client, known, remember } = useAsyncRelationClient(apiPath, getOptionFromResult);

  // フォームの現在値の名前を解決する(選択中の値を「未選択」と見せない)
  const currentValue = useWatch({ control, name: resolvedName });
  const selected = useSelectedOptions(apiPath, currentValue, known, remember, getOptionFromResult, client);
  const unresolvedLabel = selected.failed
    ? "選択中（名前を取得できませんでした）"
    : selected.isLoading
      ? undefined
      : "選択中（見つからない項目）";
  // 入力は使えるまま(選び直せる)、下に理由と再読み込みを添える
  const withNotice = (input: ReactNode) => (
    <Stack gap="2xs">
      {input}
      {selected.failed ? (
        <LoadPendingNotice
          size="sm"
          isLoading={selected.isReloading}
          error={selected.error}
          fallbackMessage="選択中の項目の名前を取得できませんでした"
          onReload={selected.reload}
        />
      ) : null}
    </Stack>
  );

  const blurMode = getBlurMode(fieldConfig);

  const commonFieldProps = {
    control,
    name: resolvedName,
    label: resolvedLabel,
    required: resolvedRequired,
    requiredMark,
    requiredMarkPosition,
    description,
    className,
    inputClassName,
    hideLabel,
    hideError,
    layout,
    labelClass,
    blurMode,
  } as const;

  if (formInput === "asyncCombobox") {
    return (
      <ControlledField
        {...commonFieldProps}
        renderInput={(field) => withNotice(
          <RelationAsyncCombobox
            field={field}
            searchFn={searchFn}
            getOptionFromResult={getOptionFromResult}
            searchFields={searchFields}
            initialOption={selected.options[0]}
            unresolvedLabel={unresolvedLabel}
            clearable={!resolvedRequired}
            disabled={fieldConfig.disabled || fieldConfig.readonly}
          />,
        )}
      />
    );
  }

  // asyncMultiSelect
  return (
    <ControlledField
      {...commonFieldProps}
      renderInput={(field) => withNotice(
        <RelationAsyncMultiSelect
          field={field}
          searchFn={searchFn}
          getOptionFromResult={getOptionFromResult}
          searchFields={searchFields}
          initialOptions={selected.options}
          unresolvedLabel={unresolvedLabel}
          disabled={fieldConfig.disabled || fieldConfig.readonly}
        />,
      )}
    />
  );
}

// ---- 内部レンダリングコンポーネント（型パラメータ固定用） ----

function RelationAsyncCombobox<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
>({
  field,
  searchFn,
  getOptionFromResult,
  searchFields,
  initialOption,
  unresolvedLabel,
  clearable,
  disabled,
}: {
  field: ControllerRenderProps<TFieldValues, TName>;
  searchFn: (params: SearchParams) => Promise<PaginatedResult<RelationRecord>>;
  getOptionFromResult: (item: RelationRecord) => Options;
  searchFields?: string[];
  initialOption?: Options;
  unresolvedLabel?: ReactNode;
  clearable?: boolean;
  disabled?: boolean;
}) {
  return (
    <ControlledAsyncComboboxInput<RelationRecord, TFieldValues, TName>
      field={field}
      searchFn={searchFn}
      getOptionFromResult={getOptionFromResult}
      searchFields={searchFields}
      initialOption={initialOption}
      unresolvedLabel={unresolvedLabel}
      clearable={clearable}
      disabled={disabled}
    />
  );
}

function RelationAsyncMultiSelect<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
>({
  field,
  searchFn,
  getOptionFromResult,
  searchFields,
  initialOptions,
  unresolvedLabel,
  disabled,
}: {
  field: ControllerRenderProps<TFieldValues, TName>;
  searchFn: (params: SearchParams) => Promise<PaginatedResult<RelationRecord>>;
  getOptionFromResult: (item: RelationRecord) => Options;
  searchFields?: string[];
  initialOptions: Options[];
  unresolvedLabel?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <ControlledAsyncMultiSelectInput<RelationRecord, TFieldValues, TName>
      field={field}
      searchFn={searchFn}
      getOptionFromResult={getOptionFromResult}
      searchFields={searchFields}
      initialOptions={initialOptions}
      unresolvedLabel={unresolvedLabel}
      disabled={disabled}
    />
  );
}
