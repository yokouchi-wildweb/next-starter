// src/lib/x/types.ts

// ────────────────────────────────────────
// クライアント設定
// ────────────────────────────────────────

/** OAuth 1.0a のアプリ認証情報 */
export type XAppCredentials = {
  appKey: string;
  appSecret: string;
};

/** OAuth 1.0a のユーザー認証情報 */
export type XUserCredentials = {
  accessToken: string;
  accessSecret: string;
};

/** OAuth 1.0a のフル認証情報（アプリ + ユーザー） */
export type XFullCredentials = XAppCredentials & XUserCredentials;

/** OAuth 2.0 の認証情報 */
export type XOAuth2Credentials = {
  clientId: string;
  clientSecret: string;
};

/** クライアント生成オプション */
export type XClientConfig =
  | { type: "oauth1"; credentials: XFullCredentials }
  | { type: "oauth2-bearer"; bearerToken: string }
  | { type: "oauth2-user"; credentials: XOAuth2Credentials; accessToken: string };

// ────────────────────────────────────────
// ツイート操作
// ────────────────────────────────────────

/** ツイート投稿オプション */
export type XPostOptions = {
  /** リプライ先のツイートID */
  replyToTweetId?: string;
  /** 引用ツイートのID */
  quoteTweetId?: string;
  /** メディアID（事前アップロード済み） */
  mediaIds?: string[];
  /** 投票 */
  poll?: {
    options: string[];
    durationMinutes: number;
  };
};

/** ツイート投稿結果 */
export type XPostResult = {
  id: string;
  text: string;
};

// ────────────────────────────────────────
// メディア
// ────────────────────────────────────────

/** メディアアップロードオプション */
export type XMediaUploadOptions = {
  /** メディアのMIMEタイプ */
  mimeType?: string;
  /** メディアカテゴリ（tweet_image, tweet_video, tweet_gif） */
  mediaCategory?: "tweet_image" | "tweet_video" | "tweet_gif";
  /** 代替テキスト（アクセシビリティ） */
  altText?: string;
};

// ────────────────────────────────────────
// Webhook (Account Activity API)
// ────────────────────────────────────────

/** Webhook イベントの共通フィールド */
export type XWebhookEventBase = {
  for_user_id: string;
};

/** ツイート作成イベント */
export type XTweetCreateEvent = XWebhookEventBase & {
  tweet_create_events: {
    id_str: string;
    text: string;
    user: { id_str: string; screen_name: string };
    created_at: string;
    in_reply_to_status_id_str?: string;
    [key: string]: unknown;
  }[];
};

/** フォローイベント */
export type XFollowEvent = XWebhookEventBase & {
  follow_events: {
    type: "follow" | "unfollow";
    target: { id: string; screen_name: string };
    source: { id: string; screen_name: string };
    created_timestamp: string;
  }[];
};

/** ダイレクトメッセージイベント */
export type XDirectMessageEvent = XWebhookEventBase & {
  direct_message_events: {
    type: "message_create";
    id: string;
    created_timestamp: string;
    message_create: {
      target: { recipient_id: string };
      sender_id: string;
      message_data: { text: string; [key: string]: unknown };
    };
  }[];
};

/** Webhook イベント（union） */
export type XWebhookEvent =
  | XTweetCreateEvent
  | XFollowEvent
  | XDirectMessageEvent;

/** CRC チャレンジレスポンス */
export type XCrcChallengeResponse = {
  response_token: string;
};
