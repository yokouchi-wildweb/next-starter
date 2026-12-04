// src/domains/core/auth/services/server/connectionReads.ts
// つながりの公開の読み口(ほかのドメインが読む入口、D55 D60): listNotifyRecipients・readInfos・readKey(中身は ./connections/reads.ts)。
// 読み口だけの軽い入口: 流れ(flow)・用途を足す(addUse → user → messaging)へ届かない。messaging の送信チャンネルが
// messaging の一覧の初期化の中で読むため、ここから messaging へ戻る import の輪を作らない(02-9 の予行で受信箱の API が 500 になった)
export {
  KEY_EXPIRY_MARGIN_SECONDS,
  listNotifyRecipients,
  NOTIFY_USE,
  readInfos,
  readKey,
  type NotifyRecipient,
  type UsableKey,
} from "./connections/reads";
