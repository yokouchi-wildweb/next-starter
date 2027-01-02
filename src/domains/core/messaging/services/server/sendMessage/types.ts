// src/domains/core/messaging/services/server/sendMessage/types.ts
//
// 新しい送る口(sendMessage / sendMessageToMany)の入出力と、送る口が使う部品(deps)の型。

import type {
  MessageCategory,
  MessageChannel,
  MessageVarDeclaration,
  MessageEnricher,
  MessageLayout,
  MessageRegistry,
} from "@/lib/messaging";

import type { SQL } from "drizzle-orm";

import type { TransactionClient } from "@/lib/drizzle";

import type { MessagingConfig } from "../../../config";
import type {
  MessageDelivery,
  MessageDeliveryInsert,
  MessageDeliveryReason,
  MessageDeliveryStatus,
  MessageDispatchInsert,
  MessageDispatchStatus,
  MessageEventRowInsert,
  MessageInboxItemInsert,
} from "../../../entities/model";
import type { MessageChannelCounts } from "../../../entities/schema";
import type { MessageAdminOverrideSource } from "./definition";

/** 宛先 1 つ: 利用者(送信チャンネルごとに宛先を引く)か、送信チャンネルの宛先を直に渡す */
export type MessageRecipient =
  | { userId: string }
  | { channel: string; address: string };

/**
 * 全員・ロール・ユーザーグループ(展開は cron が束ごとに行う)。
 * 全員・ロールは送り始めの時刻の線より後に登録した利用者を入れない。グループは送り始めの後に 1 文で一員を送信の受信者の一覧へ書き、
 * その一覧だけから送る(D58)
 */
export type MessageTargetSpec =
  | { type: "all" }
  | { type: "role"; roles: readonly string[] }
  | { type: "group"; groupId: string };

/** ユーザーグループの読み口(userGroup の評価の口を門 userGroups の後ろで結ぶ。無い = グループ宛てを拒む) */
export type MessageGroupSource = {
  /** 門 userGroups が開か */
  enabled: () => boolean;
  /** 送り始めの確かめ(人数・上限、定期計算は固定する版)。404 / 409 / 503 は DomainError */
  sendTarget: (groupId: string) => Promise<{ count: number; memberLimit: number; overLimit: boolean; version: number | null }>;
  /** 固定の時の一員の述語(users に付ける)。上限・版・門も確かめる(DomainError) */
  memberWhere: (groupId: string, options: { version: number | null }) => Promise<{ where: SQL; count: number; timeoutMs: number }>;
};

type CommonSendInput = {
  /** 定義の vars に渡す値(定義の zod で検査する) */
  vars: Record<string, unknown>;
  /**
   * その送信だけ送信チャンネルを絞る(カテゴリーの送信チャンネルの中から。足せない、空とカテゴリーの外は 400、D86)。省略 = カテゴリーの送信チャンネルの全部。
   * 管理者が手で送る時(管理の送信・一覧の一括・テンプレート)だけが渡す。コードから自動で送る連絡は渡さない
   */
  channels?: readonly string[];
  /** 二重送信を防ぐ鍵(message_dispatches と message_idempotency_keys の両方で確かめる) */
  idempotencyKey?: string;
  /** 送り元(省略 = 定義の鍵) */
  source?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
  tags?: readonly string[];
  isTest?: boolean;
  /**
   * 予約の時刻(省略 = 今送る)。送信を status scheduled で作り、展開も送信もしない(cron が時刻に拾う)。
   * 過ぎた時刻と config.schedule.maxDaysAhead より先は 400。required・秘密の連絡は予約できない
   */
  scheduledAt?: Date;
};

/**
 * 呼び手の取引(tx の道、D250): 渡すと送信・配達・内部の事件の行をこの取引に書き、口の中では送らない
 * (配達は queued のまま、確定の後に掃き出しの cron が届ける。取引が戻れば行も残らない)。
 * 口の中ですぐ送る種別(性質 sendInEntry)と required・秘密の鍵の連絡は渡すと 400(tx なしの道で送る)
 */
