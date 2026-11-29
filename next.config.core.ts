// next.config.core.ts
// Next の設定の Tier1 の本体(core)。各リポの素の next.config.ts(型 5 self)がこれを読み、足す・包む・外す。ここは Tier1 だけが書く

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NextConfig } from "next";

import { getAppEnv } from "./src/lib/appEnv";
import { readForkIdentity } from "@/lib/forkOwnership/node.mjs";

// ビルドごとに一意なID（デプロイ検知用）
const buildId = crypto.randomUUID();

// 門番の全開スイッチ FEATURE_GATE_OPEN を本番のビルドで効かせてよいか(Tier1 = fork_id が next-starter のときだけ)。
// 実行時には .claude/rules/project.md を読めないので build 時に計算して inline する(fork の build では fork の project.md から "false")。
// env の inline が勝つので Vercel の環境変数では上書きできない。読み手: src/featureGate/openSwitch.ts
export const featureGateTier1 = String(readForkIdentity(__dirname).isTier1);

// 画像最適化 (next/image) の有効化スイッチ。
// IMAGE_OPTIMIZATION=enabled のときだけ Next/Vercel の画像最適化（リサイズ・WebP変換・srcset）を有効にする。
// Vercel では画像最適化が従量課金のため、既定は無効（従来挙動）とし、プロジェクトごとの明示オプトインにしている。
// 効果が及ぶのは next/image を使う表示のみで、raw <img> は影響を受けない。
const imageOptimizationEnabled = process.env.IMAGE_OPTIMIZATION === "enabled";

// next/image で外部画像を扱うための許可リスト。
// 自プロジェクトの Firebase Storage バケットのパスに限定する
// （ホスト全体を許可すると、第三者のファイル最適化に自プロジェクトの課金枠を使われる踏み台になるため）。
type ImageRemotePatterns = NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]>;

const firebaseStorageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
const legacyStorageRemotePatterns: ImageRemotePatterns = firebaseStorageBucket
  ? [
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
        pathname: `/v0/b/${firebaseStorageBucket}/o/**`,
      },
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
        pathname: `/${firebaseStorageBucket}/**`,
      },
    ]
  : [];

// 新しい公開バケット（storage://pub の ref の配信先。src/lib/storage/README.md「表示」）。
// 旧バケットと同じく base のパス配下に限定する。非公開バケットは /api/storage/ 経由で常に unoptimized のため載せない。
// base が未設定・不正な URL なら追加しない（起動は止めない）。
function publicStorageRemotePatterns(): ImageRemotePatterns {
  const raw = process.env.NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL?.trim();
  if (!raw) return [];
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return [];
  }
  if (url.protocol !== "https:") return [];
  const basePath = url.pathname.replace(/\/+$/, "");
  return [
    {
      protocol: "https",
      hostname: url.hostname,
      ...(url.port ? { port: url.port } : {}),
      pathname: `${basePath}/**`,
    },
  ];
}

// 上流の置き場の許可(pnpm check next-config が、各リポの解いた設定にこれが全部残っているかを見る)
export const imageRemotePatterns: ImageRemotePatterns = [
  ...legacyStorageRemotePatterns,
  ...publicStorageRemotePatterns(),
];

// ビルドの分身の数(D370・D371)。ビルド機(Vercel・CI)は 1 本に固める(機械を読まない: Vercel Hobby の build 機は 2 vCPU・8 GB)。
// 手元の機械は min(CPU 数 - 1, メモリの半分 ÷ 分身 1 本のメモリ)、少なくとも 1 本(メモリは容器の上限 cgroup が小さければそちら)
export const isBuildMachine = Boolean(process.env.VERCEL || process.env.CI);

/**
 * 分身 1 本ごとに見込むメモリ(バイト)。量り方: 分身 1 本・2 コア(taskset -c 0,1)・CI=1 で pnpm run build 全体を .next を消してから回し、
 * プロセスの木の PSS の山を 0.5 秒ごとに足して取った値を 0.5 GB 単位で切り上げた物(指令 109、2026-11-29: 4337 MB → 4.5 GB)。
 * 依存やページの数が大きく変わったら同じ形で量り直す
 */
export const BUILD_WORKER_BYTES = 4.5 * 1024 ** 3;

/** 容器のメモリの上限(cgroup v2 の memory.max か v1 の memory.limit_in_bytes)。無い・上限なし = null */
function containerMemoryLimit(): number | null {
  for (const file of ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]) {
    try {
      const value = Number(fs.readFileSync(file, "utf8").trim());
      if (Number.isFinite(value) && value > 0) return value;
    } catch {
      // 無い(cgroup の無い環境・別の版)
    }
  }
  return null;
}

/** 手元の機械の分身の数: min(CPU 数 - 1, floor(メモリの半分 / BUILD_WORKER_BYTES))、少なくとも 1 */
export function localBuildWorkers(cpus = os.availableParallelism(), totalmem = os.totalmem(), limit = containerMemoryLimit()): number {
  const memory = limit !== null && limit < totalmem ? limit : totalmem;
  return Math.max(1, Math.min(cpus - 1, Math.floor((memory * 0.5) / BUILD_WORKER_BYTES)));
}

export const buildWorkers = isBuildMachine ? 1 : localBuildWorkers();

