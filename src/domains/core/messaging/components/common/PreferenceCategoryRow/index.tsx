// src/domains/core/messaging/components/common/PreferenceCategoryRow/index.tsx
// 部品(props だけ): 1 つの送信チャンネルの中の 1 つのカテゴリー(題・説明・その送信チャンネルでの切り替え。入 = 受け取る)。
// 入/切は本人の状態(ownOptedOut)。広い停止(lockedBy: すべて・送信チャンネル・カテゴリー・グループ・種別まるごと)が効いている間は
// 本人の状態のまま押せず、理由の文を出す(切の表示に寄せない。広い停止を外せば本人の状態がそのまま生きる)。
// 行に足す操作(カテゴリーまるごとの切り替えなど)は children

"use client";

import type { ReactNode } from "react";

import { SwitchInput } from "@/components/Input/SwitchInput";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";

import { messagingConfig } from "@/domains/core/messaging/config";

import type {
  MessagePreferenceCategoryDto,
  MessagePreferenceVia,
} from "@/domains/core/messaging/services/client/preferenceClient";

export type PreferenceCategoryRowProps = {
  /** 1 つの送信チャンネルでのカテゴリー(応答の channels[].kinds[].groups[].categories[]) */
  category: MessagePreferenceCategoryDto;
  /** 送信チャンネルの表示名(切り替えの読み上げ) */
  channelLabel: string;
  /** 押せなくする(変えている最中。広い停止の下は category.lockedBy で部品が押せなくする) */
  disabled?: boolean;
  /** receive = true で受け取る */
  onChange: (receive: boolean) => void;
  children?: ReactNode;
};

/** 広い停止で押せない理由(null = 広い停止は無い。応答の lockedBy を渡す。via を渡すと cell は null) */
export function preferenceViaReason(via: MessagePreferenceVia | null): string | null {
  const { texts } = messagingConfig.preferences;
  switch (via) {
    case "all":
      return texts.viaAll;
    case "category":
      return texts.viaCategory;
    case "group":
      return texts.viaGroup;
    case "channel":
      return texts.viaChannel;
    case "kind":
      return texts.viaKind;
    default:
      return null;
  }
}

export function PreferenceCategoryRow({ category, channelLabel, disabled = false, onChange, children }: PreferenceCategoryRowProps) {
  const reason = preferenceViaReason(category.lockedBy);
  return (
    <Stack gap="2xs">
      <Flex justify="between" align="center" gap="lg">
        <Stack gap="none">
          <Span>{category.label}</Span>
          {category.description ? (
            <Para size="sm" tone="muted">
              {category.description}
            </Para>
          ) : null}
          {reason ? (
            <Span size="xs" tone="muted">
              {reason}
            </Span>
          ) : null}
        </Stack>
        <SwitchInput
          value={!category.ownOptedOut}
          onChange={(receive) => onChange(receive)}
          disabled={disabled || category.lockedBy !== null}
          aria-label={messagingConfig.preferences.texts.receiveOnChannel.replace("{name}", category.label).replace("{channel}", channelLabel)}
        />
      </Flex>
      {children}
    </Stack>
  );
}
