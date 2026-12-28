// src/domains/core/messaging/plugs/messagingLayouts/link/LinkEmail.default.tsx
// レイアウト「認証のリンク」のメールの既定の見た目(前の auth の LinkMailView と同じ部品の並び):
//   見出し → 受付の文 → ボタンの案内 → ボタン → URL の案内 → ボタンの URL をそのまま → 末尾の注意書き
// 本文だけ(全メール共通の枠・頭・末尾・配信停止のリンクはメールの送信チャンネルが包む、D236)
// 値の無い欄は描かない

import { MailButton, MailFooter, MailHeading, MailParagraph, MailUrl, type MailTheme } from "@/lib/mail";
import type { MessageLayoutEmailRecipient, MessageLayoutSummary } from "@/lib/messaging";

import type { LinkValues } from "./layout";

export type LinkEmailProps = {
  values: LinkValues;
  summary: MessageLayoutSummary;
  theme: MailTheme;
  /** 受信者(利用者の宛先を送る時だけ。上流の見た目は使わない: 宛名は fork の .replace が出す) */
  recipient?: MessageLayoutEmailRecipient;
};

export function LinkEmail({ values, theme }: LinkEmailProps) {
  const { heading, received, buttonGuide, button, urlGuide, footer } = values;
  return (
    <>
      {heading ? <MailHeading theme={theme}>{heading}</MailHeading> : null}
      {received ? <MailParagraph theme={theme}>{received}</MailParagraph> : null}
      {buttonGuide ? <MailParagraph theme={theme}>{buttonGuide}</MailParagraph> : null}
      {button ? (
        <MailButton theme={theme} href={button.url} urlGuide={null}>
          {button.label}
        </MailButton>
      ) : null}
      {urlGuide ? <MailParagraph theme={theme}>{urlGuide}</MailParagraph> : null}
      {button ? <MailUrl theme={theme} href={button.url} /> : null}
      {footer ? <MailFooter theme={theme}>{footer}</MailFooter> : null}
    </>
  );
}