type TxSendInput = {
  tx?: TransactionClient;
};

/** 1 通(1 人)の送信 */
export type SendMessageInput = CommonSendInput & TxSendInput & {
  recipient: MessageRecipient;
  /** その受信者だけの値(定義の vars の鍵・共通の文脈の鍵は上書きできない) */
  recipientVars?: Record<string, unknown>;
};

/** 一括の送信(選んだ宛先の一覧か、宛先の指定 target のどちらか 1 つ) */
export type SendMessageToManyInput = CommonSendInput &
  TxSendInput &
  (
    | { recipients: readonly MessageRecipient[]; target?: never }
    | { target: MessageTargetSpec; recipients?: never }
  ) & {
    /** 受信者ごとの値(鍵 = recipient_key: user:<id> | addr:<hash>) */
    recipientVars?: Readonly<Record<string, Record<string, unknown>>>;
    /**
     * 定義の vars の鍵のうち受信者ごとに違う値を渡す鍵(例 付けた額)。送信の vars はこの鍵を除いて検査し、
     * recipientVars のこの鍵は受信者ごとに定義の zod で検査する(欠けた受信者は 400)
     */
    recipientVarKeys?: readonly string[];
    /** 後から登録した利用者にもお知らせを見せるか(既定 false) */
    showToLaterSignups?: boolean;
  };

/** 自由連絡の出どころ: レイアウトを直に(管理画面で選べるレイアウト = adminSelectable だけ)か、DB のテンプレートの今の公開版(読み込んだ版。今の公開版でなければ 409) */
export type MessageFreeOrigin = { layout: string } | { id: string; version: number };

/**
 * 自由連絡を送る(sendFreeMessage、D117・D125・D171): カテゴリー + レイアウト + 欄の中身か、DB のテンプレート + 欄の中身。
 * 管理の送る画面・一括送信も fork のコードからの管理の送信も同じ口。
 * テンプレートは送る時の公開版を送信に固定する(予約なら予約の時の版)。テンプレートの埋め込み情報の値は送信に 1 組(受信者ごとの値は無い)
 */
export type SendFreeMessageInput = Omit<SendMessageToManyInput, "recipientVars" | "recipientVarKeys" | "vars" | "tx"> & {
  /** 出どころ(レイアウトか DB のテンプレート) */
  origin: MessageFreeOrigin;
  /** レイアウトの欄の中身(選んだレイアウト・DB のテンプレートの版のレイアウト。{{鍵}} / {{別名}} のまま) */
  values: Record<string, unknown>;
  /** 版の中身から直したか(DB のテンプレートだけ。送る口は中身の違いでも直した印を付ける。false は信じない) */
  edited?: boolean;
  /** 送るカテゴリー(種別は自由連絡で送れる物)。種別と送信チャンネルはこのカテゴリーから */
  category: string;
  /** テンプレートの埋め込み情報の値 { 鍵: 値 }(DB のテンプレートの宣言の型で検査、必須。送信に残る) */
  vars?: Record<string, unknown>;
};

/** 送信に残す自由連絡の出どころ(レイアウトだけか、DB のテンプレートの固定した版と直した印) */
export type MessageDispatchTemplateSource =
  | { layout: string }
  | { template: { id: string; version: number; edited: boolean } }
  /** 消したテンプレートの送信の送り直し(D137): template_id は null、版の番号と直した印は送信のまま */
  | { deletedTemplate: { version: number; edited: boolean } };

/** テンプレートの公開した版(送る口が読む形) */
export type MessageTemplateVersionSource = {
  templateId: string;
  templateKey: string;
  version: number;
  category: string;
  /** レイアウトの鍵・保存した時のレイアウトの版・欄の中身({{鍵}} / {{別名}} のまま) */
  layout: string;
  layoutVersion: number;
  values: Record<string, unknown>;
  /** 専用の埋め込み情報の宣言(送る人が値を入れる) */
  vars: MessageVarDeclaration[];
};

