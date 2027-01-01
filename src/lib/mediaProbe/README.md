# mediaProbe

## Overview

- サーバーサイドのメディア解析（probe）。ストレージ上のメディア（動画・音声）をサーバー側で解析し、ストリーム構成を返すドメイン非依存の汎用 capability。主目的は「音声トラックの有無」の確実な判定
- クライアント側の検出は標準 API が無くブラウザ依存で安全性を保証できないため、配信物の安全性に関わる検証はこの層（サーバー）で行う
- 使う時・直す時の決まりは札 .claude/rules/items/lib/mediaProbe.md にある
- 閉じた lib: 入口 `@/lib/mediaProbe`(結果の型と形の判定 `hasAudioTrack` / `isSilentVideo` など。client でも server でも読める)と `@/lib/mediaProbe/server`(解析 `probeMedia`・エンジンの登録・`ProbeEngine` の型。server-only、読み込んだ時に既定エンジンを登録する)。読む lib は storage だけ

### 責務の境界

- **この lib は「事実」だけを返す**: `hasAudioTrack` / `hasVideoTrack` / コンテナ / 尺 / コーデック等。
- **用途別ルールは消費側（ドメイン）の責務**: 「背景動画は音声なし」「BGM は音声あり」等の
  ポリシー判定・拒否（409 等）・孤児削除は呼び出し側で行う。

これにより特定用途に縛られず、どのフォークでも再利用できる。

## Usage

### サーバーで解析する

```ts
import { isSilentVideo } from "@/lib/mediaProbe";
import { probeMedia } from "@/lib/mediaProbe/server";

// 管理下のファイル（storage:// の ref）: 呼び出し元が用途の read で認可し、短期 URL を authorizedUrl で渡す
// （lib は ref を解決しない。lib/mediaProbe は features を import しないため）
const result = await probeMedia({ authorizedUrl: signedUrl });
// 旧バケットのファイル: storagePath（内部で短命の署名付き URL を払い出す）か downloadUrl
const legacy = await probeMedia({ storagePath: "uploads/xxx.mp4" });

if (!result.ok) {
  // result.error.code: "fetch_failed" | "unsupported_container" | "probe_failed" | "timeout"
  // → 消費側で 4xx/5xx へマップ。error.message は画面に出せる日本語の文（元の失敗はサーバーの記録にだけ出す）
} else {
  result.hasAudioTrack; // ★ 主目的
  result.container;      // "mp4" | "webm" | "mp3" ...
  result.video;          // { codec, width, height, fps } | null
  result.audio;          // { codec, channels, sampleRate } | null
}
```

### ドメインの create ラッパーでの消費イメージ

```ts
const probe = await probeMedia({ authorizedUrl }); // 用途の read で認可した短期 URL
if (!probe.ok) throw new DomainError(probe.error.message, { status: 422 });
// 背景動画: 無音動画のみ許可
if (!isSilentVideo(probe)) throw new DomainError("音声トラックを含む動画は使用できません。", { status: 409 });
```

## API

### 内部 API（任意・admin 限定）

`POST /api/media/probe` body: `{ ref }`・`{ storagePath }`・`{ downloadUrl }` のどれか。
別ランタイム/クライアントからの事前検証用。失敗コードを HTTP ステータスへマップして返す。

- `ref`（storage://。`downloadUrl` に ref を入れても同じ）: priv は用途の read を、その管理者で `storageObjectService.resolveRead(id, { use: "probe" })` が判定する。admin でも read 規則が許さない用途（チャット添付など）は 404（暗黙の通過なし）。pub は公開 URL
- `storagePath`: 旧バケット内のパスだけ。pub / priv の保存先と重なるパスは 400
- `downloadUrl`: 自分の旧バケットの URL は旧バケットの位置で署名、それ以外はそのまま Range 取得

### 対応範囲・上限

- コンテナ: mp4 / mov / webm / mkv / mp3 / wav / ogg / aac / flac 等（mediainfo が網羅）。
- タイムアウト: 既定 20s（`ProbeOptions.timeoutMs`）。ソース解決・プリフェッチ・解析の end-to-end を締め切る。
- 署名 URL 有効期限: 既定 120s（`ProbeOptions.signedUrlTtlSec`）。
- プリフェッチ窓: 先頭/末尾 各既定 4MB（`ProbeOptions.prefetchHeadBytes` / `prefetchTailBytes`）。
- 尺の上限判定は返り値の `durationSec` を使って**消費側**で行う（ポリシー）。

## Extension

### エンジンの追加・差し替え

```ts
import { registerProbeEngine, setDefaultProbeEngine } from "@/lib/mediaProbe/server";

registerProbeEngine(myFfprobeEngine);   // 例: より詳細な情報が必要なフォーク
setDefaultProbeEngine("ffprobe");
```

- ffprobe バイナリ / 外部メディア処理サービスも `ProbeEngine` として足せる（ffprobe は Vercel への native バイナリ同梱を確かめてから）

## Internals

### エンジン差し替えの形

「中をどう覗くか」を `ProbeEngine` インターフェースで抽象化し、契約（`ProbeFacts`）を
変えずに実装を入れ替えられる。

