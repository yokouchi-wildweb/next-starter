// src/domains/core/auth/hooks/useSetAccountPassword.ts

"use client";

import { useDomainMutation } from "@/lib/crud";

import {
  setAccountPassword,
  type SetAccountPasswordInput,
} from "../services/client/setAccountPassword";

/**
 * 管理者が利用者のパスワードを設定するフック(管理者操作)
 * パスワードはどのキャッシュの利用者にも載らないので再検証はしない
 */
export const useSetAccountPassword = () =>
  useDomainMutation<void, SetAccountPasswordInput>("auth/set-account-password", setAccountPassword);
