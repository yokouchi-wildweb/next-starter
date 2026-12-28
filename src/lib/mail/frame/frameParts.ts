// src/lib/mail/frame/frameParts.ts
// 枠(MailFrame)が受ける共通のヘッダー・フッターの値の型。1 行スイッチの export(MAIL_FONT_FAMILY・MailFrame・MailFrameProps)と別にし、
// fork の MailFrame.replace.tsx が足す export を増やさない(差し替えた枠も同じ props の header・footer を受けて描く)

/** 共通のヘッダー(ロゴの絶対 URL があればロゴ、無ければ名前の文) */
export type MailFrameHeader = {
  /** ロゴの絶対 URL(メールは相対の URL を読めない) */
  logoSrc?: string;
  /** サービス名(ロゴの alt、ロゴが無い時は文で出す) */
  name?: string;
};

/** 共通のフッター(共通の文 → 配信停止のリンク。どちらも無ければ描かない) */
export type MailFrameFooter = {
  /** 全メールの末尾の文(改行はそのまま。空なら出さない) */
  text?: string;
  /** 配信停止のリンク(好みに従う連絡だけ) */
  unsubscribeUrl?: string;
};