```
probeMedia()                       … 消費側はこれだけ呼ぶ
  ├─ createMediaSource()           … 署名 URL + Range 取得（フル DL しない）
  └─ ProbeEngine.probe()
        └─ mediainfoEngine (WASM)  … 既定。npm 追加のみ・Vercel 同梱リスクなし・広コンテナ対応
```

### 既定エンジン（mediainfo.js / WASM）

- native バイナリ同梱が不要で、サーバーレス（Vercel）でも移植性が高い。
- `next.config.ts` の `serverExternalPackages` に `"mediainfo.js"` を登録済み
  （実行時に node_modules の WASM をロードするため）。

### WASM の解決とバンドル同梱（dev と本番の両対応）

`.wasm` の扱いは dev（Turbopack）と本番（Vercel / @vercel/nft）で要件が相反するため、
両方を満たすよう次の 2 段構えにしている。

1. **Turbopack 回避（dev）**: `mediainfoEngine.ts` は `req.resolve("...MediaInfoModule.wasm")`
   のような `.wasm` 文字列リテラルを持たない。リテラルがあると Turbopack が WASM ローダーを
   自動生成して `Module not found: 'a'` で落ちるため、`package.json` からディレクトリを辿り
   `.wasm` パスは実行時に `path.join` で組み立てる。
2. **バンドル同梱（本番）**: 上記により nft の静的検出が効かないので、`next.config.ts` の
   `outputFileTracingIncludes` で `MediaInfoModule.wasm` を明示同梱する。これが無いと本番で
   `ENOENT: ... MediaInfoModule.wasm` になる。

- `outputFileTracingIncludes` の既定のキーは `"/api/**"`

### 取得方式（head+tail プリフェッチ）

フルダウンロードしない。呼び出し元が渡した認可済み URL、または旧バケットの path を短命の署名付き URL に
変換したものに対し、HTTP Range で「目次（ftyp/moov 等）」付近のみ取得する。サイズはメタデータ
（不能時は `bytes=0-0` の Content-Range。本体は読まずに捨てる）から得る。
旧バケットの位置は `@/lib/storage/server`（`legacyLocationOfPath` / `parseLegacyStorageUrl` と StoragePort）で解決し、
pub / priv の保存先と重なる位置は扱わない。

コンテナのメタデータは先頭・末尾に集中するため、`createMediaSource` は生成時に
**先頭窓・末尾窓を並列 Range 2 本でメモリへプリフェッチ**する。`readChunk` は要求区間が
窓内ならメモリから即返し、窓外のときだけ追加 Range フェッチへフォールバックする。

- これにより mediainfo.js の seek 駆動ループ（非 faststart MP4 で moov を末尾から拾う等）が
  発生させる**多数の直列往復**を、**定数回の並列往復**へ収束させる。
- プリフェッチは best-effort。失敗・サイズ不明時はバッファ無しで従来のチャンク取得へ劣化する。
- 窓サイズは `ProbeOptions.prefetchHeadBytes` / `prefetchTailBytes`（各既定 4MB、0 で無効化）。
- Range 非対応プロキシ等で `200`（全件）が返ったとき: 全体が要求した長さに収まる小さなファイルなら、要求オフセットへスライスして返す。それより大きい全体は読み込みを中止して `fetch_failed`（大容量の全体をメモリに読まない）。
- Next のサーバー内の fetch: Next は `globalThis.fetch` を差し替え、signal の無い GET の応答を tee して片方を保持する（`next/dist/server/lib/dedupe-fetch.js`）
  - 保持側は閉じられないので、もう片方の `body.cancel()` / `reader.cancel()` は解決しない
  - そのため mediaSource の fetch には signal を渡し（tee されない）、本体の cancel は待たない
  - signal は probeMedia の期限と連動し、期限で通信・ストリームを打ち切る（`createMediaSource` / `fetchRangeRaw` の省略可の `signal`）
  - 残る例外: 開発時のページ描画中（server action を含む）に Range を無視した `200` が返ると、Next の HMR キャッシュの経路（`patch-fetch.js` の createCachedDynamicResponse）が tee して片方を全部読むため、本体がメモリに読まれ得る（止まらない。期限の abort で切れる。本番・route handler は該当しない）

### WASM インスタンスの再利用

WASM（約 2.5MB）の compile+instantiate はコールド時に秒単位を要するため、`MediaInfo`
インスタンスを**上限付きプール**（既定 `MAX_INSTANCES=4`）で再利用する。`analyzeData` は
同時並行実行できない（内部 `isAnalyzing` 排他）ため、プールが同時解析数を上限に制限しつつ
並行性も確保する。メモリは `MAX_INSTANCES × WASM` に有界。異常終了したインスタンスは
プールへ戻さず破棄し、健全なプールを維持する。

## Related

- `src/lib/seamlessVideo/probe/`: **変換後 fmp4 フラグメント**の検証用 ISO BMFF パーサ。
  入力（変換前の任意アップロード）も目的（用途別検証）も異なる別物
- `src/lib/storage/`: ストレージ参照の解決元（旧バケットの位置と署名）。管理下の ref の認可は呼び出し元（`/api/media/probe` は storageObjectService）。
