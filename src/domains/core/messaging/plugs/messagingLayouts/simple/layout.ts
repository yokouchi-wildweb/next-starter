// src/domains/core/messaging/plugs/messagingLayouts/simple/layout.ts
// 上流のレイアウト「シンプル」(D119・D241): 件名・画像・見出し・本文・ボタン・項目と値の表。本文は必須、件名はメールを送る時だけ必須(D211)、
// ほかは任意(空 = 無い、D128)。管理者がテンプレートで選べ、上流の連絡もこの形を使う。欄名は汎用(D238: 連絡ごとの欄は作らず本文に書く)。
// 要約: 題 = 件名(無ければ見出し、無ければ本文の頭、summaryTitle)/ 本文 = 本文 / 画像 = 画像 / 行き先 = ボタン

import { defineMessageLayout, summaryTitle } from "@/lib/messaging";

export const layout = defineMessageLayout({
  key: "simple",
  label: "シンプル",
  description: "件名・画像・見出し・本文・ボタン・項目と値の表を使う、基本の形",
  adminSelectable: true,
  // 版 2(D241): ボタンの欄の鍵を link → button に変えた。版 1 で保存したテンプレート・送信・書き換え・受け取り箱の行は revisions で読み替える
  version: 2,
  revisions: { 1: { link: "button" } },
  fields: {
    subject: { type: "line", label: "件名", placeholder: "例: 新しい機能のお知らせ", requiredFor: ["email"] },
    image: { type: "image", label: "画像" },
    heading: { type: "line", label: "見出し", placeholder: "空欄のときは件名を見出しにします" },
    body: { type: "paragraph", label: "本文", placeholder: "例: いつもご利用ありがとうございます。…", required: true },
    details: { type: "keyValue", label: "項目と値の表(値が空の行は表示しません)" },
    button: { type: "button", label: "ボタン", placeholder: "例: 詳しく見る" },
  },
  summary: (values) => ({
    title: summaryTitle(values.subject?.trim() ? values.subject : values.heading, values.body),
    body: values.body ?? "",
    ...(values.image ? { image: values.image } : {}),
    ...(values.button ? { link: { label: values.button.label, url: values.button.url } } : {}),
  }),
});

export type SimpleValues = Parameters<typeof layout.summary>[0];

/** 表の行のうち値が空でない行(埋め込みが空の行は出さない) */
export function visibleDetails(values: Pick<SimpleValues, "details">): { key: string; value: string }[] {
  return (values.details ?? []).filter((row) => row.value.trim() !== "");
}
