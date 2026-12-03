// src/lib/line/index.ts

// 設定
export { getLineLoginConfig, getLineMessagingConfig, getLineMessagingChannelSecret, getLiffId } from "./env";
export type { LineConfig, LineOverride } from "./config";

// LINE の提供元の項目(増設点 connectionProviders の作り手。差す物は plugs/connectionProviders/line.ts)
// 身元の発行元(提供者の範囲つき、D97 D106): LINE の項目と 02-4 の埋め戻しが読む
export { lineIssuer } from "./issuer";
export {
  createLineConnectionProvider,
  LINE_FRIEND_RECEIVED_KEY,
  LINE_LOGIN_DEFAULT_DISPLAY_NAME,
  LINE_LOGIN_ENDPOINTS,
  LINE_TOKEN_ISSUER,
  lineIssuerOf,
  type CreateLineConnectionProviderOptions,
  type LineBotPrompt,
  type LineLoginChannel,
  type LineLoginEndpoints,
  type LineMessagingChannel,
} from "./connectionProvider";
// 設定の値で作った LINE の提供元の項目(増設点に差す物そのもの)。ドメインは auth の読み口にこれを渡す(listNotifyRecipients など)
export { provider as lineConnectionProvider } from "./plugs/connectionProviders/line";

// OAuth（LINE Login）
export {
  buildAuthorizationUrl,
  exchangeCodeForToken,
  verifyIdToken,
  getFriendshipStatus,
  processCallback,
} from "./oauth";

// OAuth の state と nonce cookie（CSRF 対策。新しい LINE ログインの route も使う）
export {
  issueOAuthState,
  verifyOAuthState,
  LINE_OAUTH_STATE_MAX_AGE_SECONDS,
} from "./oauthState";
export type {
  IssueOAuthStateInput,
  IssueOAuthStateResult,
  LineOAuthNonceCookie,
  OAuthStateCookieReader,
  VerifyOAuthStateInput,
  VerifyOAuthStateResult,
} from "./oauthState";

// Messaging API
export {
  textMessage,
  pushMessage,
  replyMessage,
  multicast,
  broadcast,
  type PushMessageOptions,
} from "./messagingApi";

// Messaging API の失敗の型と再試行の鍵
export { LineApiError, isRetryableLineStatus, type LineApiErrorInit } from "./errors";
export { lineRetryKey } from "./retryKey";

// Webhook(受け口は汎用の /api/webhook/[provider]。LINE の項目の webhook が使う)
export { verifySignature, verifySignatureWith, decodeWebhookBody } from "./webhook";

// 定数
export { LINE_OAUTH_NONCE_COOKIE, LINE_MULTICAST_MAX_RECIPIENTS } from "./constants";

// 型
export type {
  LineTokenResponse,
  LineIdTokenPayload,
  LineFriendshipStatusResponse,
  LineMessage,
  LineTextMessage,
  LineImageMessage,
  LineVideoMessage,
  LineAudioMessage,
  LineStickerMessage,
  LineFlexMessage,
  LineTemplateMessage,
  LineSendMessageResponse,
  LinePushMessageRequest,
  LineReplyMessageRequest,
  LineWebhookEvent,
  LineWebhookEventBase,
  LineFollowEvent,
  LineUnfollowEvent,
  LineMessageEvent,
  LineWebhookBody,
  LineLinkResult,
} from "./types";
