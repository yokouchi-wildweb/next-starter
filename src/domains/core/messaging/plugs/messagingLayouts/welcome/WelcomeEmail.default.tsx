// src/domains/core/messaging/plugs/messagingLayouts/welcome/WelcomeEmail.default.tsx
// レイアウト「ようこそ」のメールの既定の見た目(前の user の WelcomeMailView と同じ部品の並び):
//   お祝いの見出し → お礼 → 区切り → 案内 → ボタン(あれば)→ 区切り → 末尾の注意書き
// 本文だけ(全メール共通の枠・頭(ロゴ)・末尾・配信停止のリンクはメールの送信チャンネルが包む、D236。ロゴの下の札 badge は頭と一緒に出さなくなった)
// 文の改行はそのまま出す。値の無い欄は描かない

import {
  MailButton,
  MailDivider,
  MailFooter,
  MailParagraph,
  type MailTheme,
} from "@/lib/mail";
import type { MessageLayoutEmailRecipient, MessageLayoutSummary } from "@/lib/messaging";

import type { WelcomeValues } from "./layout";

export type WelcomeEmailProps = {
  values: WelcomeValues;
  summary: MessageLayoutSummary;
  theme: MailTheme;
  /** 受信者(利用者の宛先を送る時だけ。上流の見た目は使わない: 宛名は fork の .replace が出す) */
  recipient?: MessageLayoutEmailRecipient;
};

export function WelcomeEmail({ values, theme }: WelcomeEmailProps) {
  const { heading, thanks, guide, button, footer } = values;
  return (
    <>
      {heading ? (
        <MailParagraph
          theme={theme}
          align="center"
          style={{ color: theme.primary, fontSize: "20px", fontWeight: "700", margin: "0 0 16px" }}
        >
          {heading}
        </MailParagraph>
      ) : null}
      {thanks ? (
        <MailParagraph theme={theme} align="center" preWrap style={{ lineHeight: "28px", margin: "0 0 24px" }}>
          {thanks}
        </MailParagraph>
      ) : null}
      <MailDivider theme={theme} />
      {guide ? (
        <MailParagraph theme={theme} align="center" preWrap style={{ lineHeight: "28px", margin: "0 0 16px" }}>
          {guide}
        </MailParagraph>
      ) : null}
      {button ? (
        <MailButton theme={theme} href={button.url} tone="accent" style={{ padding: "14px 28px" }} sectionStyle={{ margin: "0 0 24px" }}>
          {button.label}
        </MailButton>
      ) : null}
      <MailDivider theme={theme} />
      {footer ? (
        <MailFooter theme={theme} style={{ lineHeight: "24px", margin: "0", marginTop: "0", whiteSpace: "pre-wrap" }}>
          {footer}
        </MailFooter>
      ) : null}
    </>
  );
}
