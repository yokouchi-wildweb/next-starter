// 生成物・編集不可: pnpm generate extensions が src/lib/authBackend/extensionPoints.ts から生成する
// loginMethods: 差す側の <ドメイン>/plugs/loginMethods/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const method(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)
// 結び目: src/lib/authBackend/extensionPoints.ts の wire(一覧を門番で絞って lib の wireLoginMethods に渡す)

import { gate } from "@/featureGate";
import { wireLoginMethods } from "@/lib/authBackend";

import type { LoginMethodItem } from "@/lib/authBackend/points";

import { method as loginMethods_line_line } from "@/lib/line/plugs/loginMethods/line";

export const loginMethods: { domain: string | null; name: string; requires: readonly string[]; plug: LoginMethodItem }[] = [
  { domain: null, name: "line", requires: [], plug: loginMethods_line_line },
];

export const loginMethodRegistry = wireLoginMethods({ loginMethods: gate.plugs(loginMethods) });
