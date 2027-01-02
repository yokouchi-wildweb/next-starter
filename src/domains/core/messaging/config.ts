// src/domains/core/messaging/config.ts
// 連絡(messaging)の処理の値(既定 + 上書き)。上書きは src/config/domains/messaging.config.ts(このファイルだけが読む)。
// 置き方: src/config/README.md。合成: @/lib/defineConfig。入切のスイッチではなく、送る口の処理の数と画面の値(種別の表示名など)。

import { z } from "zod";

import override from "@/config/domains/messaging.config";
import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import type { MessageKind } from "@/lib/messaging";

export type MessagingConfig = {
  /**
   * 小さな送信の上限(選んだ利用者の人数)。これ以下は要求の中で展開して最初の束を送る。
   * これを超える送信と全員・ロール・グループ宛ては送信の行だけを書き、展開と送信は cron に任せる
   */
  smallSendMaxRecipients: number;
  /** 要求の中で送る最初の束の配達の行の数(残りは queued のまま cron が送る) */
  inRequestBatchSize: number;
  /** required の連絡の要求の中の再送(一時の失敗だけ)。attempts = 初回を含む回数、delaysMs = 試行の間の待ち */
  requiredRetry: { attempts: number; delaysMs: readonly number[] };
  /** 非 required の一時の失敗の再送(cron が next_attempt_at で拾う)。maxAttempts = 初回を含む回数 */
  transientRetry: { maxAttempts: number; baseDelaySeconds: number; factor: number };
  /**
   * 上流の送信チャンネルの項目の入切(送信チャンネルの項目の enabled が読む。門の機能ではない)
   * - line: LINE push(既定 切。開ける時は LINE の Messaging API の env・LINE の提供元の項目の設定・設定 connections の line の notify も要る)
   * - sms: 大事なお知らせの SMS(既定 切。1 通ごとに費用が掛かる)。開ける時は業者の env と、確かめ済みの番号を集める機能 phoneVerification も要る。
   *   どの連絡を SMS で出すかはカテゴリーの channels(上流のカテゴリーには入れていない)
   *   - maxLength: 1 通の長さの上限(UTF-16 の単位。日本語は 70 字までが 1 通分、超えると 67 字ごとに 1 通分の費用)。既定 134 = 2 通分
   *   - validForSeconds: 業者が届けるのを諦めるまでの秒数(36000 まで)
   *   - resendIntervalSeconds: 同じ番号へ同じ文をもう一度送れるまでの秒数(当たった分は後で送る)
   *   - limits: 1 日(最初の 1 通から 24 時間)の上限。当たった分は送らず失敗にし、理由を残す。perNumberPerDay・perUserPerDay は通、
   *     totalPartsPerDay は全体の通分(70 字まで 1、超えると 67 字ごとに 1)= 費用の歯止め。一斉の知らせも必須の知らせもこの枠を分け合う
   *   - 送ってよい国は電話の確認の設定 allowedCallingCodes(src/config/domains/phoneVerification.config.ts)
   *   - connectTexts: 好みの表で、確かめ済みの番号の無い人に出す案内(required = 説明 / button = ボタン / state = 一覧の 1 行)
   */
  channels: {
    line: { enabled: boolean };
    sms: {
      enabled: boolean;
      maxLength: number;
      validForSeconds: number;
      resendIntervalSeconds: number;
      limits: { perNumberPerDay: number; perUserPerDay: number; totalPartsPerDay: number };
      connectTexts: { required: string; button: string; state: string };
    };
  };
  /** 全員・ロール・グループ宛ての展開の 1 束の人数(cron が使う) */
  expandChunkSize: number;
  /**
   * 送信の掃き出し(cron messaging-send-sweep)
   * - budgetMs: 1 回の実行の予算(maxDuration 300 秒 − 1 束 − 余裕)
   * - deliveryChunkSize: 1 束で取る配達の行の数
   * - expandChunksPerRun: 1 回の実行で進める展開の束の上限(送信の時間を残す)
   * - leaseSeconds: 取った行を他の処理が取らない時間(過ぎて sending のままの行は unknown)
   * - thresholds: 監視のしきい値(掃き出しの最後に送信チャンネルごとに比べ、超えた送信チャンネルを失敗の記録へ 1 行)。0 = 見ない
   *   - overdue: 送る時刻を過ぎて残っている配達の行の数(1 回の掃き出しが送り切れば 0)
   *   - oldestDelaySeconds: その中で一番古い行の、送る時刻からの遅れの秒
   */
  sweep: {
    budgetMs: number;
    deliveryChunkSize: number;
    expandChunksPerRun: number;
    leaseSeconds: number;
    thresholds: { overdue: number; oldestDelaySeconds: number };
  };
  /**
   * 保持(cron messaging-retention)。日数を過ぎた行を消す
   * - deliveriesDays: 配達の行を消す日数(送っている途中の queued・sending は残す)
   * - deliveryContentDays: 配達の重い列(body・vars)を null にする日数。行は deliveriesDays まで残る(状態・時刻の記録は長く、中身は早く消す)
   * - dispatchesDays: お知らせ(message_inbox_items)が参照する送信は残す。消す時に冪等の鍵を message_idempotency_keys へ移す
   * - idempotencyKeyDays: 移した鍵の期限(null = 無期限)
   * - endpointDays: 登録し直されない端末の登録を消す日数(消すのは期限削除の項目 plugs/expiryRules/messageEndpointsStale.ts)。
   *   登録し直さない作りの宛先(電話番号など)を帳簿に置く送信チャンネルがあれば延ばす
   * - chunkSize: 1 文で消す行の数
   */
  retention: {
    eventsDays: number;
    deliveriesDays: number;
    deliveryContentDays: number;
    dispatchesDays: number;
    idempotencyKeyDays: number | null;
    endpointDays: number;
    chunkSize: number;
    budgetMs: number;
  };
  /**
   * 受け取り箱の画面の値
   * - showUnreadModal: 未読のお知らせのモーダル(InboxUnreadModal)を出す(既定 入)。上流の利用者の枠の点 userOverlays の項目(./plugs/userOverlays/inboxUnread.tsx)。
   *   お知らせの機能(門 messagingInbox)が閉なら入でも出ない(取りに行かない)
   * - unreadModalPaths: モーダルを出す住所(完全一致。末尾 * で前方一致)
   * - showBell: 利用者のヘッダーの通知のベル(未読の数つき、押すと /messages)を出す(既定 入)。上流の利用者の枠の点 userHeaderActions の項目
   *   (./plugs/userHeaderActions/inboxBell.tsx)。お知らせの機能(門 messagingInbox)が閉なら入でも出ない(取りに行かない)。未読のモーダルとは別の値
   */
  inbox: { showUnreadModal: boolean; unreadModalPaths: readonly string[]; showBell: boolean };
  /**
   * 予約(送る口の scheduledAt)
   * - maxDaysAhead: 今から何日先まで予約できるか(過ぎた時刻と、これより先は 400)。拾うのは cron の周期(Hobby は 1 日 1 回)
   */
  schedule: { maxDaysAhead: number };
  /**
   * 購読(cron messaging-subscribers、D47)
   * - lagSeconds: これより新しい事件は読まない(seq は insert の順で commit の順ではないため、遅れて commit した取引を飛ばさない余白)
   * - maxAttempts: 同じ事件がこの回数失敗したら隔離して印を進める
   * - batchSize: 1 回に handle へ渡す事件の数
   * - budgetMs: 1 回の実行の予算
   */
  subscribers: { lagSeconds: number; maxAttempts: number; batchSize: number; budgetMs: number };
  /**
   * 送る画面(自由連絡)とテンプレートの編集で最初に開くレイアウトの鍵(既定 "simple")。管理画面で選べる(adminSelectable)使える(disabled でない)
   * レイアウトであること。違えば連絡の一覧の検査(checkMessageRegistry)が止める(ほかのレイアウトに黙って替えない)
   */
  initialLayout: string;
  /**
   * 種別(kind)の表示名(D186・D187・D189): label = 利用者の画面(通知設定の種別の枠の見出し)、adminLabel = 管理画面(無ければ label)。
   * 並びは lib の MESSAGE_KINDS(管理画面の種別の選択肢はこの順)。読むのは presenters.ts の messageKindLabel / messageKindAdminLabel
   */
  kindLabels: Record<MessageKind, { label: string; adminLabel?: string }>;
  /**
   * 宣伝のメールの同意(D229・D230・D232〜D234)。宣伝のメールを送るかは門 messagingPromotionEmail(既定 閉)、この値は文言と保存の長さだけ
   * - label: 登録の欄と公開の部品のチェックの文言(既定『キャンペーン情報を受け取る』)。同意の履歴には画面に出したラベルの文そのものを残す(版や写しは作らない、D234)
   * - retainDaysAfterClose: 退会・削除の後に同意の履歴を残す日数(既定 1095 = 3 年)。過ぎたら期限削除の項目(pii)が消す。fork は縮められる
   */
  promotionConsent: { label: string; retainDaysAfterClose: number };
  /**
   * 通知設定の画面(部品 MessagePreferenceChannels・MessagePreferenceChannel・PreferenceChannelSection・PreferenceChannelLinkRow、D143 D145 D151 (2))の文言(fork の値)。{channel} = 送信チャンネルの表示名
   * - stopAllLabel / stopAllDescription: 上の「すべての連絡を止める」の題と説明 / empty: 出せる送信チャンネルが無い時
   * - fetchFailed / changeFailed / retryLabel: 読めない時の文と再試行・変えられなかった時の知らせ
   * - addressMissing: 宛先が無く、連携の入口(connectHref)も無い送信チャンネルの注記(スイッチは出す)
   * - connectRequired / connectLabel: 宛先が無く連携の入口がある送信チャンネル(例 LINE の通知の許可が無い)。スイッチの代わりに文 + ボタン
   * - unreachable / reachLabel: 宛先はあるが今は届かない送信チャンネル(例 LINE の公式アカウントの友だちでない・ブロック)。スイッチの代わりに文 + 案内先があればボタン
   * - viaAll / viaCategory / viaGroup / viaChannel / viaKind: 広い行で止まっているマスの理由(全部・カテゴリーまるごと・グループまるごと・送信チャンネルまるごと・種別まるごと)
   * - receiveOnChannel: 1 マス・送信チャンネルごとのグループの切り替えの読み上げ({name} = カテゴリーかグループの名前)/ channelReceive: 送信チャンネルまるごとの切り替えの読み上げ
   * - categoryWideLabel / categoryWideAria: カテゴリーまるごとの切り替えの文と読み上げ({category})/ groupWideLabel / groupWideAria: すべての送信チャンネルのグループの切り替え({group})
   */
  preferences: {
    texts: {
      stopAllLabel: string;
      stopAllDescription: string;
      empty: string;
      fetchFailed: string;
      changeFailed: string;
      retryLabel: string;
      addressMissing: string;
      connectRequired: string;
      connectLabel: string;
      unreachable: string;
      reachLabel: string;
      viaAll: string;
      viaCategory: string;
      viaGroup: string;
      viaChannel: string;
      viaKind: string;
      receiveOnChannel: string;
      channelReceive: string;
      categoryWideLabel: string;
      categoryWideAria: string;
      groupWideLabel: string;
      groupWideAria: string;
      /** 1 段目の送信チャンネルの行の今の状態(PreferenceChannelLinkRow の preferenceChannelStateText) */
      channelStateReceiving: string;
      channelStateStopped: string;
      channelStateStoppedByAll: string;
      channelStateConnectRequired: string;
      channelStateUnreachable: string;
    };
  };
};

