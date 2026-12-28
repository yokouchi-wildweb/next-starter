// src/featureGate/rules/messagingPromotionEmail.ts
// 宣伝のメール(種別 promotion の連絡のメールの経路、D229・D233): 特定電子メール法の事前の同意に合わせ、宣伝のメールだけをこの門と同意で絞る。
// 閉 = 宣伝のメールを 1 通も送らない(required の連絡でも越えない)・送る画面で宣伝にメールを選べない・登録の同意の欄を出さない。
// 開 = 登録の同意の欄が出て、同意した人(message_promotion_consents の granted)にだけ宣伝のメールを送る。
// 宣伝そのもの(お知らせなどメール以外の経路)はこの門の外で開いたまま。オンオフは同意の行に触れない(閉じても同意は残り、開け直しても同意は戻さない)。
// 閉の間に時刻を迎えた予約の宣伝はその回のメールの経路を取り消し、開け直しても勝手に送らない。
// 住所・ドメインを持たない(送る側・画面・登録の欄の項目が gate.enabled / useGate で読む)。入切の既定は閉。fork が開ける値は src/config/featureGate/switches.config.ts

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "プロモーションメール",
  pathPatterns: [],
  domains: [],
  defaultEnabled: false,
};
