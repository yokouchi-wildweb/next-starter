// src/config/domains/messaging.config.ts
// 連絡(messaging)の処理の値の上書き(持ち主 src/domains/core/messaging/config.ts だけが読む)。値はリテラルで書く。キーと既定: 持ち主の config.ts
// 例: 小さな送信の上限を上げる `export default { smallSendMaxRecipients: 300 } satisfies MessagingOverride;`
// 例: 送る画面・テンプレートの編集の最初のレイアウトを notice に `export default { initialLayout: "notice" } satisfies MessagingOverride;`(管理画面で選べる使えるレイアウトだけ)
// 例: 種別の表示名を変える(管理画面だけ別の名前なら adminLabel)`export default { kindLabels: { promotion: { label: "キャンペーン", adminLabel: "販促" } } } satisfies MessagingOverride;`
// 例: 配達の行を 1 年・重い中身(body・vars)を 30 日で消す `export default { retention: { deliveriesDays: 365, deliveryContentDays: 30 } } satisfies MessagingOverride;`
// 例: 登録し直されない端末の登録を 1 年で消し、配達の遅れを 10 分で知らせる `export default { retention: { endpointDays: 365 }, sweep: { thresholds: { oldestDelaySeconds: 600 } } } satisfies MessagingOverride;`
// 例: 宣伝のメールの同意の欄の文言を変え、退会の後に履歴を残す日数を 1 年に縮める `export default { promotionConsent: { label: "お得な情報をメールで受け取る", retainDaysAfterClose: 365 } } satisfies MessagingOverride;`
// 例: 通知設定の画面の文言を変える `export default { preferences: { texts: { connectLabel: "{channel}で受け取る" } } } satisfies MessagingOverride;`
// 例: 大事なお知らせの SMS を開ける(業者の env・機能 phoneVerification・カテゴリーの channels も要る)`export default { channels: { sms: { enabled: true } } } satisfies MessagingOverride;`
// 例: SMS の全体の 1 日の上限を 2,000 通分にする `export default { channels: { sms: { enabled: true, limits: { totalPartsPerDay: 2000 } } } } satisfies MessagingOverride;`
import type { MessagingOverride } from "@/domains/messaging/config";

export default {} satisfies MessagingOverride;
