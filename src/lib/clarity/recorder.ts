// src/lib/clarity/recorder.ts
//
// Clarity の script の読み込みと、止める・再開する(client だけ)。
// stop と start は Clarity の公開のソースに在る命令で、公式の API の頁には無い。
// 同意の命令(consentv2 の拒否)は使わない: cookie 無しで録画を続ける動きなので、止める事にならない

import type { WebTrackerStartOptions, WebTrackingPage } from "@/lib/webTracking/points";

import { clarityConfig } from "./config";

type ClarityWindow = Window & { clarity?: ((...args: unknown[]) => void) & { q?: unknown[] } };

/**
 * Clarity は画面の移動を見つけると自分で止まり、250 ミリ秒後に自分で始め直す。
 * その途中で止めても始め直されるので、少し後にもう 1 回止める
 */
const STOP_AGAIN_MS = 600;

let again: ReturnType<typeof setTimeout> | undefined;

const win = () => window as ClarityWindow;

/**
 * 業者の script は、自分の設定を clarity("start", 設定) で渡してくる。その設定の drop(値を伏せる引数の名前)に鍵の名前を足す。
 * Clarity はアプリの中の移動を自分で先に見つけ、こちらが止めるより前に新しい URL を送るので、止めるだけでは足りない。
 * 再開の start は設定を持たないので触らない(最初の設定が残る)。管理画面で伏せた名前が drop で来ても、消さずに足す
 */
function withDrop(args: unknown[], names: readonly string[]): unknown[] {
  const [command, config, ...rest] = args;
  if (command !== "start" || typeof config !== "object" || config === null) return args;
  const { drop } = config as { drop?: unknown };
  return [command, { ...config, drop: [...new Set([...(Array.isArray(drop) ? drop : []), ...names])] }, ...rest];
}

export function startRecording(_page: WebTrackingPage, { secretParams }: WebTrackerStartOptions): void {
  const w = win();
  w.clarity =
    w.clarity ??
    function (...args: unknown[]) {
      (w.clarity!.q = w.clarity!.q ?? []).push(withDrop(args, secretParams));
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