/** @type {import('next').NextConfig} */
const nextConfig: NextConfig = {
  // AI エージェントの下の next dev(16.3 以降)が、追跡中の AGENTS.md に nextjs-agent-rules の塊を書き足すのを止める。
  // エージェントへの案内の中身は CLAUDE.md の側で持つ(AGENTS.md はそこへの入口だけ)。false なら既にある塊も next dev が消す
  agentRules: false,
  // Cache Components(静的な殻 + 実行時の中身の流し込み)を有効にする。両モードで同じ挙動の直しは区切り cc-prep で済み
  // (API と cron の入口の connection()・root layout は request を読まない・セッションは promise・segment config の 5 つの名なし)。
  // root layout の Suspense(fallback null)が Provider と URL を読む葉を殻から外す。fork はこの区間を取り込む時に build の検査を通す。
  // partialPrefetching: リンクごとの先読みでなく、経路ごとに 1 つの殻(App Shell)を先読みする。全体で true(セグメントごとの
  // prefetch = 'partial' は使わない)。URL のデータ(params・searchParams)は移動の後に流れる。ログイン中のセッションの部分は
  // 穴(セッションの読みは印がある時 connection() を待つ: auth の getSessionUser)。Next の次の大きな版で true が唯一の動きになる
  cacheComponents: true,
  partialPrefetching: true,
  // ビルドのメモリ(D370・D371): Vercel Hobby の build 機(2 vCPU・8 GB)に余裕を持って収める。fork は自分の next.config.ts を変えなくてよい。
  // 量った値: 指令 109 の RESOLUTION(2 コアのビルド機の形と、手元の自動の値)。research build-weight Q1: 分身 31 本 8.6〜11 GB
  // 文書 node_modules/next/dist/docs/01-app/02-guides/memory-usage.md のほかの手: webpack の物(webpackMemoryOptimizations・
  // build worker・cache)は Turbopack のビルドに効かない、preloadEntriesOnStart は起動の時(ビルドでない)、依存を減らすのは設定でない、
  // 型の検査を外す(typescript.ignoreBuildErrors)は使わない: ビルドは /sluice を通らないデプロイの最後の守り
  //
  // 本番のソースマップを作らない(文書「Disable source maps」): ブラウザ・サーバー・事前描画の 3 つ。
  // 要る fork(エラーの追跡など)は自分の next.config.ts で戻す
  productionBrowserSourceMaps: false,
  enablePrerenderSourceMaps: false,
  experimental: {
    // ビルドの作業の分身の数(上の buildWorkers: ビルド機は 1、手元は CPU とメモリから)。既定は os.cpus() - 1 で、大きな機械ほど重い。
    // 型 config-shared.d.ts にある experimental の鍵で、メモリの文書には書かれていない(効き目は量った値)
    cpus: buildWorkers,
    serverSourceMaps: false,
    // ビルド機では Turbopack のビルドの cache(.next/cache/turbopack)を書かない(文書 turbopackFileSystemCache.md、16.3 から既定で書く):
    // 書き込みが型の検査と重なり山になる(指令 109)。出力は変わらない(次のビルドが温まった所から始まらないだけ)。手元は書く(作り直しが速い)
    turbopackFileSystemCacheForBuild: !isBuildMachine,
  },
  generateBuildId: () => buildId,
  env: {
    NEXT_BUILD_ID: buildId,
    // 段階(@/lib/appEnv)。正規化した値(無い・知らない値 = production)をビルドに埋め込み、client でも同じ答えにする
    APP_ENV: getAppEnv(),
    FEATURE_GATE_TIER1: featureGateTier1,
  },
  serverExternalPackages: ["firebase-admin", "mediainfo.js"],
  // mediaProbe（@/lib/mediaProbe）が使う mediainfo.js の WASM をサーバーレス関数バンドルへ
  // 明示同梱する。実行時パス構築（Turbopack 回避）にしているため nft の静的検出が効かず、
  // この明示指定が無いと本番（Vercel）で MediaInfoModule.wasm が ENOENT になる。
  // ※ probeMedia を API ルート以外（SSR ページ / Server Action 等）から呼ぶフォークは、
  //   その route キーを追加すること。pnpm のネスト構造に対応するためバージョンはワイルドカード。
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/.pnpm/mediainfo.js@*/node_modules/mediainfo.js/dist/MediaInfoModule.wasm",
      "./node_modules/mediainfo.js/dist/MediaInfoModule.wasm",
    ],
  },
  images: {
    unoptimized: !imageOptimizationEnabled,
    remotePatterns: imageRemotePatterns,
  },
  turbopack: {
    resolveAlias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  webpack: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      "@": path.resolve(__dirname, "src"),
    };

    return config;
  },
  async rewrites() {
    // Firebase Auth handler をプロキシ。project id が未設定(Firebase を使わない・未設定の env)の時は作らない
    // (作ると "https://undefined.web.app" = 他人のサイトへ /__/* を流す)。検査は代わりの id で形を確かめる(scripts/structure/next-config)
    const firebaseProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    return {
      fallback: firebaseProjectId
        ? [{ source: "/__/:path*", destination: `https://${firebaseProjectId}.web.app/__/:path*` }]
        : [],
    };
  },
};


export default nextConfig;
