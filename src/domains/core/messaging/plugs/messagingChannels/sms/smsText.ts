// src/domains/core/messaging/plugs/messagingChannels/sms/smsText.ts
// お知らせの SMS の文: 【サービス名】短い本文(無ければ本文)+ 改行 + 行き先の URL。長さは UTF-16 の単位(日本語の SMS の数え方)。
// 縮めるのはサービス名と本文だけで、URL は切らない。本文がほとんど入らない時は縮めず上限を超えた文を返す(送る側が長さで断る)

import type { MessageLayoutSummary } from "@/lib/messaging";

const ELLIPSIS = "…";
/** 【】の中のサービス名の上限。長い名前で本文の場所をなくさない */
const MAX_NAME = 20;
/** 縮めた本文に残す最低の長さ。これより短いと何の知らせか分からない */
const MIN_BODY = 10;

/** 何通分の費用になるか。日本語の SMS は 70 字まで 1 通、超えると 67 字ごとに 1 通(英数字だけの文も同じに数える = 多めの側) */
export function smsPartsOf(text: string): number {
  return text.length <= 70 ? 1 : Math.ceil(text.length / 67);
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** 絵文字や結合文字の途中で切らずに縮める */
function shorten(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let kept = "";
  for (const { segment } of new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(text)) {
    if (kept.length + segment.length + ELLIPSIS.length > limit) break;
    kept += segment;
  }
  return kept.trimEnd() + ELLIPSIS;
}

export function composeSmsText(
  summary: Pick<MessageLayoutSummary, "body" | "shortBody" | "link">,
  { serviceName, maxLength }: { serviceName: string; maxLength: number },
): string {
  const name = oneLine(serviceName);
  const head = name === "" ? "" : `【${shorten(name, MAX_NAME)}】`;
  const body = oneLine(summary.shortBody ?? summary.body);
  const tail = summary.link?.url ? `\n${summary.link.url}` : "";
  const room = maxLength - head.length - tail.length;
  return `${head}${room >= Math.min(MIN_BODY, body.length) ? shorten(body, room) : body}${tail}`;
}
