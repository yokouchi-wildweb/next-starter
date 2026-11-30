// 生成物・編集不可: pnpm generate extensions が src/domains/core/auth/extensionPoints.ts から生成する
// externalIdOwners: 差す側の <ドメイン>/plugs/externalIdOwners/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const owner(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)

import type { ExternalIdOwner } from "@/domains/core/auth/types";

import { owner as externalIdOwners_userLineProfile_line } from "@/domains/core/userLineProfile/plugs/externalIdOwners/line";

export const externalIdOwners: { domain: string | null; name: string; requires: readonly string[]; plug: ExternalIdOwner }[] = [
  { domain: "userLineProfile", name: "line", requires: [], plug: externalIdOwners_userLineProfile_line },
];
