# alert（上流のレイアウト「セキュリティの警告」）

## Overview

アカウントのロックなどの警告のレイアウト（D122・D123）。定義連絡だけが使い、管理者はテンプレートで選べない（`adminSelectable: false`）。受け口の仕組みは `../README.md`、型と語彙は `src/lib/messaging/README.md`「レイアウト」。auth のセキュリティの知らせ（`accountLocked`・`loginAdded`・`passwordChanged`・`emailChanged`）が使う。

## Usage

- 欄: `subject`（件名、メールを送る時だけ必須 `requiredFor: ["email"]`）・`preheader`（プレビューの文）・`heading`（見出し、必須）・`explanation`（説明、必須）・`details`（ラベルと値 `[{ key, value }]`。値が空の行は出さない）・`notYou`（心当たりがない場合）・`ifYou`（心当たりがある場合）・`footer`（末尾の注意書き）。心当たりの 2 つは最初の行を太字、残りを 1 行ずつ次の行に描く（2 行目から先の「ラベル: 」で値が空の行 = 埋め込みが空のお問い合わせ先などは描かない）
- 要約: 題 = 件名（無ければ本文の最初の行を 40 文字 + …、`summaryTitle`）/ 本文 = 説明 / 短い本文 = プレビューの文
- メール（`email.tsx` → `AlertEmail`）: 前の auth の accountLocked の描き方と同じ並び: 見出し → 説明 → 情報の箱（`details`）→ 心当たりがない場合 → ある場合 → 末尾の注意書き。値の無い欄は描かない。本文だけ（頭・末尾・停止のリンクは全メール共通の枠）
- お知らせ（`inApp.tsx` → `AlertInApp`、client）: 説明・ラベルと値・心当たりの段落（件名は受け取り箱の画面の見出し）

## Extension

- 見た目だけを替える: `AlertEmail.tsx` / `AlertInApp.tsx` は 1 行スイッチ（既定 `*.default.tsx`）。fork は隣に `AlertEmail.replace.tsx` / `AlertInApp.replace.tsx` を置き、スイッチを向け替える（同じ export と props）
- 全メールの枠（色・頭・末尾・配信停止のリンク）は `src/lib/mail/frame/MailFrame.tsx` のスイッチで一度に替える（この描き方は本文だけ、D236）

## Verification

- `pnpm test src/domains/core/messaging/plugs/messagingLayouts/alert/alert.test.tsx`（宣言・要約・メールの部品の並び・心当たりの段落の行・お知らせ・生成の一覧）
