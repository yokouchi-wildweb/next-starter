"use client";

// src/domains/core/messaging/hooks/useInboxList.ts
//
// 受け取り箱の一覧の流れ(入れ物 InboxList と、一覧を自分で組む fork の画面が呼ぶ):
// - query = useInboxItems(カーソルのモード。InfiniteScrollList に渡す)・unreadCount = 未読の数
// - open(item): 詳細を開き、未読なら既読にして一覧の印を変える(updateItems、取り直さない。失敗は知らせて詳細は見せる)
//   rowAction "link" で行に行き先(item.link)があれば、詳細は開かずに既読にして棚の router で移る(編集済みの守りを通る。外の URL は router がページごと移る)。
//   行き先の無い行は詳細を開く。表示の形は詳細のモーダル 1 つのまま(D134・D227)
// - detail: 開いた行の詳しい表示(useInboxItemDetail。一覧は要約だけなので、レイアウト・欄の中身・欄の宣言はここで取る。取れるまでは opened の要約)
// - canMarkAll: 「すべて既読」を押せるか(未読が 0 と分かった時と、数を読んでいる間だけ押せない)
// - markAll: 全部既読にして一覧の未読の印を変え、結果を知らせる(二度押しは止める)

import { useCallback, useState } from "react";

import { useShelfRouter } from "@/components/Navigation/NavigationPort";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { err } from "@/lib/errors";
import { useToast } from "@/lib/toast";

import type { InboxItemDto } from "../services/client/inboxClient";

import { useInboxItemDetail } from "./useInboxItemDetail";
import { useInboxItems, type UseInboxItemsOptions } from "./useInboxItems";
import { useInboxUnreadCount } from "./useInboxUnreadCount";
import { useMarkAllInboxRead } from "./useMarkAllInboxRead";
import { useMarkInboxItemRead } from "./useMarkInboxItemRead";

/** 行を押した時の動き: modal = 詳細のモーダル(既定)/ link = 行き先へ移る(行き先の無い行はモーダル) */
export type InboxRowAction = "modal" | "link";

export type UseInboxListOptions = UseInboxItemsOptions & {
  /** 既定 "modal" */
  rowAction?: InboxRowAction;
};

export function useInboxList({ rowAction = "modal", ...options }: UseInboxListOptions = {}) {
  const { showToast } = useToast();
  const router = useShelfRouter();
  const query = useInboxItems(options);
  const { count: unreadCount, isLoaded: unreadLoaded, error: unreadError } = useInboxUnreadCount({ enabled: options.enabled });
  const { markRead } = useMarkInboxItemRead();
  const { markAllRead } = useMarkAllInboxRead();
  const [opened, setOpened] = useState<InboxItemDto | null>(null);
  const { updateItems } = query;
  const { detail, isLoading: isDetailLoading, error: detailError } = useInboxItemDetail(opened?.id ?? null);

  const open = useCallback(
    (item: InboxItemDto) => {
      const link = rowAction === "link" ? item.link : null;
      if (!link) setOpened(item);
      if (!item.read) {
        markRead(item.id)
          .then(() =>
            updateItems(
              (row) => row.id === item.id,
              (row) => ({ ...row, read: true }),
            ),
          )
          .catch((error: unknown) => showToast(err(error, "既読にできませんでした"), "error"));
      }
      if (!link) return;
      // 既読の結果は待たない(失敗は知らせるだけで移動は止めない)
      router.push(link);
    },
    [rowAction, router, markRead, updateItems, showToast],
  );

  const close = useCallback(() => setOpened(null), []);

  const { execute: markAll, isExecuting: isMarkingAll } = useAsyncAction(async () => {
    try {
      await markAllRead();
      updateItems(
        (row) => !row.read,
        (row) => ({ ...row, read: true }),
      );
      showToast("すべて既読にしました", "success");
    } catch (error) {
      showToast(err(error, "すべて既読にできませんでした"), "error");
    }
  });

  // 未読の数を読めなかった時は押せる(0 と見て止めない。全部既読は何度押しても同じ結果)
  const canMarkAll = unreadLoaded ? unreadCount > 0 : Boolean(unreadError);

  return { query, unreadCount, canMarkAll, opened, detail, isDetailLoading, detailError, open, close, markAll, isMarkingAll };
}
