// src/lib/mail/frame/MailFrame.default.tsx
// 上流の既定のメールの枠(1 行スイッチ ./MailFrame.tsx が指す)。fork は全メールの枠(色・頭・末尾の描き方)を ./MailFrame.replace.tsx で丸ごと替え、スイッチを向け替える(同じ export: MAIL_FONT_FAMILY・MailFrame・MailFrameProps)
// 共通のヘッダー(ロゴ / 名前)とフッター(共通の文 + 配信停止のリンク)は値で受けて枠が描く(全メールで 1 つ。値は呼び手が渡す: lib は事業の値を読まない)

import type { CSSProperties, ReactNode } from "react";

import { Body, Container, Head, Html, Preview } from "@react-email/components";

import { MailFooter, MailHeader, MailNote, MailUrl } from "./parts";
import type { MailFrameFooter, MailFrameHeader } from "./frameParts";
import type { MailTheme } from "./theme";

export const MAIL_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Ubuntu, sans-serif';

export type MailFrameProps = {
  /** メールの色(枠の背景と本文の箱。中の部品へは各部品の theme で渡す。束ねるなら createMailParts) */
  theme: MailTheme;
  /** 受信一覧に出る下見の文(preheader)。省略時は出さない */
  preview?: string;
  /** html の lang(既定 ja) */
  lang?: string;
  children: ReactNode;
  /** 共通のヘッダー(省略 = 出さない) */
  header?: MailFrameHeader;
  /** 共通のフッター(省略 = 出さない) */
  footer?: MailFrameFooter;
  /** 外側(背景)の style の上書き */
  bodyStyle?: CSSProperties;
  /** 内側(本文の箱)の style の上書き */
  containerStyle?: CSSProperties;
};

/**
 * メールの共通の枠(Html・Head・Preview・Body・Container)。色は theme で受ける。
 */
export function MailFrame({
  theme,
  preview,
  lang = "ja",
  children,
  header,
  footer,
  bodyStyle,
  containerStyle,
}: MailFrameProps) {
  return (
    <Html lang={lang}>
      <Head />
      {preview ? <Preview>{preview}</Preview> : null}
      <Body
        style={{
          backgroundColor: theme.muted,
          fontFamily: MAIL_FONT_FAMILY,
          ...bodyStyle,
        }}
      >
        <Container
          style={{
            backgroundColor: theme.background,
            margin: "0 auto",
            padding: "40px 20px",
            maxWidth: "560px",
            ...containerStyle,
          }}
        >
          {header && (header.logoSrc || header.name) ? (
            <MailHeader theme={theme} logoSrc={header.logoSrc} logoAlt={header.name ?? ""}>
              {header.logoSrc ? null : header.name}
            </MailHeader>
          ) : null}
          {children}
          {footer?.text ? (
            <MailFooter theme={theme} style={{ whiteSpace: "pre-wrap" }}>
              {footer.text}
            </MailFooter>
          ) : null}
          {footer?.unsubscribeUrl ? (
            <MailNote theme={theme} align="center">
              この種類のメールが不要な場合は <MailUrl theme={theme} href={footer.unsubscribeUrl}>配信停止</MailUrl> できます。
            </MailNote>
          ) : null}
        </Container>
      </Body>
    </Html>
  );
}
