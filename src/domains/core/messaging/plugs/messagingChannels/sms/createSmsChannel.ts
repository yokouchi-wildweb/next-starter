// src/domains/core/messaging/plugs/messagingChannels/sms/createSmsChannel.ts
//
// SMS の送信チャンネルの項目を部品から作る(本物の部品は index.ts、テストは偽物を渡す)。
// - 入切: enabled(messaging の config channels.sms.enabled、既定 切)。切の時は送る口が channel_off にする
// - 宛先: 利用者の確かめ済みの電話番号だけ。送る直前に同じ引き方でもう 1 度引き、今のその人の番号と違えば送らない。引けなければ送らず一時の失敗
//   (予約や送り直しの間に番号を変えた・退会した人の、前の番号へ送らないため)。番号を直に渡した送信は、確かめようが無いので送らない
// - 守り(国・間隔・1 日の上限)は送る直前に ./smsGuards.ts が数える。断られた(refused)時は間隔だけを戻す(その場の送り直しと次の送り直しを止めない)
// - 送り手が替わっても(点 smsSender)、ここの確かめ・守り・結果の写しは全部同じく掛かる
// - 結果の写し:
//   accepted → sent(業者が受け付けた、まで。届いたかは分からない)/ unknown → unknown(届いたかもしれないので自動で送り直さない)
//   refused: invalidNumber → permanent / rateLimited → transient / unavailable は業者の番号(code)が在れば permanent(鍵・残高・国の許可など、
//   待っても直らない)、無ければ transient(つながらない)。refused は届いていないので、送り直しても二重にならない
// - 番号と本文を理由・誤りの文・ログに入れない(理由は固定の語と業者の誤りの番号だけ。英小文字と _ で書く: 管理の画面が符号として読む形。文は constants/deliveryErrors.ts)

import type { ChannelAddress, ChannelSendResult, ChannelSendTarget, MessageChannel } from "@/lib/messaging";
import { SmsNotConfiguredError, type SmsOutcome } from "@/lib/sms/server";

import type { SmsGuards } from "./smsGuards";
import { composeSmsText, smsPartsOf } from "./smsText";
import type { MessagingSmsSender } from "./types";

/** 1 度に並べて送る数。1 通が最長 15 秒なので、1 通ずつだと束の全部が cron の行を押さえる時間(300 秒)に収まらない */
const PARALLEL = 10;

export type SmsChannelDeps = {
  enabled: boolean;
  sender: MessagingSmsSender;
  /** 確かめ済みの番号(E.164、1 人 1 つ)。確かめていない・番号の無い・消した利用者は返さない */
  findVerifiedNumbers: (userIds: readonly string[]) => Promise<ChannelAddress[]>;
  guards: SmsGuards;
  /** 文の頭に付けるサービス名 */
  serviceName: string;
  maxLength: number;
  validForSeconds: number;
  /** 番号の無い利用者を案内する先。確かめる画面が使えなければ undefined */
  connectHref?: () => string | undefined;
  connectTexts?: MessageChannel["connectTexts"];
};

type Failure = { kind: "transient" | "permanent" | "unknown"; reason: string };

const REASON_WORDS = {
  timeout: "timeout",
  connectionLost: "connection_lost",
  serverError: "server_error",
  invalidNumber: "invalid_number",
  rateLimited: "rate_limited",
  unavailable: "unavailable",
} as const;

/** 送り手の断り・分からない結果を、失敗の分類と理由に直す */
export function smsFailureOf(outcome: Exclude<SmsOutcome, { outcome: "accepted" }>): Failure {
  if (outcome.outcome === "unknown") return { kind: "unknown", reason: `sms_${REASON_WORDS[outcome.reason]}` };
  const reason = `sms_${REASON_WORDS[outcome.reason]}${outcome.code === null ? "" : `_${outcome.code}`}`;
  if (outcome.reason === "rateLimited") return { kind: "transient", reason };
  if (outcome.reason === "unavailable" && outcome.code === null) return { kind: "transient", reason };
  return { kind: "permanent", reason };
}

