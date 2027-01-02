// src/domains/core/messaging/services/server/sweep/backlog.ts
//
// 配達の順番待ちの見張り(D10)。掃き出しの最後に、送る時刻を過ぎて残っている行を送信チャンネルごとに数え、
// しきい値(messagingConfig.sweep.thresholds)を超えた送信チャンネルを失敗の記録へ 1 行ずつ出す(送り箱の監視と同じ形)。
// - 数えるのは掃き出しがいま取れる行だけ: 再送の待ちの間・門が閉じて先送りした行・送っている途中の行は入らない
// - 記録に載せるのは送信チャンネルの鍵と数と秒だけ(宛先・利用者・本文は載せない)
// - 掃き出しの cron そのものが止まると、見張りも動かない

import type { MessagingConfig } from "../../../config";
import type { DeliveryBacklog, MessageSweepDeps } from "./types";

type Thresholds = MessagingConfig["sweep"]["thresholds"];

export type BacklogHit = { channel: string; metric: keyof Thresholds; value: number; limit: number };

/** 失敗の記録の書き手(task.ts が @/wiring/serverErrorReport を渡す。ドメインは wiring を読まない) */
export type BacklogReport = (error: Error, extra: Record<string, string | number | boolean>) => Promise<void>;

/** しきい値を超えた送信チャンネルの記録(失敗の記録に渡す誤り) */
export class MessageBacklogExceededError extends Error {
  readonly channel: string;
  readonly hits: readonly BacklogHit[];

  constructor(channel: string, hits: readonly BacklogHit[]) {
    super(`messaging: 送信チャンネル ${channel} の配達が溜まっている(${hits.map((hit) => `${hit.metric}=${hit.value}≥${hit.limit}`).join(", ")})`);
    this.name = "MessageBacklogExceededError";
    this.channel = channel;
    this.hits = hits;
  }
}

/** 残りの数・遅れとしきい値を比べる(純関数)。0 のしきい値は見ない */
export function backlogHits(backlog: DeliveryBacklog, thresholds: Thresholds, now: Date): BacklogHit[] {
  return backlog.flatMap(({ channel, overdue, oldestDueAt }) => {
    const values = {
      overdue,
      oldestDelaySeconds: Math.max(0, Math.floor((now.getTime() - oldestDueAt.getTime()) / 1000)),
    };
    return (["overdue", "oldestDelaySeconds"] as const).flatMap((metric) =>
      thresholds[metric] > 0 && values[metric] >= thresholds[metric]
        ? [{ channel, metric, value: values[metric], limit: thresholds[metric] }]
        : [],
    );
  });
}

/** 残りを数え、しきい値を超えた送信チャンネルを 1 行ずつ記録する。記録した数を返す。見張りの失敗は警告だけ(掃き出しの結果を変えない) */
export async function reportBacklog(
  deps: Pick<MessageSweepDeps, "sweepStore" | "config" | "now">,
  report: BacklogReport,
): Promise<number> {
  try {
    const now = deps.now();
    const hits = backlogHits(await deps.sweepStore.countOverdue(now), deps.config.sweep.thresholds, now);
    const channels = [...new Set(hits.map((hit) => hit.channel))];
    for (const channel of channels) {
      const own = hits.filter((hit) => hit.channel === channel);
      await report(new MessageBacklogExceededError(channel, own), {
        channel,
        ...Object.fromEntries(own.map((hit) => [hit.metric, hit.value])),
      });
    }
    return channels.length;
  } catch (error) {
    console.warn("[messaging] 配達の順番待ちを見張れませんでした", error);
    return 0;
  }
}
