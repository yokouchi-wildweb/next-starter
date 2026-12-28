// src/domains/core/messaging/components/common/PreferenceCategoryRow/index.tsx
// 部品(props だけ): 1 つの送信チャンネルの中の 1 つのカテゴリー(題・説明・その送信チャンネルでの切り替え。入 = 受け取る)。
// 広い行で止まっているマスは切 + 理由。全部の停止(via all)の下だけ押せない(サーバーは全部の行を書き分けない)。
// ほかの広い行(カテゴリー・種別・送信チャンネルまるごと)の下は押せて、入にするとサーバーが 1 つの transaction で書き分ける。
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
  /** 押せなくする(変えている最中・全部を止めている間) */
  disabled?: boolean;
  /** receive = true で受け取る */
  onChange: (receive: boolean) => void;
  children?: ReactNode;
};

/** 広い行で止まっている理由(null = このマスの行か、受け取っている) */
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
  const reason = preferenceViaReason(category.via);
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
          value={!category.optedOut}
          onChange={(receive) => onChange(receive)}
          disabled={disabled || category.via === "all"}
          aria-label={messagingConfig.preferences.texts.receiveOnChannel.replace("{name}", category.label).replace("{channel}", channelLabel)}
        />
      </Flex>
      {children}
    </Stack>
  );
}
