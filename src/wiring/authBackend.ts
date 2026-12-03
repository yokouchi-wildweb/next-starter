// 生成物・編集不可: pnpm generate extensions が src/lib/authBackend/extensionPoints.ts から生成する
// connectionProviders: 差す側の <ドメイン>/plugs/connectionProviders/<名前>.ts(x) か <名前>/index.ts(x)(lib は <lib>/plugs/…)の export const provider(並びは<差す側>/<名前> の順、使う時に gate.plugs で閉じたドメインの項目を外す)
// 結び目: src/lib/authBackend/extensionPoints.ts の wire(一覧を門番で絞って lib の wireConnectionProviders に渡す)

import { gate } from "@/featureGate";
import { wireConnectionProviders } from "@/lib/authBackend";

import type { ConnectionProviderItem } from "@/lib/authBackend/points";

import { provider as connectionProviders_google_google } from "@/lib/google/plugs/connectionProviders/google";
import { provider as connectionProviders_line_line } from "@/lib/line/plugs/connectionProviders/line";
import { provider as connectionProviders_x_x } from "@/lib/x/plugs/connectionProviders/x";

export const connectionProviders: { domain: string | null; name: string; requires: readonly string[]; plug: ConnectionProviderItem }[] = [
  { domain: null, name: "google", requires: [], plug: connectionProviders_google_google },
  { domain: null, name: "line", requires: [], plug: connectionProviders_line_line },
  { domain: null, name: "x", requires: [], plug: connectionProviders_x_x },
];

export const connectionProviderRegistry = wireConnectionProviders({ connectionProviders: gate.plugs(connectionProviders) });
