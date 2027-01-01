// src/domains/core/messaging/components/InboxHeaderBell/index.tsx
// セクションコンテナ(利用者のヘッダーの通知のベル)。流れは hook useInboxBell(門 messagingInbox・ログイン・
// messagingConfig.inbox.showBell。見えない時は取りに行かない)、見た目は部品 InboxBell。
// 上流の利用者の枠の点 userHeaderActions の項目(../../plugs/userHeaderActions/inboxBell.tsx)が差す

"use client";

import { InboxBell } from "@/domains/core/messaging/components/common/InboxBell";
import { useInboxBell } from "@/domains/core/messaging/hooks/useInboxBell";

export function InboxHeaderBell() {
  const { visible, count, countFailed, href } = useInboxBell();
  if (!visible) return null;
  return <InboxBell count={count} countFailed={countFailed} href={href} />;
}
