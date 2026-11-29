// src/domains/core/messaging/plugs/userHeaderActions/inboxBell.tsx
// 点 userHeaderActions(利用者のヘッダーの右側、宣言 src/app/(user)/_layout/extensionPoints.ts)の項目: 通知のベル(未読の数つき、押すと /messages)。
// messaging が閉じれば門番が外す(枠は名前ごと一覧から消えた前提で描く、D25)。
// お知らせの機能(門 messagingInbox)はドメインを持たないので項目の絞りでは外れない: 門と messagingConfig.inbox.showBell は hook useInboxBell が見る(D226)

import { InboxHeaderBell } from "../../components/InboxHeaderBell";
import type { FramePart } from "@/app/_layout/points";

export const part: FramePart = InboxHeaderBell;

/** 並び(上流の項目は 0。fork の項目は自分の数で前後に並べる) */
export const order = 0;
