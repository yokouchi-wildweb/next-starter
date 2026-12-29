// src/domains/core/messaging/components/common/PreferenceStopAll/index.tsx
// 部品(props だけ): 『すべての連絡を止める』の枠(通知設定の 1 段目の一番上)。入 = 取引の連絡を除く全部を止めている
// 文言は設定 messagingConfig.preferences.texts(stopAllLabel・stopAllDescription)

"use client";

import { SwitchInput } from "@/components/Input/SwitchInput";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";

import { messagingConfig } from "@/domains/core/messaging/config";

export type PreferenceStopAllProps = {
  /** すべての連絡を止めている(応答の allOptedOut) */
  stopped: boolean;
  /** 変えている最中は押せなくする */
  disabled?: boolean;
  /** stop = true で全部を止める */
  onChange: (stop: boolean) => void;
};

export function PreferenceStopAll({ stopped, disabled = false, onChange }: PreferenceStopAllProps) {
  const { texts } = messagingConfig.preferences;
  return (
    <Block className="rounded-md border border-border p-4">
      <Flex justify="between" align="center" gap="lg">
        <Stack gap="none">
          <Para weight="bold">{texts.stopAllLabel}</Para>
          <Para size="sm" tone="muted">
            {texts.stopAllDescription}
          </Para>
        </Stack>
        <SwitchInput value={stopped} onChange={onChange} disabled={disabled} aria-label={texts.stopAllLabel} />
      </Flex>
    </Block>
  );
}
