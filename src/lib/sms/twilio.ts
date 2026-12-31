// src/lib/sms/twilio.ts
// Twilio の Messages API で 1 通送る。同じ要求を見分ける鍵が Twilio に無いので、答えが分からない時も送り直さない。
// ログは書かず、誤りにも結果にも鍵・番号・本文・元の誤りを入れない(何を記録するかは呼び手が決める)

import { smsConfig, type TwilioSmsConfig } from "./config";
import { SmsNotConfiguredError } from "./errors";
import type { SmsMessage, SmsOutcome, SmsSender } from "./types";

const API_BASE = "https://api.twilio.com/2010-04-01";
/** 呼び出し全体(本文を読み終えるまで)の上限。fetch の接続の上限(10 秒)より長くし、つながらなかった事を見分ける */
const TIMEOUT_MS = 15_000;
/** ValidityPeriod に使える秒数 */
const VALIDITY = { min: 1, max: 36_000 };

const INVALID_NUMBER_CODES = new Set([21211, 21614]);
const RATE_LIMITED_CODES = new Set([20429, 14107]);

/** 設定の欄 → 値を埋める env の名前(src/config/lib/sms.config.ts の字面と同じ) */
const ENV_OF: Record<keyof TwilioSmsConfig, string> = {
  accountSid: "TWILIO_ACCOUNT_SID",
  apiKeySid: "TWILIO_API_KEY_SID",
  apiKeySecret: "TWILIO_API_KEY_SECRET",
  sender: "TWILIO_SENDER",
};
const KEYS = Object.keys(ENV_OF) as (keyof TwilioSmsConfig)[];

export type TwilioSmsSenderOptions = {
  /** 鍵の読み方(既定 = 設定。テストが渡す) */
  config?: TwilioSmsConfig;
  timeoutMs?: number;
};

export function createTwilioSmsSender({ config = smsConfig.twilio, timeoutMs = TIMEOUT_MS }: TwilioSmsSenderOptions = {}): SmsSender {
  const read = (key: keyof TwilioSmsConfig) => config[key]()?.trim() ?? "";
  const missingNames = () => KEYS.filter((key) => read(key) === "").map((key) => ENV_OF[key]);

  return {
    isConfigured() {
      const missing = missingNames();
      return missing.length === 0 ? { configured: true } : { configured: false, missing };
    },

    async send({ to, body, validForSeconds }: SmsMessage): Promise<SmsOutcome> {
      const missing = missingNames();
      if (missing.length > 0) throw new SmsNotConfiguredError("twilio", missing);

      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), timeoutMs);
      try {
        const response = await fetch(`${API_BASE}/Accounts/${encodeURIComponent(read("accountSid"))}/Messages.json`, {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${read("apiKeySid")}:${read("apiKeySecret")}`).toString("base64")}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            To: to,
            From: read("sender"),
            Body: body,
            ValidityPeriod: String(Math.min(VALIDITY.max, Math.max(VALIDITY.min, Math.floor(validForSeconds)))),
          }).toString(),
          // 307 / 308 を追うと同じ文をもう一度送る
          redirect: "manual",
          cache: "no-store",
          signal: abort.signal,
        });
        return toOutcome(response.status, await readBody(response));
      } catch (error) {
        if (abort.signal.aborted) return { outcome: "unknown", reason: "timeout" };
        if (neverConnected(error)) return { outcome: "refused", reason: "unavailable", code: null };
        return { outcome: "unknown", reason: "connectionLost" };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

type TwilioBody = { sid?: unknown; code?: unknown };

/** 本文が切れた・遅れた・JSON でない時は空。受け付けたかは状態コードだけで決まる */
async function readBody(response: Response): Promise<TwilioBody> {
  try {
    const body: unknown = await response.json();
    return typeof body === "object" && body !== null ? body : {};
  } catch {
    return {};
  }
}

function toOutcome(status: number, body: TwilioBody): SmsOutcome {
  if (status >= 200 && status < 300) return { outcome: "accepted", messageId: typeof body.sid === "string" ? body.sid : null };
  const code = typeof body.code === "number" ? body.code : null;
  if (status >= 500 && code === null) return { outcome: "unknown", reason: "serverError" };
  if (status === 429 || (code !== null && RATE_LIMITED_CODES.has(code))) return { outcome: "refused", reason: "rateLimited", code };
  if (code !== null && INVALID_NUMBER_CODES.has(code)) return { outcome: "refused", reason: "invalidNumber", code };
  return { outcome: "refused", reason: "unavailable", code };
}

/** つながる前に止まったと分かる誤り */
const CONNECT_ERROR_CODES = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);

/** 接続が 1 度も開かなかったか。fetch は元の誤りを cause に入れ、住所が複数ある時は AggregateError にまとめる */
function neverConnected(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : null;
  if (cause instanceof AggregateError && cause.errors.length > 0) return cause.errors.every(isConnectFailure);
  return isConnectFailure(cause);
}

function isConnectFailure(error: unknown): boolean {
  const { code, syscall } = (error ?? {}) as { code?: unknown; syscall?: unknown };
  return syscall === "connect" || (typeof code === "string" && CONNECT_ERROR_CODES.has(code));
}
