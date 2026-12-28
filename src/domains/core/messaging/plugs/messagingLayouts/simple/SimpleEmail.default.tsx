// src/domains/core/messaging/plugs/messagingLayouts/simple/SimpleEmail.default.tsx
// レイアウト「シンプル」のメールの既定の見た目(本文だけ。全メール共通の枠・頭・末尾・配信停止のリンクはメールの送信チャンネルが包む、D236):
// 見出し(空なら件名)→ 画像 → 本文 → 項目と値の表(値の空の行は出さない)→ ボタン(押せない時の URL は MailButton が下に出す)。
// 値の無い欄は描かない。画像の値(storage:// の参照)は表示できる URL にしてから描く

import { MailButton, MailHeading, MailImage, MailInfoBox, MailParagraph, type MailTheme } from "@/lib/mail";
import type { MessageLayoutEmailRecipient, MessageLayoutSummary, MessageLayoutValues } from "@/lib/messaging";
import { toStorageDisplaySrc } from "@/lib/storage";

import { visibleDetails, type SimpleValues } from "./layout";

export type SimpleEmailProps = {
  values: MessageLayoutValues;
  summary: MessageLayoutSummary;
  theme: MailTheme;
  /** 受信者(利用者の宛先を送る時だけ。上流の見た目は使わない: 宛名は fork の .replace が出す) */
  recipient?: MessageLayoutEmailRecipient;
};

export function SimpleEmail({ values, summary, theme }: SimpleEmailProps) {
  const fields = values as SimpleValues;
  const { image, heading, body, button } = fields;
  const src = image ? toStorageDisplaySrc(image) : null;
  const rows = visibleDetails(fields);
  return (
    <>
      <MailHeading theme={theme}>{heading?.trim() ? heading : summary.title}</MailHeading>
      {src ? <MailImage src={src} alt="" /> : null}
      {body ? (
        <MailParagraph theme={theme} preWrap>
          {body}
        </MailParagraph>
      ) : null}
      {rows.length > 0 ? <MailInfoBox theme={theme} rows={rows.map((row) => ({ label: row.key, value: row.value }))} /> : null}
      {button?.url ? (
        <MailButton theme={theme} href={button.url}>
          {button.label}
        </MailButton>
      ) : null}
    </>
  );
}
