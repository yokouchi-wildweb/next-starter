// src/domains/auth/hooks/useCheckActionCode.ts

"use client";

import { useCallback, useState } from "react";

import { getAuthClientOperations } from "@/domains/core/auth/services/client/authClientPort";

/** アクションコードが有効か(認証の口の checkActionCode が通れば有効。期限切れ・無効・扱わない実装は false) */
async function isActionCodeValid(oobCode: string): Promise<boolean> {
  try {
    await getAuthClientOperations().checkActionCode(oobCode);
    return true;
  } catch (error) {
    console.warn("checkActionCode() に失敗しました", error);
    return false;
  }
}

export function useCheckActionCode() {

  const [isLoading, setIsLoading] = useState(false);
  const [isValid, setIsValid] = useState<boolean | null>(null);

  const verify = useCallback(async (oobCode: string) => {
    setIsLoading(true);

    try {
      const valid = await isActionCodeValid(oobCode);
      setIsValid(valid);
      return valid;

    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    check: verify,
    isLoading,
    isValid,
  } as const;
}
