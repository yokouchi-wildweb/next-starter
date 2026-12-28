// src/lib/mail/frame/parts.tsx
//
// メールの共通の部品。style の既定値は上流のテンプレート(auth のメール)の値を写したもの。
// 揃え・色の種類は props で選び、細かい値は style で上書きする。色は各部品の theme で受ける
// (React の context は使わない。束ねるなら ./createMailParts.tsx)。

import type { CSSProperties, ReactNode } from "react";

import { Button, Heading, Hr, Img, Link, Section, Text } from "@react-email/components";

import type { MailTheme } from "./theme";

export type MailAlign = "left" | "center";

type BaseProps = {
  /** メールの色 */
  theme: MailTheme;
  children?: ReactNode;
  /** style の上書き(既定の値に重ねる) */
  style?: CSSProperties;
};

/** 見出し */
export function MailHeading({ theme, children, style }: BaseProps) {
  return (
    <Heading
      style={{
        color: theme.foreground,
        fontSize: "24px",
        fontWeight: "600",
        textAlign: "center",
        margin: "0 0 24px",
        ...style,
      }}
    >
      {children}
    </Heading>
  );
}

/** 段落 */
export function MailParagraph({
  theme,
  children,
  style,
  align = "left",
  preWrap = false,
}: BaseProps & {
  align?: MailAlign;
  /** 改行をそのまま出す(管理者が書いた本文など) */
  preWrap?: boolean;
}) {
  return (
    <Text
      style={{
        color: theme.foreground,
        fontSize: "16px",
        lineHeight: "24px",
        margin: "16px 0",
        ...(align === "center" ? { textAlign: "center" } : {}),
        ...(preWrap ? { whiteSpace: "pre-wrap" } : {}),
        ...style,
      }}
    >
      {children}
    </Text>
  );
}

/** ボタン(中央寄せの段ごと) */
/** ボタンが押せない時の控えの既定の文(MailButton の urlGuide) */
export const MAIL_BUTTON_URL_GUIDE = "ボタンが押せない場合は、次の URL を開いてください。";

export function MailButton({
  theme,
  href,
  children,
  style,
  sectionStyle,
  tone = "primary",
  urlGuide = MAIL_BUTTON_URL_GUIDE,
}: BaseProps & {
  href: string;
  /** 色の種類(primary = 主の色、accent = 強調の色) */
  tone?: "primary" | "accent";
  /** ボタンを囲む段の style の上書き */
  sectionStyle?: CSSProperties;
  /**
   * ボタンが押せない時の控え(D241): ボタンの下にこの文と URL を出す。既定 MAIL_BUTTON_URL_GUIDE、null = 出さない
   * (URL を本文に書いた見た目など、控えが要らない時だけ)
   */
  urlGuide?: string | null;
}) {
  const colors =
    tone === "accent"
      ? { backgroundColor: theme.accent, color: theme.accentForeground }
      : { backgroundColor: theme.primary, color: theme.primaryForeground };
  return (
    <Section style={{ textAlign: "center", margin: "32px 0", ...sectionStyle }}>
      <Button
        href={href}
        style={{
          ...colors,
          borderRadius: "6px",
          fontSize: "16px",
          fontWeight: "600",
          textDecoration: "none",
          textAlign: "center",
          padding: "12px 24px",
          ...style,
        }}
      >
        {children}
      </Button>
      {urlGuide !== null ? (
        <MailNote theme={theme} align="center" style={{ margin: "16px 0 0" }}>
          {urlGuide}
          <br />
          <MailUrl theme={theme} href={href} />
        </MailNote>
      ) : null}
    </Section>
  );
}

/** URL をそのまま出すリンク(ボタンが押せないときの控え)。children を省くと URL を出す */
export function MailUrl({ theme, href, children, style }: BaseProps & { href: string }) {
  return (
    <Link
      href={href}
      style={{
        color: theme.secondary,
        fontSize: "14px",
        wordBreak: "break-all",
        ...style,
      }}
    >
      {children ?? href}
    </Link>
  );
}

