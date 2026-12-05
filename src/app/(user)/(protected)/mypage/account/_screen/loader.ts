// src/app/(user)/(protected)/mypage/account/_screen/loader.ts
// /mypage/account(アカウント基本情報)の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 (user)/(protected) の createLoader(access authenticated。未ログインは範囲の行き先 /login)。
// 本人のユーザーレコードと資格の要約を返す(レコードが無ければ /login)。
// セクションコンテナ(AccountDetails)の契約が user: User なので DTO も User のまま渡す(秘匿列はサービス側で null 化済み)。
// 資格の要約(auth の getCredentialSummary)はパスワードの項目の出し分けに使う(資格の置き場で分けない)。
// passwordOpen = この人がメール + パスワードを使えるか(auth の判断 emailPasswordOpenFor、D141)。false ならパスワードの項目を出さない。

import "server-only";

import { redirect } from "next/navigation";

import type { CredentialSummary } from "@/domains/core/auth/services/server/credentialSummary";
import { getCredentialSummary } from "@/domains/core/auth/services/server/credentialSummary";
import { emailPasswordOpenFor } from "@/domains/core/auth/services/server/emailPassword";
import type { User } from "@/domains/core/user/entities";
import { requireUserRecord } from "@/domains/core/user/services/server/userService";
import { createLoader } from "@/app/(user)/(protected)/guard";

export type MyPageAccountScreenData = { user: User; credentialSummary: CredentialSummary; passwordOpen: boolean };

export const loadMyPageAccountScreen = createLoader({
  access: "authenticated",
  load: async ({ getUser }): Promise<MyPageAccountScreenData> => {
    const user = await getUser();
    const record = await requireUserRecord(user, "/login");
    const credentialSummary = await getCredentialSummary(record.id);
    // レコードを読んだ直後に消えた時だけ(レコードが無い時と同じ行き先)
    if (!credentialSummary) redirect("/login");
    return { user: record, credentialSummary, passwordOpen: emailPasswordOpenFor(record.role) };
  },
});
