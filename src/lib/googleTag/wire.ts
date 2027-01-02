// src/lib/googleTag/wire.ts
//
// 結び目 wireGoogleTag(宣言 ./extensionPoints.ts の wire)。生成物 src/wiring/googleTag.ts が門番で絞った点 googleTagChannels の一覧を渡し、
// 判別表を結んだ <GoogleTag> を受け取る(根の src/app/layout.tsx が WebTrackingRoot の子に描く。server の部品で、表はシリアライズできる値として client の部品へ prop で渡る)。
// 表は描くたびに項目の definitions() を並びの順につなぐ。項目が無い(閉じて外された)なら空の表 = 経路を送らない

import { createElement } from "react";

import { GoogleTagLanding } from "./GoogleTagLanding";
import type { GoogleTagChannelSource } from "./landing";

export function wireGoogleTag(lists: { googleTagChannels: readonly { plug: GoogleTagChannelSource }[] }) {
  return function GoogleTag() {
    return createElement(GoogleTagLanding, { channels: lists.googleTagChannels.flatMap(({ plug }) => plug.definitions()) });
  };
}