/** 注記(本文より小さく薄い補足) */
export function MailNote({ theme, children, style, align = "left" }: BaseProps & { align?: MailAlign }) {
  return (
    <Text
      style={{
        color: theme.mutedForeground,
        fontSize: "14px",
        lineHeight: "22px",
        margin: "16px 0",
        ...(align === "center" ? { textAlign: "center" } : {}),
        ...style,
      }}
    >
      {children}
    </Text>
  );
}

/** フッター(メールの最後の注意書き) */
export function MailFooter({ theme, children, style }: BaseProps) {
  return (
    <Text
      style={{
        color: theme.mutedForeground,
        fontSize: "14px",
        marginTop: "32px",
        textAlign: "center",
        ...style,
      }}
    >
      {children}
    </Text>
  );
}

/** 画像(本文の幅いっぱい。src は表示できる URL = storage の参照は呼び手が解決する) */
export function MailImage({ src, alt = "", style }: { src: string; alt?: string; style?: CSSProperties }) {
  return (
    <Section style={{ margin: "16px 0" }}>
      <Img src={src} alt={alt} width="100%" style={{ display: "block", maxWidth: "100%", height: "auto", borderRadius: "6px", ...style }} />
    </Section>
  );
}

/** 箇条書き(メールの表示の差が出にくい「・」の段落の並び) */
export function MailList({ theme, items, style }: Pick<BaseProps, "theme" | "style"> & { items: ReactNode[] }) {
  return (
    <Section style={{ margin: "8px 0 16px" }}>
      {items.map((item, index) => (
        <Text key={index} style={{ color: theme.foreground, fontSize: "16px", lineHeight: "24px", margin: "0 0 4px", paddingLeft: "1em", textIndent: "-1em", ...style }}>
          ・{item}
        </Text>
      ))}
    </Section>
  );
}

/** 区切り線 */
export function MailDivider({ theme, style }: Pick<BaseProps, "theme" | "style">) {
  return (
    <Hr
      style={{
        borderColor: theme.border,
        borderWidth: "1px",
        margin: "24px 0",
        ...style,
      }}
    />
  );
}

/** 頭(ロゴ + 文、中央寄せ) */
export function MailHeader({
  theme,
  logoSrc,
  logoAlt = "",
  logoWidth = 120,
  children,
  style,
  textStyle,
}: BaseProps & {
  /** ロゴの絶対 URL(メールは相対の URL を読めない) */
  logoSrc?: string;
  logoAlt?: string;
  logoWidth?: number;
  /** 文の style の上書き */
  textStyle?: CSSProperties;
}) {
  return (
    <Section style={{ textAlign: "center", marginBottom: "24px", ...style }}>
      {logoSrc ? (
        <Img src={logoSrc} alt={logoAlt} width={logoWidth} style={{ margin: "0 auto" }} />
      ) : null}
      {children ? (
        <Text
          style={{
            color: theme.foreground,
            fontSize: "20px",
            fontWeight: "600",
            margin: "8px 0 0",
            textAlign: "center",
            ...textStyle,
          }}
        >
          {children}
        </Text>
      ) : null}
    </Section>
  );
}

export type MailInfoRow = {
  label: ReactNode;
  value: ReactNode;
};

/** 情報の箱(ラベルと値の並び。発生時刻・IP など) */
export function MailInfoBox({ theme, rows, style }: Pick<BaseProps, "theme" | "style"> & { rows: MailInfoRow[] }) {
  return (
    <Section
      style={{
        backgroundColor: theme.muted,
        borderRadius: "6px",
        padding: "16px 20px",
        margin: "20px 0",
        ...style,
      }}
    >
      {rows.map((row, index) => (
        <Section key={index}>
          <Text style={{ color: theme.mutedForeground, fontSize: "12px", margin: "0 0 4px" }}>
            {row.label}
          </Text>
          <Text
            style={{
              color: theme.foreground,
              fontSize: "14px",
              margin: "0 0 12px",
              fontWeight: "500",
            }}
          >
            {row.value}
          </Text>
        </Section>
      ))}
    </Section>
  );
}