/** テンプレートの読み口(送る口と cron) */
export type MessageTemplateSource = {
  /** 今の版(テンプレートが無い = null。版が無ければ version null) */
  loadCurrent: (templateId: string) => Promise<{ version: MessageTemplateVersionSource | null } | null>;
  /** 固定した版(cron が送信から引き直す) */
  loadVersion: (templateId: string, version: number) => Promise<MessageTemplateVersionSource | null>;
};

/** 配達の行 1 つの結果(呼び手に返す) */
export type MessageDeliveryOutcome = {
  deliveryId: string;
  recipientKey: string;
  userId: string | null;
  channel: string;
  status: MessageDeliveryStatus;
  reason: MessageDeliveryReason | null;
};

/** 送る口の戻り値 */
export type SendMessageResult = {
  /** 送信の id(連絡が止められている時は null) */
  dispatchId: string | null;
  /** disabled = 上書きで enabled:false の連絡(送信を作らない) */
  status: MessageDispatchStatus | "disabled";
  /** 要求の中で作った配達の行(大きな送信・全員・ロール・グループ宛てでは空。cron が展開する) */
  deliveries: MessageDeliveryOutcome[];
  /** queued のまま cron に任せた配達の行の数 */
  queuedCount: number;
  channelCounts: MessageChannelCounts;
  /** DB のテンプレートで送った時の出どころ(sendFreeMessage だけ。edited = 版の中身から直したか) */
  template?: { id: string; version: number; edited: boolean };
};

/** 送る口が読む利用者 */
export type MessageUserRow = { id: string; name: string | null; email: string | null };

/** 送る口の DB の読み書き(テストは偽物を渡す) */
export type MessageSendStore = {
  /** 鍵が message_dispatches か message_idempotency_keys に既にあるか */
  idempotencyKeyExists: (key: string) => Promise<boolean>;
  /** 送信を 1 行入れる。鍵の UNIQUE 違反は MessageIdempotencyConflict を投げる */
  insertDispatch: (values: MessageDispatchInsert) => Promise<{ id: string }>;
  /** 送信を更新する。events = 同じ取引で書く内部の事件(D47) */
  updateDispatch: (id: string, patch: Partial<MessageDispatchInsert>, events?: readonly MessageEventRowInsert[]) => Promise<void>;
  /**
   * 配達の行を入れる(UNIQUE(dispatch_id, channel, recipient_key) の重複は飛ばす)。
   * eventsFor = 入った行から同じ取引で書く内部の事件を作る
   */
  insertDeliveries: (
    rows: readonly MessageDeliveryInsert[],
    eventsFor?: (created: readonly MessageDelivery[]) => MessageEventRowInsert[],
  ) => Promise<MessageDelivery[]>;
  /** 配達の行を更新する。events = 同じ取引で書く内部の事件 */
  updateDelivery: (id: string, patch: Partial<MessageDeliveryInsert>, events?: readonly MessageEventRowInsert[]) => Promise<void>;
  findUsers: (ids: readonly string[]) => Promise<MessageUserRow[]>;
  /** 全員・ロールの利用者 id を keyset で引く(id の昇順、利用できる利用者だけ。createdBefore = 送り始めの線、その時刻以前の登録だけ) */
  listUserIds: (
    filter: { roles?: readonly string[]; createdBefore?: Date },
    cursor: string | null,
    limit: number,
  ) => Promise<{ userIds: string[]; nextCursor: string | null }>;
  /** 全員・ロールの利用者の数(listUserIds と同じ条件。管理の送信の見込み) */
  countUserIds: (filter: { roles?: readonly string[] }) => Promise<number>;
  /**
   * 宣伝のメールの見込み(D229): 利用できる利用者のうち同意(message_promotion_consents の granted)の人の数。
   * roles = ロール宛て、memberWhere = グループの一員の述語(users に付ける)。どちらも無い = 全員
   */
  countPromotionConsented: (filter: { roles?: readonly string[]; memberWhere?: SQL }) => Promise<number>;
  /** 送信の受信者の一覧(グループ宛て)の利用者 id を keyset で引く(id の昇順、削除した利用者は外す) */
  listRecipientIds: (
    dispatchId: string,
    cursor: string | null,
    limit: number,
  ) => Promise<{ userIds: string[]; nextCursor: string | null }>;
  /**
   * 配信停止の好みの行(利用者 × (カテゴリー か '*') × (送信チャンネル か '*')、kind は null か連絡の種別)。channel が '*' の行はそのまま '*' で返す
   * (種別まるごとの行 = kind X・'*'・'*' は種別 X の連絡の全送信チャンネルに当たる)。
   * groupRow = カテゴリーが入っているグループの行の category('group:<鍵>'、D123。無ければ省略か null)。その行もカテゴリーの行と同じに当たる
   */
  findOptOuts: (
    userIds: readonly string[],
    category: string,
    kind: string | null,
    channels: readonly string[],
    groupRow?: string | null,
  ) => Promise<{ userId: string; channel: string }[]>;
  /** 宛先の停止の行(送信チャンネル × address_hash) */
  findSuppressions: (
    channel: string,
    addressHashes: readonly string[],
  ) => Promise<{ addressHash: string; reason: string; scope: string }[]>;
  /** 端末の帳簿の送れる宛先(送信チャンネルが resolveAddresses を持たない時)。条件は findLiveEndpoints と同じ */
  findActiveEndpoints: (
    channel: string,
    userIds: readonly string[],
  ) => Promise<{ userId: string; address: string }[]>;
  /**
   * 送る直前の確かめ: 渡した(利用者・宛先)のうち、今もその人の物・有効・最後の登録がその人のセッションの失効の境目
   * (users.sessions_invalidated_at)以後、の行だけを返す。keys は秘密(送信チャンネルへ渡す以外に使わない)
   */
  findLiveEndpoints: (
    channel: string,
    entries: readonly { userId: string; address: string }[],
  ) => Promise<{ userId: string; address: string; kind: string | null; keys: Record<string, string> | null }[]>;
  /** 失効した宛先の行を消す。checkedAt(送る直前の確かめの時刻)より後に登録し直された行・持ち主の替わった行は残す */
  removeInvalidEndpoints: (
    channel: string,
    entries: readonly { userId: string; address: string }[],
    checkedAt: Date,
  ) => Promise<void>;
  /**
   * 送れた宛先の端末の帳簿の last_used_at を at にする(送信チャンネルごとに 1 回。帳簿に無い宛先は何もしない)。
   * 送る口は失敗しても送信の結果を変えない
   */
  touchEndpoints: (channel: string, entries: readonly { userId: string; address: string }[], at: Date) => Promise<void>;
};

