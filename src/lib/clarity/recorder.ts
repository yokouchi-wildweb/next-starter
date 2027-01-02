// src/lib/clarity/recorder.ts
//
// Clarity の script の読み込みと、止める・再開する(client だけ)。
// stop と start は Clarity の公開のソースに在る命令で、公式の API の頁には無い。
// 同意の命令(consentv2 の拒否)は使わない: cookie 無しで録画を続ける動きなので、止める事にならない

import { clarityConfig } from "./config";

type ClarityWindow = Window & { clarity?: ((...args: unknown[]) => void) & { q?: unknown[] } };

/**
 * Clarity は画面の移動を見つけると自分で止まり、250 ミリ秒後に自分で始め直す。
 * その途中で止めても始め直されるので、少し後にもう 1 回止める
 */
const STOP_AGAIN_MS = 600;

let again: ReturnType<typeof setTimeout> | undefined;

const win = () => window as ClarityWindow;

export function startRecording(): void {
  const w = win();
  w.clarity =
    w.clarity ??
    function (...args: unknown[]) {
      (w.clarity!.q = w.clarity!.q ?? []).push(args);
    };
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.clarity.ms/tag/${encodeURIComponent(clarityConfig.projectId)}`;
  document.head.appendChild(script);
}

export function stopRecording(): void {
  win().clarity?.("stop");
  clearTimeout(again);
  again = setTimeout(() => win().clarity?.("stop"), STOP_AGAIN_MS);
}

export function resumeRecording(): void {
  clearTimeout(again);
  win().clarity?.("start");
}
