// src/domains/core/messaging/services/server/sendMessage/deliver.ts
//
// 配達の行を送信チャンネルの受け口の項目の send(targets) で送り、結果を行の状態に写す(D34・D45)。
// - 宛先ごとの冪等の鍵 = 配達の行の id(宛先が複数なら <id>:<番号>)
// - sent → sent / permanent → failed / unknown(と send が投げた例外)→ unknown(自動で送り直さない)
// - transient: inRequestOnly(required・秘密)は要求の中で短く再送し、尽きたら failed。
//   それ以外は queued のまま next_attempt_at を広げて cron に任せ、回数が尽きたら failed
// - 行の状態は宛先の 1 つでも sent なら sent
// - 帳簿を読む送信チャンネル(resolveAddresses を持たない)で利用者へ送る時は、send の直前に毎回(要求の中の再送の周回も cron の送り直しも)
//   端末の帳簿を読み直し、今もその人の物・有効・失効の境目以後に登録された宛先だけへ、種類と購読の鍵を付けて送る(D17)。
//   外れた宛先は suppressed(全部外れた行は suppressed + no_address、送り直さない)。読めなければ送らず一時の失敗にする
// - send の返事 addressInvalid の宛先は、帳簿の行を消す(失敗しても結果は変えない)
// - 帳簿を読む送信チャンネルで送れた宛先は、端末の帳簿の last_used_at を記録する(送信チャンネルごとに 1 回、失敗しても結果は変えない)

import { ChannelError, type ChannelSendResult, type ChannelSendTarget, type MessageKey } from "@/lib/messaging";

import type { MessageDeliveryInsert, MessageDeliveryStatus } from "../../../entities/model";
import type { MessageDeliveryTarget } from "../../../entities/schema";
import { activeChannel } from "./expand";
import { hashAddress } from "./stops";
import { errorText, type RecordPolicy } from "./record";
import type { MessageSendDeps } from "./types";

/** 送る配達の行 1 つ(content = その受信者へ描いた中身) */
export type DeliveryJob = {
  deliveryId: string;
  /** 受信者の鍵(配信停止の URL に入れる) */
  recipientKey: string;
  /** 送信の id(配信停止の URL に入れる。停止を送信に結ぶ) */
  dispatchId?: string;
  channel: string;
  userId: string | null;
  addresses: string[];
  /** これまでの試行の回数 */
  attempts: number;
  content: Record<string, unknown>;
  /** 前の試行の宛先ごとの状態(cron の送り直し)。queued の宛先だけを送る(D45) */
  targets?: readonly MessageDeliveryTarget[] | null;
};

/** 送った後の行の状態 */
export type DeliveryResult = {
  deliveryId: string;
  channel: string;
  status: MessageDeliveryStatus;
  /** 送らなかった理由(status が suppressed の時だけ) */
  reason: "no_address" | null;
  patch: Partial<MessageDeliveryInsert>;
};

type AddressState = MessageDeliveryTarget;

/** 送る直前に端末の帳簿を読めなかった宛先の last_error */
const ENDPOINT_CHECK_FAILED = "endpoint_check_failed";

function targetKey(job: DeliveryJob, index: number): string {
  return job.addresses.length > 1 ? `${job.deliveryId}:${index}` : job.deliveryId;
}

/** 送信チャンネルの send を 1 回呼ぶ。投げたら束の全部をその分類(ChannelError 以外は unknown)にする */
async function callSend(
  deps: MessageSendDeps,
  channelKey: string,
  targets: ChannelSendTarget[],
): Promise<ChannelSendResult[]> {
  const channel = activeChannel(deps.channels, channelKey);
  if (!channel || targets.length === 0) return [];
  try {
    return await channel.send(targets);
  } catch (error) {
    const kind = error instanceof ChannelError ? error.kind : "unknown";
    const reason = error instanceof ChannelError ? error.reason : "send_threw";
    const message = error instanceof Error ? error.message : String(error);
    return targets.map((target) => ({ address: target.address, kind, reason, message }));
  }
}

