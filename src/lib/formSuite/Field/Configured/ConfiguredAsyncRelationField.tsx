// src/lib/formSuite/Field/Configured/ConfiguredAsyncRelationField.tsx
// FieldConfig の asyncApiPath/asyncLabelField/asyncSearchFields を読み取り、
// 非同期検索コンポーネント（ControlledAsyncComboboxInput / ControlledAsyncMultiSelectInput）をレンダリングする。
// ConfiguredMediaField と同じパターンで FieldRenderer から呼び出される。

"use client";

import { useCallback, useMemo, type ReactNode } from "react";
import { useWatch } from "react-hook-form";
import type {
  Control,
  ControllerRenderProps,
  FieldPath,
  FieldValues,
} from "react-hook-form";

import { ControlledField } from "../Controlled";
import type { FieldConfig, FieldCommonProps } from "../types";
import type { Options } from "@/components/Input/options";
import { SelectedNames, useSelectedOptionNames } from "@/components/Input/AsyncOptionSource";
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

/** API クライアントと、選択中の値の名前を読む関数を生成する */
function useAsyncRelationClient(apiPath: string) {
  return useMemo(() => {
    const client = createApiClient<RelationRecord>(apiPath);
    const fetchByIds = async (ids: string[]) => {
      const { results } = await client.search!({
        where: ids.length === 1 ? { field: "id", op: "eq", value: ids[0] } : { field: "id", op: "in", value: ids },
        limit: ids.length,
      });
      return results;
    };
    return { client, fetchByIds };
  }, [apiPath]);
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
  const { client, fetchByIds } = useAsyncRelationClient(apiPath);

  // フォームの現在値の名前を解決する(選択中の値を「未選択」と見せない)
  const currentValue = useWatch({ control, name: resolvedName });
  const selected = useSelectedOptionNames<RelationRecord>({
    cacheKey: ["asyncRelation:selected", apiPath],
    value: currentValue,
    fetchByIds,
    getOption: getOptionFromResult,
  });
  const { remember } = selected;
  const searchFn = useCallback(
    async (params: SearchParams): Promise<PaginatedResult<RelationRecord>> => {
      const page = await client.search!(params);
      remember(page.results);
      return page;
    },
    [client, remember],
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
        renderInput={(field) => (
          <SelectedNames state={selected}>
            {(unresolvedLabel) => (
              <RelationAsyncCombobox
                field={field}
                searchFn={searchFn}
                getOptionFromResult={getOptionFromResult}
                searchFields={searchFields}
                initialOption={selected.options[0]}
                unresolvedLabel={unresolvedLabel}
                clearable={!resolvedRequired}
                disabled={fieldConfig.disabled || fieldConfig.readonly}
              />
            )}
          </SelectedNames>
        )}
      />
    );
  }

  // asyncMultiSelect
  return (
    <ControlledField
      {...commonFieldProps}
      renderInput={(field) => (
        <SelectedNames state={selected}>
          {(unresolvedLabel) => (
            <RelationAsyncMultiSelect
              field={field}
              searchFn={searchFn}
              getOptionFromResult={getOptionFromResult}
              searchFields={searchFields}
              initialOptions={selected.options}
              unresolvedLabel={unresolvedLabel}
              disabled={fieldConfig.disabled || fieldConfig.readonly}
            />
          )}
        </SelectedNames>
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
