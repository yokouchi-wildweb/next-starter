// src/domains/core/messaging/plugs/messagingChannels/sms/smsGuards.ts
//
// SMS を業者へ渡す直前の守り: 送ってよい国・同じ知らせの間隔・1 日の上限(番号・利用者・全体)。数えは rateLimit(本物の部品は index.ts)。
// - 先に全部を読み、1 つでも届いていれば 1 つも数えずに断る。読んだ後に別の送信が先に数えた時は途中で断る(間隔の分だけ戻す)
// - 間隔の鍵 = 番号 + 文: 同じ番号へ同じ文を続けて送らない。違う知らせは当たらない(続いた別の必須の知らせを失わない)
// - 1 日の数えは業者に断られても戻さない(数を 1 つ戻す口が無い。多めに数える側なので費用は上限を超えない)
// - 数えを読めない・書けない時と、メンテナンスの凍結で数えが増えない時は、送らない
// - 番号と文は秘密つきの hash にして鍵に使う(番号は桁が少なく、ただの hash では元が分かる)

import type { ConsumeRateLimitInput, RateLimitKey, RateLimitResult } from "@/domains/core/rateLimit/services/server";

const DAY_SECONDS = 86_400;

export type SmsGuardConfig = {
  /** 同じ番号へ同じ文をもう一度送れるまでの秒数 */
  resendIntervalSeconds: number;
  limits: {
    perNumberPerDay: number;
    perUserPerDay: number;
    /** 全体の 1 日の上限(通分。./smsText.ts の smsPartsOf) */
    totalPartsPerDay: number;
  };
};

export type SmsGuardDeps = {
  config: SmsGuardConfig;
  /** 送ってよい国番号(+ を付けない数字。電話の確認の設定と同じ一覧) */
  allowedCallingCodes: readonly string[];
  hash: (value: string) => string;
  /** 数えが増えない状態か(メンテナンスの凍結) */
  isFrozen: () => boolean;
  peek: (input: ConsumeRateLimitInput) => Promise<RateLimitResult>;
  consume: (input: ConsumeRateLimitInput) => Promise<RateLimitResult>;
  clear: (input: { key: RateLimitKey }) => Promise<void>;
};

export type SmsSendRequest = { userId: string; phoneNumber: string; text: string; parts: number };

export type SmsGuardResult =
  /** 数えた。releaseInterval = 確かに届かなかった時に間隔の分だけを戻す(失敗しても投げない) */
  | { allowed: true; releaseInterval: () => Promise<void> }
  | { allowed: false; kind: "transient" | "permanent"; reason: string };

export type SmsGuards = { reserve: (request: SmsSendRequest) => Promise<SmsGuardResult> };

type Limit = { kind: "transient" | "permanent"; reason: string; input: ConsumeRateLimitInput };

const CHECK_FAILED = { allowed: false, kind: "transient", reason: "sms_limit_check_failed" } as const;

export function createSmsGuards(deps: SmsGuardDeps): SmsGuards {
  const { config, hash } = deps;

  /** 数える順(狭い順)。先頭は間隔 */
  function limitsOf({ userId, phoneNumber, text, parts }: SmsSendRequest): [Limit, ...Limit[]] {
    const perDay = (name: string, identifier: string, limit: number, weight = 1): Limit => ({
      kind: "permanent",
      reason: `sms_limit_${name}`,
      input: { key: { scope: `messaging.sms_${name}`, identifier }, rule: { window: "fixed", windowSeconds: DAY_SECONDS, limit }, weight },
    });
    return [
      {
        kind: "transient",
        reason: "sms_interval",
        input: {
          key: { scope: "messaging.sms_interval", identifier: hash(`interval:${phoneNumber}\n${text}`) },
          rule: { window: "fixed", windowSeconds: config.resendIntervalSeconds, limit: 1 },
        },
      },
      perDay("number", hash(`number:${phoneNumber}`), config.limits.perNumberPerDay),
      perDay("user", userId, config.limits.perUserPerDay),
      perDay("total", "all", config.limits.totalPartsPerDay, parts),
    ];
  }

  const refusalOf = ({ kind, reason }: Limit): SmsGuardResult => ({ allowed: false, kind, reason });

  return {
    async reserve(request) {
      if (!deps.allowedCallingCodes.some((code) => request.phoneNumber.startsWith(`+${code}`))) {
        return { allowed: false, kind: "permanent", reason: "sms_country_not_allowed" };
      }
      if (deps.isFrozen()) return CHECK_FAILED;

      let intervalCounted = false;
      let releaseInterval = async () => {};
      const stop = async (result: SmsGuardResult) => {
        if (intervalCounted) await releaseInterval();
        return result;
      };
      try {
        const limits = limitsOf(request);
        const [interval] = limits;
        releaseInterval = async () => {
          try {
            await deps.clear({ key: interval.input.key });
          } catch {
            // 戻せなくても送信の結果は変えない(同じ文が間隔の間だけ待つ)
            console.warn("[messaging] SMS の間隔の数えを戻せませんでした");
          }
        };
        const read = await Promise.all(limits.map(({ input }) => deps.peek(input)));
        const reached = limits.filter((_, index) => !read[index].allowed);
        // 1 日の上限に届いていれば、待っても無駄なのでそちらを理由にする
        if (reached.length > 0) return refusalOf(reached.find(({ kind }) => kind === "permanent") ?? reached[0]);

        for (const limit of limits) {
          if (!(await deps.consume(limit.input)).allowed) return await stop(refusalOf(limit));
          if (limit === interval) intervalCounted = true;
        }
        return { allowed: true, releaseInterval };
      } catch {
        // 誤りの本体は出さない(DB の誤りは問い合わせの引数を文に含む)
        console.warn("[messaging] SMS の上限を確かめられませんでした");
        return stop(CHECK_FAILED);
      }
    },
  };
}