/**
 * 好みに従う連絡の宛先に付ける配信停止の欄: category と、鍵の env がある時だけ List-Unsubscribe・List-Unsubscribe-Post(RFC 8058)。
 * 鍵が無い時は headers を付けない(メールの項目は「category があるのに List-Unsubscribe が無い」を鍵が無い印として送らない)
 */
function stopFields(
  deps: MessageSendDeps,
  job: DeliveryJob,
  address: string,
  category: string | undefined,
  messageKey: MessageKey,
): Pick<ChannelSendTarget, "category" | "headers"> {
  if (!category) return {};
  if (!deps.unsubscribe.configured()) return { category };
  const url = deps.unsubscribe.url({
    recipientKey: job.recipientKey,
    category,
    channel: job.channel,
    messageKey,
    ...(job.dispatchId ? { dispatchId: job.dispatchId } : {}),
    ...(job.recipientKey.startsWith("addr:") ? { addressHash: hashAddress(address) } : {}),
  });
  return {
    category,
    headers: { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

/** 行の宛先の状態から行の状態を決める */
function rowStatus(states: readonly AddressState[]): MessageDeliveryStatus | "transient" {
  if (states.some((state) => state.status === "sent")) return "sent";
  if (states.some((state) => state.status === "unknown")) return "unknown";
  if (states.some((state) => state.status === "queued")) return "transient";
  // 送る直前の確かめで全部の宛先が外れた行
  if (states.length > 0 && states.every((state) => state.status === "suppressed")) return "suppressed";
  return "failed";
}

/** 端末の帳簿の読み書きの失敗を警告に書く。誤りの本体は出さない(drizzle の誤りは SQL の引数 = 宛先を文に含む) */
function warnLedger(what: string, channelKey: string, error: unknown): void {
  const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
  const code = typeof cause?.code === "string" ? cause.code : "不明";
  console.warn(`[messaging] 端末の帳簿${what}(送信チャンネル ${channelKey}、DB ${code})`);
}

type LedgerEntry = { userId: string; address: string };
type LiveEndpoint = Awaited<ReturnType<MessageSendDeps["store"]["findLiveEndpoints"]>>[number];

/** 帳簿を読む送信チャンネルか(自前の宛先の引き方を持つ送信チャンネルは、宛先の管理も自前) */
function readsLedger(deps: MessageSendDeps, channelKey: string): boolean {
  const channel = activeChannel(deps.channels, channelKey);
  return Boolean(channel && !channel.resolveAddresses);
}

const ledgerKey = (entry: LedgerEntry) => `${entry.userId}|${entry.address}`;

/** 送る直前の確かめ。今も送れる行を (利用者・宛先) で引ける形で返す。読めなければ null(呼び手は送らない) */
async function readLiveEndpoints(
  deps: MessageSendDeps,
  channelKey: string,
  entries: readonly LedgerEntry[],
): Promise<Map<string, LiveEndpoint> | null> {
  if (entries.length === 0) return new Map();
  try {
    const rows = await deps.store.findLiveEndpoints(channelKey, entries);
    return new Map(rows.map((row) => [ledgerKey(row), row]));
  } catch (error) {
    warnLedger("を送る直前に確かめられませんでした", channelKey, error);
    return null;
  }
}

/** 失効した宛先の行を消す(失敗は警告だけ。次に送る時にまた失効の返事が来る) */
async function removeInvalid(
  deps: MessageSendDeps,
  channelKey: string,
  entries: readonly LedgerEntry[],
  checkedAt: Date,
): Promise<void> {
  if (entries.length === 0) return;
  try {
    await deps.store.removeInvalidEndpoints(channelKey, entries, checkedAt);
  } catch (error) {
    warnLedger("の失効した行を消せませんでした", channelKey, error);
  }
}

/** 帳簿を読む送信チャンネルで送れた宛先の last_used_at を記録する(送信チャンネルごとに 1 回。失敗は警告だけ) */
async function touchLedgerEndpoints(
  deps: MessageSendDeps,
  sentNow: ReadonlyMap<string, readonly { userId: string; address: string }[]>,
): Promise<void> {
  for (const [channelKey, entries] of sentNow) {
    if (!readsLedger(deps, channelKey) || entries.length === 0) continue;
    try {
      await deps.store.touchEndpoints(channelKey, entries, deps.now());
    } catch (error) {
      warnLedger("の last_used_at を記録できませんでした", channelKey, error);
    }
  }
}

/**
 * 配達の行の束を送る(送信チャンネルごとに 1 回の send、transient は inRequestOnly なら短く再送)。
 */
export async function sendDeliveries(
  deps: MessageSendDeps,
  params: {
    /** 連絡の鍵(宛先に載せる。メールの送信チャンネルは連絡ごとの描き方を引く) */
    messageKey: MessageKey;
    jobs: readonly DeliveryJob[];
    policy: RecordPolicy;
    inRequestOnly: boolean;
    /** 好みに従う連絡のカテゴリーの鍵(入っている時だけ宛先に category と配信停止のヘッダを付ける) */
    category?: string;
  },
): Promise<DeliveryResult[]> {
  const { messageKey, jobs, policy, inRequestOnly, category } = params;
  const stopOf = (job: DeliveryJob, address: string) => stopFields(deps, job, address, category, messageKey);
  const now = deps.now;
  const states = new Map<string, AddressState[]>();
  const errors = new Map<string, string>();
  const providers = new Map<string, { provider: string | null; providerMessageId: string | null }>();
  const attempts = new Map<string, number>();
  /** この呼び出しで送れた宛先(送信チャンネル → 利用者と宛先)。帳簿の last_used_at に使う */
  const sentNow = new Map<string, { userId: string; address: string }[]>();

  for (const job of jobs) {
    const previous = new Map((job.targets ?? []).map((target) => [target.address, target]));
    states.set(
      job.deliveryId,
      job.addresses.map((address) => {
        const before = previous.get(address);
        return before
          ? { ...before }
          : {
              address,
              status: "queued" as const,
              attempts: job.attempts,
              next_attempt_at: null,
              provider_message_id: null,
              last_error: null,
            };
      }),
    );
    attempts.set(job.deliveryId, job.attempts);
  }

  const retry = deps.config.requiredRetry;
  const maxRounds = inRequestOnly ? Math.max(1, retry.attempts) : 1;
  for (let round = 0; round < maxRounds; round += 1) {
    if (round > 0) await deps.sleep(retry.delaysMs[Math.min(round - 1, retry.delaysMs.length - 1)] ?? 0);
    const pending = jobs.filter((job) => states.get(job.deliveryId)!.some((state) => state.status === "queued"));
    if (pending.length === 0) break;

    const jobsByChannel = new Map<string, DeliveryJob[]>();
    for (const job of pending) jobsByChannel.set(job.channel, [...(jobsByChannel.get(job.channel) ?? []), job]);

    for (const [channelKey, channelJobs] of jobsByChannel) {
      const ledger = readsLedger(deps, channelKey);
      const checkedAt = now();
      const live = ledger
        ? await readLiveEndpoints(
            deps,
            channelKey,
            channelJobs.flatMap(({ deliveryId, userId }) =>
              userId
                ? states.get(deliveryId)!.flatMap((state) => (state.status === "queued" ? [{ userId, address: state.address }] : []))
                : [],
            ),
          )
        : null;

      const entries: { target: ChannelSendTarget; job: DeliveryJob; index: number }[] = [];
      for (const job of channelJobs) {
        // 利用者の居ない宛先(直に渡した宛先)は帳簿の持ち主が無いので確かめない
        const checked = ledger && job.userId !== null;
        let tried = false;
        states.get(job.deliveryId)!.forEach((state, index) => {
          if (state.status !== "queued") return;
          const endpoint = checked && live ? live.get(ledgerKey({ userId: job.userId!, address: state.address })) : undefined;
          if (checked && live && !endpoint) {
            state.status = "suppressed";
            state.next_attempt_at = null;
            return;
          }
          tried = true;
          state.attempts += 1;
          if (checked && !live) {
            // 確かめられない間は送らない。queued のまま(次の周回か cron)
            state.last_error = ENDPOINT_CHECK_FAILED;
            errors.set(job.deliveryId, ENDPOINT_CHECK_FAILED);
            return;
          }
          entries.push({
            job,
            index,
            target: {
              userId: job.userId,
              address: state.address,
              messageKey,
              idempotencyKey: targetKey(job, index),
              content: job.content,
              ...stopOf(job, state.address),
              ...(endpoint ? { endpoint: { kind: endpoint.kind, keys: endpoint.keys } } : {}),
            },
          });
        });
        if (tried) attempts.set(job.deliveryId, (attempts.get(job.deliveryId) ?? 0) + 1);
      }

      /** 失効の返事が来た宛先(帳簿の行を消す) */
      const invalid: LedgerEntry[] = [];
      const results = await callSend(deps, channelKey, entries.map((entry) => entry.target));
      entries.forEach((entry, position) => {
        // 結果は宛先で照らす(並びがずれても合う)。返らなかった宛先は unknown
        const result =
          results.find((item) => item.address === entry.target.address) ?? results[position] ?? null;
        const state = states.get(entry.job.deliveryId)![entry.index];
        if (!result) {
          state.status = "unknown";
          state.last_error = "no_result";
          errors.set(entry.job.deliveryId, "no_result");
          return;
        }
        if (result.kind === "sent") {
          state.status = "sent";
          if (entry.job.userId) {
            const list = sentNow.get(channelKey) ?? [];
            list.push({ userId: entry.job.userId, address: entry.target.address });
            sentNow.set(channelKey, list);
          }
          state.provider_message_id = result.providerMessageId ?? null;
          state.last_error = null;
          providers.set(entry.job.deliveryId, {
            provider: result.provider ?? null,
            providerMessageId: result.providerMessageId ?? null,
          });
          return;
        }
        if (result.addressInvalid && ledger && entry.job.userId) {
          invalid.push({ userId: entry.job.userId, address: entry.target.address });
        }
        const text = errorText(policy, result.reason, result.message);
        state.last_error = text;
        errors.set(entry.job.deliveryId, text);
        if (result.provider) {
          providers.set(entry.job.deliveryId, { provider: result.provider, providerMessageId: null });
        }
        if (result.kind === "permanent") state.status = "failed";
        else if (result.kind === "unknown") state.status = "unknown";
        // transient は queued のまま(次の周回か cron)
      });
      await removeInvalid(deps, channelKey, invalid, checkedAt);
    }
  }

  await touchLedgerEndpoints(deps, sentNow);

  const { maxAttempts, baseDelaySeconds, factor } = deps.config.transientRetry;
  return jobs.map((job) => {
    const list = states.get(job.deliveryId)!;
    const count = attempts.get(job.deliveryId) ?? job.attempts;
    let status = rowStatus(list);
    let nextAttemptAt: Date | null = null;
    // 一時の失敗の宛先が残る(行が sent でも、送れた宛先とは別に送り直す: D45)
    if (list.some((state) => state.status === "queued")) {
      if (inRequestOnly || count >= maxAttempts) {
        if (status === "transient") status = "failed";
        for (const state of list) if (state.status === "queued") state.status = "failed";
      } else {
        nextAttemptAt = new Date(now().getTime() + baseDelaySeconds * factor ** (count - 1) * 1000);
        for (const state of list) if (state.status === "queued") state.next_attempt_at = nextAttemptAt.toISOString();
      }
    }
    const finalStatus: MessageDeliveryStatus = status === "transient" ? "queued" : status;
    const provider = providers.get(job.deliveryId);
    const at = now();
    const reason = finalStatus === "suppressed" ? ("no_address" as const) : null;
    const patch: Partial<MessageDeliveryInsert> = {
      status: finalStatus,
      ...(reason ? { reason } : {}),
      attempts: count,
      next_attempt_at: nextAttemptAt,
      last_error: finalStatus === "sent" ? null : (errors.get(job.deliveryId) ?? null),
      // provider の id はこの試行で得た時だけ書く(送り直しで前の値を消さない)
      ...(provider ? { provider: provider.provider, provider_message_id: provider.providerMessageId } : {}),
      targets: list.length > 1 ? list : null,
      // lease を外す(cron が取った行)
      locked_until: null,
      lock_token: null,
      updatedAt: at,
    };
    if (finalStatus === "sent") patch.sent_at = at;
    if (finalStatus === "failed") patch.failed_at = at;
    return { deliveryId: job.deliveryId, channel: job.channel, status: finalStatus, reason, patch };
  });
}
