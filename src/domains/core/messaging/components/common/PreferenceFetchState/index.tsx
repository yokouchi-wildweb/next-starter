// src/domains/core/messaging/components/common/PreferenceFetchState/index.tsx
// 部品(props だけ): 通知設定の応答がまだ無い時の見せ方(取れなかった = 文 +［再試行］、取っている最中 = 読み込みの印、どちらでもない = 何も出さない)。
// 文言は設定 messagingConfig.preferences.texts(fetchFailed・retryLabel)

"use client";

import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { InlineLoader } from "@/components/Overlays/Loading";
import { Para } from "@/components/TextBlocks/Para";
import { err } from "@/lib/errors";

import { messagingConfig } from "@/domains/core/messaging/config";

export type PreferenceFetchStateProps = {
  error: unknown;
  isLoading: boolean;
  onRetry: () => void;
};

export function PreferenceFetchState({ error, isLoading, onRetry }: PreferenceFetchStateProps) {
  const { texts } = messagingConfig.preferences;
  if (error) {
    return (
      <Stack gap="xs">
        <Para tone="destructive" align="center">
          {err(error, texts.fetchFailed)}
        </Para>
        <Flex justify="center">
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            {texts.retryLabel}
          </Button>
        </Flex>
      </Stack>
    );
  }
  return isLoading ? <InlineLoader /> : null;
}