/** 間引きの判定が読む受信者の配達の行(鍵の lock の中で読み直す) */
export type ThrottleDeliveryRow = {
  id: string;
  dispatch_id: string;
  channel: string;
  status: MessageDeliveryStatus;
  reason: MessageDeliveryReason | null;
  throttle_key: string | null;
  attempts: number;
};

/** 置き換えられる未読の受信者ごとのお知らせ */
export type ThrottleInboxItem = {
  id: string;
  dispatch_id: string;
  collapsed_count: number;
  collapsed_dispatch_ids: string[] | null;
};

/** 鍵の lock を持った取引の中の読み書き */
export type MessageThrottleTx = {
  /** 送信 × 受信者の配達の行(全部の送信チャンネル) */
  recipientRows: (dispatchId: string, recipientKey: string) => Promise<ThrottleDeliveryRow[]>;
  /** 利用者の同じ鍵の未読の行(新しい順の最初) */
  findUnreadItem: (userId: string, throttleKey: string) => Promise<ThrottleInboxItem | null>;
  /** window の起点があるか: 同じ鍵・他の送信・reason なしの行で、since より後に sent / delivered か、送り方を決めて送る途中(queued / sending) */
  hasWindowAnchor: (throttleKey: string, excludeDispatchId: string, since: Date) => Promise<boolean>;
  /** お知らせの行を書く(画像は送信に結んでから) */
  insertItem: (row: MessageInboxItemInsert) => Promise<void>;
  /** 未読の行を最新の中身に置き換える(画像は送信に結んでから) */
  replaceItem: (id: string, patch: Partial<MessageInboxItemInsert>) => Promise<void>;
  /** 配達の行を書く。events = 同じ取引で書く内部の事件 */
  updateDelivery: (id: string, patch: Partial<MessageDeliveryInsert>, events?: readonly MessageEventRowInsert[]) => Promise<void>;
};

