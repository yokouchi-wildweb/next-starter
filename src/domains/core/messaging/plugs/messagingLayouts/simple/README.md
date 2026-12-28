# simple（上流のレイアウト「シンプル」）

## Overview

上流の基本の形（D119・D241）: 件名・画像・見出し・本文・ボタン・項目と値の表。管理者がテンプレートで選べ（`adminSelectable: true`）、上流の連絡もこの形を使う。欄名は汎用で、連絡ごとの欄は作らず本文に書く（D238）。送る画面・テンプレートの編集の最初のレイアウト（config の `initialLayout` の既定）。ブロックを並べるリッチな形は `notice`。受け口の仕組みは `../README.md`、型と語彙は `src/lib/messaging/README.md`「レイアウト」。

## Usage

- 欄: `subject`（1行テキスト、メールを送る時だけ必須 `requiredFor: ["email"]`）・`image`（画像、任意）・`heading`（見出し、任意、空なら件名を見出しにする。上流の連絡は見出しを空にせず件名と同じ文字を書く（D244）。読み替えは管理者が見出しを空にした時と fork の定義のために残す）・`body`（段落、必須）・`details`（項目と値の表 `[{ key, value }]`、任意、値の空の行は出さない = `visibleDetails`）・`button`（ボタン `{ label, url }`、任意）。任意の欄の空（画像の空文字・文言も URL も空のボタン）は「無い」= 描かない。ボタンの片方だけ空は誤り（D128）
- 版 2（D241）: ボタンの欄の鍵を `link` → `button` に変えた。版 1 で保存した中身（テンプレート・送信・テキストの編集・受け取り箱）は `revisions` で読み替える
- 要約: 題 = 件名（無ければ見出し、それも無ければ本文の最初の行を 40 文字 + …、`summaryTitle`）/ 本文 = 本文 / 画像 = 画像 / 行き先 = ボタン
- メール（`email.tsx` → `SimpleEmail`）: 見出し（空なら件名）→ 画像 → 本文（改行はそのまま）→ 表 → ボタン（押せない時の URL は `MailButton` がボタンの下に出す）。値の無い欄は描かない。本文だけ（頭・末尾・停止のリンクは全メール共通の枠）
- お知らせ（`inApp.tsx` → `SimpleInApp`、client）: 画像 → 見出し（件名と違う時だけ）→ 本文 → 表 → ボタン（件名は受け取り箱の画面の見出し）

## Extension

- 見た目だけを替える: `SimpleEmail.tsx` / `SimpleInApp.tsx` は 1 行スイッチ（既定 `*.default.tsx`）。fork は隣に `SimpleEmail.replace.tsx` / `SimpleInApp.replace.tsx` を置き、スイッチを向け替える（同じ export と props）
- 全メールの枠（色・頭・末尾・配信停止のリンク）は `src/lib/mail/frame/MailFrame.tsx` のスイッチで一度に替える（この描き方は本文だけ、D236）

## Verification

- `pnpm test src/domains/core/messaging/plugs/messagingLayouts/simple/simple.test.tsx`（宣言の欄・要約の題・件名はメールを送る時だけ必須・表の空の行・メールの描く順・版 1 の読み替え）。描き方の確かめは管理画面のテンプレートのプレビュー
