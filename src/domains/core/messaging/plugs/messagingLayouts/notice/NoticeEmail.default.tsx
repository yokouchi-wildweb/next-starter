// src/domains/core/messaging/plugs/messagingLayouts/notice/NoticeEmail.default.tsx
// レイアウト「汎用」のメールの既定の見た目(本文だけ。全メール共通の枠・頭・末尾・配信停止のリンクはメールの送信チャンネルが包む、D236): 件名の見出しとブロックを 1 種類 1 部品で並べる。
// 画像の値(storage:// の参照)は表示できる URL にしてから描く

import type { ReactElement } from "react";

import {
  MailButton,
  MailDivider,
  MailHeading,
  MailImage,
  MailInfoBox,
  MailList,
  MailParagraph,
  type MailTheme,
} from "@/lib/mail";
import type { MessageBlock, MessageLayoutEmailRecipient, MessageLayoutSummary, MessageLayoutValues } from "@/lib/messaging";
import { toStorageDisplaySrc } from "@/lib/storage";

export type NoticeEmailProps = {
  values: MessageLayoutValues;
  summary: MessageLayoutSummary;
  theme: MailTheme;
  /** 受信者(利用者の宛先を送る時だけ。上流の見た目は使わない: 宛名は fork の .replace が出す) */
  recipient?: MessageLayoutEmailRecipient;
};

function NoticeBlock({ block, theme }: { block: MessageBlock; theme: MailTheme }): ReactElement | null {
  switch (block.type) {
    case "heading":
      return <MailHeading theme={theme} style={{ fontSize: "18px" }}>{block.text}</MailHeading>;
    case "paragraph":
      return (
        <MailParagraph theme={theme} preWrap>
          {block.text}
        </MailParagraph>
      );
    case "button":
      return (
        <MailButton theme={theme} href={block.url}>
          {block.label}
        </MailButton>
      );
    case "image": {
      const src = toStorageDisplaySrc(block.src);
      return src ? <MailImage src={src} alt={block.alt} /> : null;
    }
    case "divider":
      return <MailDivider theme={theme} />;
    case "keyValueTable":
      return <MailInfoBox theme={theme} rows={block.rows.map((row) => ({ label: row.key, value: row.value }))} />;
    case "bulletList":
      return <MailList theme={theme} items={block.items} />;
  }
}

export function NoticeEmail({ values, summary, theme }: NoticeEmailProps) {
  const blocks = ((values as { blocks?: MessageBlock[] }).blocks ?? []) as MessageBlock[];
  return (
    <>
      <MailHeading theme={theme}>{summary.title}</MailHeading>
      {blocks.map((block, index) => (
        <NoticeBlock key={index} block={block} theme={theme} />
      ))}
    </>
  );
}
