// src/lib/messaging/definition/kinds.ts
//
// 種別(kind)の 7 つと性質の表(D80)。種別はカテゴリー(category)が持ち、連絡定義は種別を書かない(D81)。
// 種別の値で分ける読み手(配信停止の判定・お知らせの見え方・検査・管理の送信の宛先・本文の残し方の既定)は、
// 種別の文字列を比べずにこの表を引く(fork は種別を増やせない)。

/** 種別(lib の型。fork は増やせない) */
export const MESSAGE_KINDS = [
  "functional",
  "transactional",
  "security",
  "announcement",
  "direct",
  "activity",
  "promotion",
] as const;

/**
 * 種別
 * - functional: 機能に組み込まれた連絡(メールアドレスの確認・パスワードの再設定など)
 * - transactional: 本人の手続きの知らせ(会員登録の完了・失効した等)
 * - security: セキュリティの警告(アカウントのロックなど)
 * - announcement: 運営の告知
 * - direct: 運営から特定の利用者への直接の連絡
 * - activity: 利用者が止められる、サービスの利用に伴う知らせ(いいね・リマインダーなど。残高の失効の予告は送るかを wallet の config が決めるので transactional、D207)
 * - promotion: 宣伝
 */
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/** 自由連絡の宛先(管理の送る画面と一覧の一括)。group = ユーザーグループ(全員・ロールと同じ種別だけ) */
export type MessageAdminTarget = "all" | "role" | "group" | "users" | "bulk";

/** 本文の残し方(types.ts の MessageRecord と同じ語彙) */
type RecordDefault = "meta" | "vars" | "full";

/** 種別の性質(D80) */
export type MessageKindTraits = {
  /** fork が上流のこの種別の連絡を override で止め(enabled:false)・送信チャンネルを外せるか(functional の上流の物だけ不可、D68) */
  upstreamDisable: boolean;
  /** 利用者の停止・好み・停止のヘッダと本文の停止リンクに従うか(activity・promotion) */
  userStoppable: boolean;
  /** 住所の停止のどれに従うか: hardBounce = hard bounce だけ(苦情の停止を越えて届ける)/ all = 苦情・ワンクリック・手作業も */
  addressStop: "hardBounce" | "all";
  /** 自由連絡で送れる宛先(空 = 定義連絡だけ) */
  adminFreeText: readonly MessageAdminTarget[];
  /** 本文の残し方の既定(定義の record が無い時) */
  recordDefault: RecordDefault;
  /** 管理画面でテキストの編集ができるか(false = 直せる欄が無い。adminEditableFields が読む) */
  adminTextOverride: boolean;
  /** 会話の間引き(throttle)を付けられるか */
  throttle: boolean;
  /** カテゴリーの送信チャンネルの上書きで email を外せないか(functional・security のメール、D86) */
  emailFixed: boolean;
  /**
   * 送る口の中ですぐ送るか(security、D72・D80): 予約と全員・ロール・グループ宛ては 400(選んだ宛先だけ)、宛先が多くても後回しの列に入れず
   * 展開して最初の 1 束を口の中で送る
   */
  sendInEntry: boolean;
  /**
   * 送信チャンネルの性質 promotionConsent が true の経路(上流は email)を、宣伝のメールの門(messagingPromotionEmail)と
   * 利用者の同意(message_promotion_consents の granted)で絞るか(promotion だけ、D229)。required でも越えない
   */
  consentRequired: boolean;
  /** 宣伝か(promotion だけ)。送信チャンネルの性質 refusesPromotion が true の経路(上流は sms)では、同意が在っても送らない */
  promotional: boolean;
};

const BASE: MessageKindTraits = {
  upstreamDisable: true,
  userStoppable: false,
  addressStop: "all",
  adminFreeText: [],
  recordDefault: "vars",
  adminTextOverride: true,
  throttle: true,
  emailFixed: false,
  sendInEntry: false,
  consentRequired: false,
  promotional: false,
};

/** 種別ごとの性質の表(D80。細部は計画書 04) */
export const MESSAGE_KIND_TRAITS: Readonly<Record<MessageKind, MessageKindTraits>> = {
  functional: {
    ...BASE,
    upstreamDisable: false,
    addressStop: "hardBounce",
    recordDefault: "meta",
    adminTextOverride: false,
    throttle: false,
    emailFixed: true,
  },
  transactional: { ...BASE },
  security: { ...BASE, addressStop: "hardBounce", recordDefault: "meta", throttle: false, emailFixed: true, sendInEntry: true },
  announcement: { ...BASE, adminFreeText: ["all", "role", "group", "users"], recordDefault: "full" },
  direct: { ...BASE, adminFreeText: ["users", "bulk", "group"], recordDefault: "full" },
  activity: { ...BASE, userStoppable: true },
  promotion: { ...BASE, userStoppable: true, consentRequired: true, promotional: true, adminFreeText: ["all", "role", "group", "users", "bulk"] },
};

export function isMessageKind(value: unknown): value is MessageKind {
  return typeof value === "string" && (MESSAGE_KINDS as readonly string[]).includes(value);
}

/** 種別の性質(知らない値は null) */
export function kindTraits(kind: string | null | undefined): MessageKindTraits | null {
  return isMessageKind(kind) ? MESSAGE_KIND_TRAITS[kind] : null;
}

/** 性質を満たす種別の一覧(SQL の IN や画面の選択肢に使う) */
export function kindsWhere(predicate: (traits: MessageKindTraits) => boolean): MessageKind[] {
  return MESSAGE_KINDS.filter((kind) => predicate(MESSAGE_KIND_TRAITS[kind]));
}
