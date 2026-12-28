// src/domains/core/messaging/plugs/messagingLayouts/statement/StatementEmail.default.tsx
// レイアウト「明細」のメールの既定の見た目(前の wallet の NoticeMailView と同じ部品の並び):
//   宛名 → 区切り → 本文(改行はそのまま)→ 区切り → 末尾の注意書き
// 本文だけ(全メール共通の枠・頭(ロゴ)・末尾・配信停止のリンクはメールの送信チャンネルが包む、D236。ロゴの下の札 badge は頭と一緒に出さなくなった)
// 値の無い欄は描かない

import { MailDivider, MailFooter, MailParagraph, type MailTheme } from "@/lib/mail";
import type { MessageLayoutEmailRecipient, MessageLayoutSummary } from "@/lib/messaging";

import type { StatementValues } from "./layout";

export type StatementEmailProps = {
  values: StatementValues;
  summary: MessageLayoutSummary;
  theme: MailTheme;
  /** 受信者(利用者の宛先を送る時だけ。上流の見た目は使わない: 宛名は fork の .replace が出す) */
  recipient?: MessageLayoutEmailRecipient;
};

export function StatementEmail({ values, theme }: StatementEmailProps) {
  const { addressee, body, footer } = values;
  return (
    <>
      {addressee ? (
        <MailParagraph theme={theme} style={{ fontSize: "15px", lineHeight: "24px", margin: "0 0 8px" }}>
          {addressee}
        </MailParagraph>
      ) : null}
      <MailDivider theme={theme} style={{ margin: "16px 0" }} />
      {body ? (
        <MailParagraph theme={theme} preWrap style={{ fontSize: "15px", lineHeight: "26px", margin: "0" }}>
          {body}
        </MailParagraph>
      ) : null}
      <MailDivider theme={theme} style={{ margin: "16px 0" }} />
      {footer ? (
        <MailFooter
          theme={theme}
          style={{ fontSize: "13px", lineHeight: "22px", margin: "0", marginTop: "0", whiteSpace: "pre-wrap" }}
        >
          {footer}
        </MailFooter>
      ) : null}
    </>
  );
}