export function createSmsChannel(deps: SmsChannelDeps): MessageChannel {
  const { sender, maxLength, validForSeconds } = deps;

  /** 今の確かめ済みの番号(利用者 → 番号)。読めなければ null */
  async function readCurrent(targets: readonly ChannelSendTarget[]): Promise<Map<string, string> | null> {
    const userIds = [...new Set(targets.flatMap(({ userId }) => (userId ? [userId] : [])))];
    if (userIds.length === 0) return new Map();
    try {
      const rows = await deps.findVerifiedNumbers(userIds);
      return new Map(rows.flatMap(({ userId, address }) => (userId ? [[userId, address] as const] : [])));
    } catch {
      // 誤りの本体は出さない(DB の誤りは問い合わせの引数を文に含む)
      console.warn("[messaging] SMS の宛先を送る直前に確かめられませんでした");
      return null;
    }
  }

  async function sendOne(target: ChannelSendTarget, current: Map<string, string> | null): Promise<ChannelSendResult> {
    const fail = (kind: Failure["kind"], reason: string): ChannelSendResult => ({ address: target.address, kind, reason, provider: sender.provider });
    if (!target.userId) return fail("permanent", "sms_user_required");
    if (!current) return fail("transient", "sms_number_check_failed");
    if (current.get(target.userId) !== target.address) return fail("permanent", "sms_number_changed");
    const text = String((target.content as { text?: unknown }).text ?? "");
    if (text.trim() === "") return fail("permanent", "sms_empty_text");
    if (text.length > maxLength) return fail("permanent", "sms_text_too_long");
    // 鍵が無ければ 1 日の数えを使わない
    if (!sender.isConfigured().configured) return fail("permanent", "sms_not_configured");
    const reserved = await deps.guards.reserve({ userId: target.userId, phoneNumber: target.address, text, parts: smsPartsOf(text) });
    if (!reserved.allowed) return fail(reserved.kind, reserved.reason);
    try {
      const outcome = await sender.send({ to: target.address, body: text, validForSeconds });
      if (outcome.outcome === "accepted") {
        return { address: target.address, kind: "sent", provider: sender.provider, providerMessageId: outcome.messageId };
      }
      if (outcome.outcome === "refused") await reserved.releaseInterval();
      const { kind, reason } = smsFailureOf(outcome);
      return fail(kind, reason);
    } catch (error) {
      // 鍵が無い時は送る前に投げる約束。ほかの例外は送ったか分からない
      if (!(error instanceof SmsNotConfiguredError)) return fail("unknown", "send_threw");
      await reserved.releaseInterval();
      return fail("permanent", "sms_not_configured");
    }
  }

  return {
    key: "sms",
    label: "SMS",
    addressing: "user",
    enabled: deps.enabled,
    provider: sender.provider,
    // 宣伝は送らない(1 通ごとに費用が掛かり、SMS 用の同意と停止の案内も持たない、D27)
    refusesPromotion: true,
    get connectHref() {
      return deps.connectHref?.();
    },
    ...(deps.connectTexts ? { connectTexts: deps.connectTexts } : {}),
    resolveAddresses: (userIds) => deps.findVerifiedNumbers(userIds),
    // レイアウトの描き方(D124): 要約から短い文を組む。上限に入らなければ長いままで、send が断る
    summaryRenderable: true,
    renderFromSummary: (summary) => ({ text: composeSmsText(summary, { serviceName: deps.serviceName, maxLength }) }),
    async send(targets) {
      const current = await readCurrent(targets);
      const results: ChannelSendResult[] = [];
      for (let start = 0; start < targets.length; start += PARALLEL) {
        results.push(...(await Promise.all(targets.slice(start, start + PARALLEL).map((target) => sendOne(target, current)))));
      }
      const stopped = results.filter((result) => result.kind !== "sent" && result.reason === "sms_limit_total").length;
      if (stopped > 0) console.warn(`[messaging] SMS の全体の 1 日の上限に届いたため ${stopped} 件を送りませんでした(設定 channels.sms.limits.totalPartsPerDay)`);
      return results;
    },
  };
}
