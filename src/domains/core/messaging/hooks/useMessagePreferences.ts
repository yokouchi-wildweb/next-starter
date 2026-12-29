"use client";

// src/domains/core/messaging/hooks/useMessagePreferences.ts
//
// 本人の連絡の好み(送信チャンネル > 種別の枠 > グループ > カテゴリー、応答のまま)を読み、止め方 6 つを切り替える:
// 1 マス(setCell)・カテゴリーまるごと(setCategoryWide)・送信チャンネルまるごと(setChannelWide)・全部(setAll)・種別まるごと(setKind)・
// グループまるごと(setGroup、D123。種別とグループは上流の既定の画面に出さない: fork が部品を置く)。
// どの再開もその行だけを消す(広い行の下のマスは止まったまま。画面は応答の lockedBy で押せなくする、D254)。
// 変更の応答(変えた後の表)を SWR のキャッシュにそのまま書く(取り直さない)。
// pendingKey = 変えている最中の行(`<カテゴリー>:<送信チャンネル>`。カテゴリーまるごと `<カテゴリー>:*`・送信チャンネルまるごと `*:<送信チャンネル>`・全体 `*:*`・種別まるごと `kind:<種別>`・グループまるごと `group:<グループ>:<送信チャンネルか *>`)。部品はこれで押せなくする

import { useCallback, useState } from "react";
import useSWR from "swr";

import { useDomainMutation } from "@/lib/crud";

import {
  getMessagePreferences,
  setMessagePreference,
  type MessagePreferencesDto,
  type SetMessagePreferenceInput,
} from "../services/client/preferenceClient";
import { MESSAGE_PREFERENCES_KEY, MESSAGE_PREFERENCES_SET_KEY } from "./messagingKeys";

/** SWR のキー */

/** 全体の停止の鍵('*' '*' の行) */
export const MESSAGE_PREFERENCE_ALL = "*";

export const preferenceCellKey = (category: string, channel: string) => `${category}:${channel}`;

/** 種別まるごとの変更の pendingKey */
export const preferenceKindKey = (kind: string) => `kind:${kind}`;

/** グループまるごとの変更の pendingKey(channel 省略 = '*'、D123) */
export const preferenceGroupKey = (group: string, channel: string = MESSAGE_PREFERENCE_ALL) => `group:${group}:${channel}`;

export function useMessagePreferences(options: { enabled?: boolean } = {}) {
  const { enabled = true } = options;
  const query = useSWR<MessagePreferencesDto>(enabled ? MESSAGE_PREFERENCES_KEY : null, () => getMessagePreferences());
  const mutation = useDomainMutation<MessagePreferencesDto, SetMessagePreferenceInput>(
    MESSAGE_PREFERENCES_SET_KEY,
    (input) => setMessagePreference(input),
  );
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const { mutate } = query;
  const { trigger } = mutation;

  const set = useCallback(
    async (input: SetMessagePreferenceInput) => {
      setPendingKey(
        "kind" in input
          ? preferenceKindKey(input.kind)
          : "group" in input
            ? preferenceGroupKey(input.group, input.channel)
            : preferenceCellKey(input.category, input.channel),
      );
      try {
        const next = await trigger(input);
        await mutate(next, { revalidate: false });
        return next;
      } finally {
        setPendingKey(null);
      }
    },
    [trigger, mutate],
  );

  /** 1 マスを受け取る(receive = true)/ 止める */
  const setCell = useCallback(
    (category: string, channel: string, receive: boolean) => set({ category, channel, optedOut: !receive }),
    [set],
  );

  /** カテゴリーまるごと(すべての送信チャンネル)を止める(stop = true)/ 再開する */
  const setCategoryWide = useCallback(
    (category: string, stop: boolean) => set({ category, channel: MESSAGE_PREFERENCE_ALL, optedOut: stop }),
    [set],
  );

  /** 送信チャンネルまるごと(その送信チャンネルのすべてのカテゴリー)を止める(stop = true)/ 再開する */
  const setChannelWide = useCallback(
    (channel: string, stop: boolean) => set({ category: MESSAGE_PREFERENCE_ALL, channel, optedOut: stop }),
    [set],
  );

  /** すべての連絡を止める(stopAll = true)/ 再開する */
  const setAll = useCallback(
    (stopAll: boolean) => set({ category: MESSAGE_PREFERENCE_ALL, channel: MESSAGE_PREFERENCE_ALL, optedOut: stopAll }),
    [set],
  );

  /** 種別まるごとを止める(stop = true)/ 再開する(上流の既定の画面は出さない。fork の部品が呼ぶ) */
  const setKind = useCallback((kind: string, stop: boolean) => set({ kind, optedOut: stop }), [set]);

  /**
   * グループまるごとを止める(stop = true)/ 再開する(D123。後からグループに入ったカテゴリーも止まる)。
   * channel 省略 = すべての送信チャンネル('*')。上流の既定の画面は出さない(fork の部品 PreferenceGroupToggle が呼ぶ)
   */
  const setGroup = useCallback(
    (group: string, stop: boolean, channel?: string) => set({ group, channel: channel ?? MESSAGE_PREFERENCE_ALL, optedOut: stop }),
    [set],
  );

  return {
    preferences: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    retry: () => mutate(),
    setCell,
    setCategoryWide,
    setChannelWide,
    setAll,
    setKind,
    setGroup,
    pendingKey,
  };
}
