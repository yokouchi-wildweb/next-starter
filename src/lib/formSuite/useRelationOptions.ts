// src/lib/formSuite/useRelationOptions.ts
// 写し(entities/display.ts)の relations を基にリレーション先のデータを取得し、
// FieldRenderer の insertBefore 形式で返すフック

"use client";

import { useCallback, useMemo } from "react";
import useSWR, { useSWRConfig } from "swr";
import axios from "axios";
import type { BuiltinFormInput, DomainDisplayRelation } from "@/lib/domain";
import { getFormRelations, getStaticRelations, isAsyncRelationFormInput, isCustomRelationFormInput, relationOptionsKey } from "@/lib/domain";
import { toCamelCase } from "@/lib/stringCase/index.mjs";

import type { FieldConfig } from "./Field/types";
import type { InsertFieldsMap } from "./FieldRenderer/types";

/**
 * 写し(entities/display.ts)の relations の型(userProfile の関連も同じ形)。キーは写しの関連の型(DomainDisplayRelation)から取る
 */
type RelationConfig = Pick<
  DomainDisplayRelation,
  "domain" | "label" | "fieldName" | "fieldType" | "relationType" | "required" | "formInput" | "labelField" | "searchFields"
>;

/**
 * 写しの型（relations 部分のみ）
 */
type RelationSource = {
  relations?: readonly RelationConfig[];
};

/**
 * リレーション先のデータ（最低限 id と name を持つ）
 */
type RelationData = {
  id: string;
  name: string;
};

// 「どの関連がフォームに出るか」「どれを全件取得するか」「SWR キー」の判定は
// src/lib/domain/relations/relationOptions.mjs に集約してある(SSR 先読みの loader と生成器も同じものを使う)。
// ここに判定を書き足さない

/** 非同期検索対応の formInput かどうかを判定 */
function isAsyncFormInput(formInput?: string): formInput is "asyncCombobox" | "asyncMultiSelect" {
  return isAsyncRelationFormInput(formInput);
}

/** 関連先ドメイン → 選択肢の行。SSR 先読み(adminRelationOptions loader)も同じ形で fallback を渡す */
type RelationDataMap = Record<string, RelationData[]>;

/**
 * 関連先のどれかを読めなかった。読めた分(前の失敗までに読めた分も含む)を一緒に運ぶので、読めた欄はそのまま使える。
 * 投げるのは SWR に失敗として渡すため: 前の data(SSR の先読み・前回の選択肢)が残り、自動の再取得も働く
 */
class RelationOptionsError extends Error {
  constructor(
    readonly loaded: RelationDataMap,
    readonly failures: Record<string, unknown>,
  ) {
    super("関連の選択肢の一部を取得できませんでした", { cause: Object.values(failures)[0] });
    this.name = "RelationOptionsError";
  }
}

/** 一覧を見る権限が無い(403)。読み直しても変わらないので失敗ではなく空の選択肢にする(SSR の先読みも拒否を空にする) */
const isDenied = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 403;

/**
 * 複数のリレーション先データを並列取得するための fetcher
 * （非同期検索のリレーションは除外して呼び出される）。1 つの失敗は他の関連先に及ばない
 */
async function fetchRelationData(relations: RelationConfig[], loadedBefore: RelationDataMap): Promise<RelationDataMap> {
  const loaded: RelationDataMap = { ...loadedBefore };
  const failures: Record<string, unknown> = {};
  await Promise.all(
    relations.map(async ({ domain }) => {
      try {
        loaded[domain] = (await axios.get<RelationData[]>(`/api/${toCamelCase(domain)}`)).data;
      } catch (error) {
        if (isDenied(error)) loaded[domain] = [];
        else failures[domain] = error;
      }
    }),
  );
  if (Object.keys(failures).length > 0) throw new RelationOptionsError(loaded, failures);
  return loaded;
}

/**
 * リレーション設定からフィールド設定を生成（従来の全件取得パターン）
 */
function buildStaticRelationFieldConfig(
  relation: RelationConfig,
  data: RelationData[] | undefined,
  optionsFailure: FieldConfig["optionsFailure"],
): FieldConfig {
  const labelField = relation.labelField ?? "name";
  const options = data?.map((item) => ({
    value: item.id,
    label: String((item as Record<string, unknown>)[labelField] ?? item.id),
  }));

  // formInput が明示指定されていればそれを使用、なければデフォルト
  const formInput = (relation.formInput ??
    (relation.relationType === "belongsTo" ? "select" : "checkbox")) as BuiltinFormInput;
  const fieldType = relation.relationType === "belongsToMany" ? "array" : undefined;

  return {
    name: relation.fieldName,
    label: relation.label,
    formInput,
    ...(fieldType && { fieldType }),
    ...(options ? { options } : { optionsFailure }),
    required: relation.required,
  };
}

/**
 * 非同期検索リレーションの FieldConfig を生成
 * データは取得せず、ConfiguredAsyncRelationField が使うメタデータだけを載せる
 */