const defaults: MessagingConfig = {
  smallSendMaxRecipients: 100,
  inRequestBatchSize: 50,
  requiredRetry: { attempts: 3, delaysMs: [200, 1000] },
  transientRetry: { maxAttempts: 5, baseDelaySeconds: 60, factor: 4 },
  expandChunkSize: 500,
  channels: {
    line: { enabled: false },
    sms: {
      enabled: false,
      maxLength: 134,
      validForSeconds: 14_400,
      resendIntervalSeconds: 30,
      limits: { perNumberPerDay: 10, perUserPerDay: 10, totalPartsPerDay: 500 },
      connectTexts: {
        required: "SMSで受け取るには電話番号の確認が必要です",
        button: "電話番号を確認する",
        state: "電話番号の確認が必要です",
      },
    },
  },
  sweep: { budgetMs: 240_000, deliveryChunkSize: 100, expandChunksPerRun: 20, leaseSeconds: 300, thresholds: { overdue: 10_000, oldestDelaySeconds: 1800 } },
  retention: {
    eventsDays: 30,
    deliveriesDays: 730,
    deliveryContentDays: 90,
    dispatchesDays: 730,
    idempotencyKeyDays: null,
    endpointDays: 270,
    chunkSize: 1000,
    budgetMs: 240_000,
  },
  inbox: { showUnreadModal: true, unreadModalPaths: ["/"], showBell: true },
  schedule: { maxDaysAhead: 90 },
  subscribers: { lagSeconds: 120, maxAttempts: 5, batchSize: 100, budgetMs: 240_000 },
  initialLayout: "simple",
  kindLabels: {
    functional: { label: "機能通知" },
    transactional: { label: "手続き通知" },
    security: { label: "セキュリティ" },
    announcement: { label: "運営告知" },
    direct: { label: "個別連絡" },
    activity: { label: "アクティビティ" },
    promotion: { label: "プロモーション" },
  },
  promotionConsent: { label: "キャンペーン情報を受け取る", retainDaysAfterClose: 1095 },
  preferences: {
    texts: {
      stopAllLabel: "すべての通知を受け取らない",
      stopAllDescription: "手続きに関する重要なお知らせを除く全ての通知を停止します",
      empty: "設定できる通知はありません",
      fetchFailed: "通知設定を取得できませんでした",
      changeFailed: "通知設定を変更できませんでした",
      retryLabel: "再試行",
      addressMissing: "宛先が登録されていません",
      connectRequired: "{channel}で受け取るには連携が必要です",
      connectLabel: "{channel}と連携する",
      unreachable: "公式アカウントの友だち追加またはブロック解除をすると届きます",
      reachLabel: "友だち追加・ブロック解除",
      viaAll: "すべての通知を受け取らない設定になっています",
      viaCategory: "このカテゴリーはすべての通知方法で受け取らない設定になっています",
      viaGroup: "このグループはまとめて受け取らない設定になっています",
      viaChannel: "この通知方法はまとめて受け取らない設定になっています",
      viaKind: "まとめて受け取らない設定になっています",
      receiveOnChannel: "{name}を{channel}で受け取る",
      channelReceive: "{channel}で受け取る",
      categoryWideLabel: "このカテゴリーの全通知を無効化",
      categoryWideAria: "{category}をすべての通知方法で受け取らない",
      groupWideLabel: "このグループをすべての通知方法で止める",
      groupWideAria: "{group}をすべての通知方法で止める",
      channelStateReceiving: "受け取る",
      channelStateStopped: "受け取らない",
      channelStateStoppedByAll: "すべての通知を受け取らない設定になっています",
      channelStateConnectRequired: "連携が必要です",
      channelStateUnreachable: "届かない状態です",
    },
  },
};

const positiveInteger = z.number().int().min(1);

/** 合成した値の検査(読み込み時)。費用の掛かる sms の数だけを見る(誤った値で上限が黙って外れないように止める) */
const schema = z
  .object({
    channels: z
      .object({
        sms: z
          .object({
            maxLength: z.number().int().min(70).max(1_530),
            validForSeconds: z.number().int().min(60).max(36_000),
            resendIntervalSeconds: positiveInteger,
            limits: z
              .object({ perNumberPerDay: positiveInteger, perUserPerDay: positiveInteger, totalPartsPerDay: positiveInteger })
              .passthrough(),
          })
          .passthrough(),
      })
      .passthrough(),
  })
  .passthrough();

export const messagingConfigDef = defineConfig(defaults, { label: "messaging", schema });

/** 上書きのファイルの型(`export default { ... } satisfies MessagingOverride`) */
export type MessagingOverride<E extends object = Record<never, never>> = OverrideOf<typeof messagingConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る) */
export const messagingConfig: MessagingConfig = messagingConfigDef.compose(override);
