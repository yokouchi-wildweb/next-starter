// src/lib/crud/components/Buttons/relationChoices.tsx
// 関連のボタン(BelongsTo* / BelongsToMany* と一括版)の選択肢の読み。4 つのボタンで 1 つ。
// - 読めるまでポップオーバーを開かせない(空の選択肢で「なし」や「全部外す」を確定させない)
// - 読めなかった時は RelationReloadButton を代わりに出す: 押すと読み直し、また失敗したら理由をトーストで出す
// - 一度読めた後の読み直しの失敗では、読めている選択肢をそのまま使う

"use client";

import { useState } from "react";
import useSWR from "swr";
import axios from "axios";
import { RotateCw } from "lucide-react";

import { Button } from "@/components/Button/Button";
import { type ButtonStyleProps } from "@/components/Button/variants";
import { err } from "@/lib/errors";
import { useToast } from "@/lib/toast";

/** 選択肢として読む関連先の行の形 */
export type RelationData = {
  id: string;
  name: string;
};

const LOAD_FAILED = "選択肢を取得できませんでした";

const fetchChoices = async (url: string) => (await axios.get<RelationData[]>(url)).data;

/** 関連先の選択肢を読む。apiPath = null(選択肢を props で受けた時)は読まない */
export function useRelationChoices(apiPath: string | null) {
  const { data, error, mutate } = useSWR<RelationData[]>(apiPath, fetchChoices, { revalidateOnFocus: false });
  const isMissing = apiPath !== null && data === undefined;
  return {
    data,
    /** まだ読めていない(失敗もしていない) */
    isLoading: isMissing && !error,
    /** 読めなかった理由(読めている選択肢が無い時だけ) */
    error: isMissing ? error : undefined,
    /** 作った選択肢を足した後などの取り直し */
    refresh: () => void mutate(),
    /** 読み直す。また失敗したら投げる */
    reload: async () => {
      if (apiPath) await mutate(fetchChoices(apiPath), { revalidate: false });
    },
  };
}

type RelationReloadButtonProps = Partial<Pick<ButtonStyleProps, "size" | "variant">> & {
  choices: Pick<ReturnType<typeof useRelationChoices>, "error" | "reload">;
  /** 元のボタンの文 */
  label: string;
  disabled?: boolean;
};

/** 選択肢が読めなかった時に、元のボタンの代わりに出す読み直しのボタン */
export function RelationReloadButton({ choices, label, size, variant, disabled }: RelationReloadButtonProps) {
  const [isReloading, setIsReloading] = useState(false);
  const { showToast } = useToast();

  const handleReload = async () => {
    setIsReloading(true);
    try {
      await choices.reload();
    } catch (error) {
      showToast(err(error, LOAD_FAILED), "error");
    } finally {
      setIsReloading(false);
    }
  };

  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      disabled={disabled}
      loading={isReloading}
      title={err(choices.error, LOAD_FAILED)}
      onClick={handleReload}
    >
      {!isReloading && <RotateCw className="h-4 w-4" />}
      {label}を再読み込み
    </Button>
  );
}
