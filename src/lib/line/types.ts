// src/lib/line/types.ts

// ────────────────────────────────────────
// Messaging API
// ────────────────────────────────────────

/** テキストメッセージ */
export type LineTextMessage = {
  type: "text";
  text: string;
};

/** 画像メッセージ */
export type LineImageMessage = {
  type: "image";
  originalContentUrl: string;
  previewImageUrl: string;
};

/** 動画メッセージ */
export type LineVideoMessage = {
  type: "video";
  originalContentUrl: string;
  previewImageUrl: string;
};

/** 音声メッセージ */
export type LineAudioMessage = {
  type: "audio";
  originalContentUrl: string;
  duration: number;
};

/** スタンプメッセージ */
export type LineStickerMessage = {
  type: "sticker";
  packageId: string;
  stickerId: string;
};

/** Flex メッセージ */
export type LineFlexMessage = {
  type: "flex";
  altText: string;
  contents: Record<string, unknown>;
};

/** テンプレートメッセージ */
export type LineTemplateMessage = {
  type: "template";
  altText: string;
  template: Record<string, unknown>;
};

/** Push/Reply で送信可能なメッセージ */
export type LineMessage =
  | LineTextMessage
  | LineImageMessage
  | LineVideoMessage
  | LineAudioMessage
  | LineStickerMessage
  | LineFlexMessage
  | LineTemplateMessage;

/** Push メッセージのリクエスト */
export type LinePushMessageRequest = {
  to: string;
  messages: LineMessage[];
};

/** Reply メッセージのリクエスト */
export type LineReplyMessageRequest = {
  replyToken: string;
  messages: LineMessage[];
};

/** Messaging API の送信レスポンス */
export type LineSendMessageResponse = {
  sentMessages?: { id: string; quoteToken?: string }[];
};

// ────────────────────────────────────────
// Webhook
// ────────────────────────────────────────

/** Webhook イベント共通 */
export type LineWebhookEventBase = {
  type: string;
  timestamp: number;
  source: {
    type: "user" | "group" | "room";
    userId?: string;
    groupId?: string;
    roomId?: string;
  };
  replyToken?: string;
  mode: "active" | "standby";
  /** イベントの一意の id(ULID)。再送でも同じ */
  webhookEventId: string;
  /** isRedelivery = 再送されたイベント(LINE の Webhook の再送が有効な時だけ true になりうる) */
  deliveryContext: { isRedelivery: boolean };
};

/** フォローイベント */
export type LineFollowEvent = LineWebhookEventBase & {
  type: "follow";
};

/** アンフォローイベント */
export type LineUnfollowEvent = LineWebhookEventBase & {
  type: "unfollow";
};

/** メッセージイベント */
export type LineMessageEvent = LineWebhookEventBase & {
  type: "message";
  message: {
    type: string;
    id: string;
    text?: string;
    [key: string]: unknown;
  };
};

/** Webhook イベント */
export type LineWebhookEvent = LineFollowEvent | LineUnfollowEvent | LineMessageEvent | LineWebhookEventBase;

/** Webhook リクエストボディ */
export type LineWebhookBody = {
  destination: string;
  events: LineWebhookEvent[];
};
