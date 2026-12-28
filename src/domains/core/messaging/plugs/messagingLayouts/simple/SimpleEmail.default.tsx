// src/domains/core/messaging/plugs/messagingLayouts/simple/SimpleEmail.default.tsx
// レイアウト「シンプル」のメールの既定の見た目(本文だけ。全メール共通の枠・頭・末尾・配信停止のリンクはメールの送信チャンネルが包む、D236): 件名の見出し → サムネイル → 本文 → リンクのボタン。
// 値の無い欄は描かない。画像の値(storage:// の参照)は表示できる URL にしてから描く

import { MailButton, MailHeading, MailImage, MailParagraph, type MailTheme } from "@/lib/mail";
import type { MessageLayoutEmailRecipient, MessageLayoutSummary, MessageLayoutValues } from "@/lib/messaging";
import { toStorageDisplaySrc } from "@/lib/storage";

export type SimpleEmailProps = {
  values: MessageLayoutValues;
  summary: MessageLayoutSummary;
  theme: MailTheme;
  /** 受信者(利用者の宛先を送る時だけ。上流の見た目は使わない: 宛名は fork の .replace が出す) */
  recipient?: MessageLayoutEmailRecipient;
};

type SimpleFields = { image?: string; body?: string; link?: { label: string; url: string } };

export function SimpleEmail({ values, summary, theme }: SimpleEmailProps) {
  const { image, body, link } = values as SimpleFields;
  const src = image ? toStorageDisplaySrc(image) : null;
  return (
    <>
      <MailHeading theme={theme}>{summary.title}</MailHeading>
      {src ? <MailImage src={src} alt="" /> : null}
      {body ? (
        <MailParagraph theme={theme} preWrap>
          {body}
        </MailParagraph>
      ) : null}
      {link?.url ? (
        <MailButton theme={theme} href={link.url}>
          {link.label}
        </MailButton>
      ) : null}
    </>
  );
}
