// src/lib/mediaProbe/server/probeMedia.ts
//
// probe capability のオーケストレータ。
// MediaRef → MediaSource → エンジン解析 → ProbeResult を、エンジン非依存に組み立てる。
// 想定内の失敗（取得不可・非対応・解析失敗・タイムアウト）は throw せず ProbeFailure を返す。

import type { MediaRef, ProbeResult } from "../types";
import type { ProbeEngine } from "./engine/types";
import { ProbeEngineError } from "./engine/types";
import { createMediaSource } from "./mediaSource";
import { getProbeEngine } from "./registry";

export type ProbeOptions = {
  /** 使用するエンジン（実体 or 登録名）。省略時は既定エンジン。 */
  engine?: ProbeEngine | string;
  /** 解析全体のタイムアウト（ms）。既定 20000。ソース解決・プリフェッチ・解析の全体を締め切る。 */
  timeoutMs?: number;
  /** 署名付き URL の有効期限（秒）。既定 120。 */
  signedUrlTtlSec?: number;
  /** 先頭プリフェッチ窓のバイト数。既定 4MB。0 で無効化。 */
  prefetchHeadBytes?: number;
  /** 末尾プリフェッチ窓のバイト数。既定 4MB。0 で無効化。 */
  prefetchTailBytes?: number;
};

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_SIGNED_URL_TTL_SEC = 120;
const DEFAULT_PREFETCH_HEAD_BYTES = 4 * 1024 * 1024; // 4MB
const DEFAULT_PREFETCH_TAIL_BYTES = 4 * 1024 * 1024; // 4MB

class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeoutError";
  }
}

/**
 * 期限付きで実行する。期限が来たら TimeoutError で reject し、同時に signal を abort して
 * 下の処理（fetch・ストリーム）を打ち切る（待つのをやめるだけにしない）。
 */
function withTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  controller: AbortController,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new TimeoutError(`メディア解析がタイムアウトしました (${timeoutMs}ms)`);
      reject(error);
      controller.abort(error);
    }, timeoutMs);
    run(controller.signal).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function toFailure(e: unknown): ProbeResult {
  if (e instanceof TimeoutError) {
    return { ok: false, error: { code: "timeout", message: e.message } };
  }
  if (e instanceof ProbeEngineError) {
    // 応答の文には元の失敗を載せない。原因はここで記録に残す
    if (e.cause !== undefined) console.error(`[mediaProbe] ${e.message}:`, e.cause);
    return { ok: false, error: { code: e.code, message: e.message } };
  }
  console.error("[mediaProbe] メディアの解析に失敗しました:", e);
  return { ok: false, error: { code: "probe_failed", message: "メディアの解析に失敗しました" } };
}

/**
 * ストレージ上のメディアを解析し、ストリーム構成（音声トラックの有無等）を返す。
 *
 * @param ref - 解析対象（storagePath 推奨 / downloadUrl）
 * @param opts - エンジン・タイムアウト・署名 URL 有効期限
 * @returns ProbeResult（ok=false は取得/解析の失敗。事実としての「音声あり」は ok=true）
 */
export async function probeMedia(ref: MediaRef, opts: ProbeOptions = {}): Promise<ProbeResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const signedUrlTtlSec = opts.signedUrlTtlSec ?? DEFAULT_SIGNED_URL_TTL_SEC;
  const prefetch = {
    headBytes: opts.prefetchHeadBytes ?? DEFAULT_PREFETCH_HEAD_BYTES,
    tailBytes: opts.prefetchTailBytes ?? DEFAULT_PREFETCH_TAIL_BYTES,
  };

  const controller = new AbortController();
  try {
    const engine = getProbeEngine(opts.engine);
    // ソース解決（署名URL・メタデータ・プリフェッチ）も含め end-to-end をタイムアウトで締め切る。
    const facts = await withTimeout(
      async (signal) => {
        const source = await createMediaSource(ref, signedUrlTtlSec, prefetch, signal);
        return engine.probe(source);
      },
      timeoutMs,
      controller,
    );
    return { ok: true, ...facts };
  } catch (e) {
    return toFailure(e);
  } finally {
    // 終わった後に残った通信（読み残しのストリーム等）を閉じる
    controller.abort();
  }
}