function buildAsyncRelationFieldConfig(
  relation: RelationConfig,
): FieldConfig {
  const formInput = relation.formInput as BuiltinFormInput;
  const fieldType = relation.relationType === "belongsToMany" ? "array" : undefined;
  const apiPath = `/api/${toCamelCase(relation.domain)}`;
  const labelField = relation.labelField ?? "name";

  return {
    name: relation.fieldName,
    label: relation.label,
    formInput,
    ...(fieldType && { fieldType }),
    required: relation.required,
    // 非同期リレーション用メタデータ
    asyncApiPath: apiPath,
    asyncLabelField: labelField,
    asyncSearchFields: relation.searchFields ? [...relation.searchFields] : undefined,
  };
}

/**
 * カスタム UI リレーションの FieldConfig を生成
 * データ取得もメタデータ構築もせず、最小限の FieldConfig だけを返す。
 * FieldRenderer が beforeField/afterField で注入されたカスタムコンポーネントを描画する。
 */
function buildCustomRelationFieldConfig(
  relation: RelationConfig,
): FieldConfig {
  const fieldType = relation.relationType === "belongsToMany" ? "array" : undefined;

  return {
    name: relation.fieldName,
    label: relation.label,
    formInput: "custom",
    ...(fieldType && { fieldType }),
    required: relation.required,
  };
}

/**
 * useRelationOptions の戻り値
 */
export type UseRelationOptionsResult = {
  /** insertBefore に渡す形式のフィールドマップ */
  insertBefore: InsertFieldsMap;
  /** 最初の取得中かどうか（失敗した後の読み直しでは true にならない: フォームを骨組みに戻さない） */
  isLoading: boolean;
  /** 読めなかった関連があるとき、その失敗。欄には insertBefore の optionsFailure が理由と読み直しを出すので、画面が出さなくてよい */
  error: Error | undefined;
  /** 選択肢を読み直す */
  reload: () => void;
};

/**
 * 写しの relations を基にリレーション先のデータを取得し、
 * FieldRenderer の insertBefore 形式で返すフック
 *
 * @param domainConfig - 写し（entities/display.ts の domainDisplay）
 * @returns InsertFieldsMap 形式のフィールド設定
 *
 * @example
 * ```tsx
 * import { domainDisplay } from "@/domains/sample/entities/display";
 *
 * function SampleFields({ methods }) {
 *   const { insertBefore, isLoading } = useRelationOptions(domainDisplay);
 *
 *   if (isLoading) return <FormSkeleton />;
 *
 *   return (
 *     <FieldRenderer
 *       baseFields={domainConfig.fields}
 *       insertBefore={insertBefore}
 *       ...
 *     />
 *   );
 * }
 * ```
 */
export function useRelationOptions(
  domainConfig: RelationSource
): UseRelationOptionsResult {
  // フォームに出る関連(belongsTo と表側の belongsToMany。hasMany と逆側は除外)
  const relations = getFormRelations(domainConfig) as RelationConfig[];

  // 同期取得が必要なリレーション（async / custom 以外）
  const staticRelations = getStaticRelations(domainConfig) as RelationConfig[];

  const hasStaticRelations = staticRelations.length > 0;
  const hasRelations = relations.length > 0;

  // SWR キー(同期取得が必要なリレーションのみ)。生成された管理画面はサーバーで同じキーの fallback を渡す
  const swrKey = relationOptionsKey(staticRelations);

  const { cache } = useSWRConfig();
  const { data, error, isValidating, mutate } = useSWR<RelationDataMap, Error>(
    swrKey,
    () => {
      // 前の失敗までに読めた分を引き継ぐ(次の失敗が別の関連先でも、読めた選択肢は消えない)
      const before: unknown = swrKey ? cache.get(swrKey)?.error : undefined;
      return fetchRelationData(staticRelations, before instanceof RelationOptionsError ? before.loaded : {});
    },
    {
      revalidateOnFocus: false,
    }
  );
  const reload = useCallback(() => void mutate(), [mutate]);
  const isPending = hasStaticRelations && !data && !error;

  // InsertFieldsMap を生成
  const insertBefore = useMemo<InsertFieldsMap>(() => {
    // 同期リレーションのデータがまだ取得中の場合は空を返す
    if (isPending) {
      return {};
    }
    const failed = error instanceof RelationOptionsError ? error : undefined;
    const loaded: RelationDataMap = { ...data, ...failed?.loaded };
    if (!hasRelations) {
      return {};
    }

    // 元の relations 配列の順序を保持しつつ FieldConfig を生成
    const fieldConfigs: FieldConfig[] = relations.map((relation) => {
      if (isCustomRelationFormInput(relation.formInput)) {
        return buildCustomRelationFieldConfig(relation);
      }
      if (isAsyncFormInput(relation.formInput)) {
        return buildAsyncRelationFieldConfig(relation);
      }
      const { domain } = relation;
      return buildStaticRelationFieldConfig(
        relation,
        loaded[domain],
        { error: failed?.failures[domain] ?? error, onReload: reload, isReloading: isValidating },
      );
    });

    return {
      __first__: fieldConfigs,
    };
  }, [hasRelations, isPending, data, error, isValidating, reload, relations]);

  return {
    insertBefore,
    // 非同期リレーションのみの場合は isLoading にならない
    isLoading: isPending,
    error,
    reload,
  };
}
