"use client";

// src/domains/core/messaging/hooks/useInboxBell.ts
//
// 利用者のヘッダーの通知のベルの流れ(入れ物 InboxHeaderBell と、自前のベルを組む fork が呼ぶ):
// - お知らせの機能(門 messagingInbox)が開・ログイン中・messagingConfig.inbox.showBell が入の時だけ visible
//   (門は enabled を渡しても効く)。見えない時は未読の数を取りに行かない(useInboxUnreadCount の enabled: false)
// - countFailed = 未読の数を一度も読めないまま失敗した(count 0 を「未読なし」と見せない。SWR が自分で読み直す)
// - count = 本人の未読の数(既読の mutation が取り直す)、href = 受け取り箱 /messages
// 部品(見た目)は props だけの InboxBell。小窓(最近の数件)は出さない(D226)

import { useGate } from "@/featureGate/client";
import { useAuthSession } from "@/domains/core/auth/hooks/useAuthSession";

import { messagingConfig } from "../config";

import { useInboxUnreadCount } from "./useInboxUnreadCount";

/** ベルの行き先(受け取り箱の画面) */
export const INBOX_BELL_HREF = "/messages";

export type UseInboxBellOptions = {
  /** 既定 messagingConfig.inbox.showBell(門 messagingInbox が閉なら true でも見えない) */
  enabled?: boolean;
};

export function useInboxBell(options: UseInboxBellOptions = {}) {
  const { enabled = messagingConfig.inbox.showBell } = options;
  const { user } = useAuthSession();
  const inboxOpen = useGate().enabled("messagingInbox");
  const visible = inboxOpen && enabled && Boolean(user);
  const { count, isLoaded, error } = useInboxUnreadCount({ enabled: visible });
  return { visible, count: visible ? count : 0, countFailed: visible && !isLoaded && Boolean(error), href: INBOX_BELL_HREF };
}