/** 会話の間引きの DB(鍵ごとの排他。本物は pg_advisory_xact_lock、テストはメモリの mutex) */
export type MessageThrottleStore = {
  withKey: <T>(throttleKey: string, fn: (tx: MessageThrottleTx) => Promise<T>) => Promise<T>;
};

/** 送る口が使う部品 */
export type MessageSendDeps = {
  /**
   * 宣伝のメール(D229): 種別の性質 consentRequired の連絡を送信チャンネルの性質 promotionConsent の経路で送る時の門と同意。
   * open = 門 messagingPromotionEmail が開か / grantedUserIds = 渡した利用者のうち同意(granted)の人。停止の確かめ(stops.ts)が読む
   */
  promotionEmail: {
    open: () => boolean;
    grantedUserIds: (userIds: readonly string[]) => Promise<ReadonlySet<string>>;
  };
  /**
   * 連絡のドメインが門で開いているか(鍵 <ドメイン>.<名前>、D77)。閉なら送る口は送信も配達も作らず disabled を返し、
   * cron は置いてある行を送らずに先送りする。省略 = 常に開(テストの部品)
   */
  domainOpen?: (messageKey: string) => boolean;
  store: MessageSendStore;
  /** tx の道の store(呼び手の取引に書く)。無ければ tx を渡した送信は投げる */
  storeFor?: (tx: TransactionClient) => MessageSendStore;
  channels: Readonly<Record<string, MessageChannel>>;
  /** レイアウトの受け口(server の一覧 layouts、D122)。定義の layout を照らし、欄の中身を検査して描く */
  layouts: Readonly<Record<string, MessageLayout>>;
  /** 送信チャンネルの鍵 → レイアウトの描き方を持つレイアウトの表(email = layoutEmails)。描き方の 3 段の 1 段目(sendMessage/content.ts) */
  layoutRenderers: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  enrichers: Readonly<Record<string, MessageEnricher>>;
  /** ユーザーグループ(無い = グループ宛てを 404 で拒む) */
  groups?: MessageGroupSource;
  registry: MessageRegistry;
  config: MessagingConfig;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  /** 共通の文脈の受信者に依らない値 */
  /** 共通の埋め込み情報のうち受信者に依らない値(サービス名・短い名前・起点の URL) */
  context: () => { serviceName: string; serviceNameShort: string; appBaseUrl: string };
  actor: () => { actorId: string | null; actorType: string | null };
  /** 登録した購読が聞いている事件の種類(内部の事件はこれだけ書く。無い・空 = 書かない) */
  eventTypes?: ReadonlySet<string>;
  /** 点 messagingCategories(fork のカテゴリーの override を重ねた後)。定義のカテゴリーを照らし、種別と送信チャンネルを引く */
  categories: Readonly<Record<string, MessageCategory>>;
  /** 会話の間引き(throttle のある連絡)。無ければ間引かない(throttle を見ないテスト) */
  throttle?: MessageThrottleStore;
  /** 管理画面のテキストの編集(無い = 重ねない。resolveDefinition が門の開閉を見て定義ごとに 1 回読む) */
  adminOverrides?: MessageAdminOverrideSource;
  /** 保存されたテンプレート(sendFreeMessage の版の固定)。無ければテンプレートを呼び出して送れない */
  templates?: MessageTemplateSource;
  /** ワンクリックの配信停止(鍵の env があるか・停止の URL) */
  unsubscribe: {
    configured: () => boolean;
    /** messageKey / dispatchId = 停止を連絡・送信に結ぶ値(トークンの mk / d) */
    url: (payload: {
      recipientKey: string;
      category: string;
      channel: string;
      addressHash?: string;
      messageKey?: string;
      dispatchId?: string;
    }) => string;
  };
};

