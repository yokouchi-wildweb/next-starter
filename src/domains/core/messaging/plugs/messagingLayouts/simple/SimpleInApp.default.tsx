// src/domains/core/messaging/plugs/messagingLayouts/simple/SimpleInApp.default.tsx
// レイアウト「シンプル」のお知らせ(受け取り箱の詳しい表示)の既定の見た目。props だけの部品(hook なし)。
// 画像 → 見出し(あれば)→ 本文 → 項目と値の表(値の空の行は出さない)→ ボタン。件名は呼び手(受け取り箱の画面)が見出しに出すので、見出しは件名と別の時だけ

import { LinkButton } from "@/components/Button/LinkButton";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { AppImage } from "@/components/Media/AppImage";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import type { MessageLayoutSummary, MessageLayoutValues } from "@/lib/messaging";

import { visibleDetails, type SimpleValues } from "./layout";

export type SimpleInAppProps = {
  values: MessageLayoutValues;
  summary: MessageLayoutSummary;
};

export function SimpleInApp({ values }: SimpleInAppProps) {
  const fields = values as SimpleValues;
  const { image, heading, body, button } = fields;
  const rows = visibleDetails(fields);
  const showHeading = heading?.trim() && heading.trim() !== fields.subject?.trim();
  return (
    <Stack gap="sm" data-slot="simple-in-app">
      {image ? (
        <AppImage src={image} alt="" sizes="card" objectFit="contain" className="aspect-video w-full rounded-md bg-muted" />
      ) : null}
      {showHeading ? (
        <Para weight="semiBold" className="my-0 break-words">
          {heading}
        </Para>
      ) : null}
      {body ? <Para className="whitespace-pre-wrap break-words">{body}</Para> : null}
      {rows.length > 0 ? (
        <Stack gap="xs" className="rounded-md bg-muted p-3" data-slot="simple-in-app-details">
          {rows.map((row, index) => (
            <Stack key={index} gap="none">
              <Span size="xs" tone="muted">
                {row.key}
              </Span>
              <Span size="sm" weight="medium" className="break-words">
                {row.value}
              </Span>
            </Stack>
          ))}
        </Stack>
      ) : null}
      {button?.url ? (
        <Flex justify="center">
          <LinkButton href={button.url} variant="outline">
            {button.label}
          </LinkButton>
        </Flex>
      ) : null}
    </Stack>
  );
}
