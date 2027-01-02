# channels（上流の送信チャンネルの項目）

## Overview

送信チャンネルの点（`extensionPoints.ts` の `messagingChannels`、差す側の `<ドメイン>/plugs/messagingChannels/`）に上流が出す 4 本 email・inApp・line・sms。fork の送信チャンネル（push など）も同じ形で自分のドメインの `plugs/messagingChannels/<名前>.ts` に足す（上流の 4 本はフォルダ `<名前>/index.ts`）。項目の形は src/lib/messaging/README.md「受け口の項目」。

- 送信チャンネルの入切: 項目の `enabled: false` は項目が無い送信チャンネルと同じ（配達は `suppressed` + `channel_off`）。門の機能ではない
- 送信チャンネルは自分の欄を持たない: 中身はレイアウト + 欄の中身（D122）で、管理画面の入力とプレビューはレイアウトの欄の宣言とレイアウトの描き方から
- 届けた物の取り下げ `remove({ dispatchId })`（任意、D89）: 管理の削除が呼ぶ。持つ送信チャンネル = 消せる送信チャンネル（削除の見込みの `removable`）。上流は inApp だけ（お知らせの行・共有の行を消し、送信の画像を外す。何度呼んでも同じ）。email・line・sms は持たない（送った物は残る）。fork の送信チャンネルも消せるなら持つ
- レイアウトの描き方の宣言（D124、`MessageChannelRendering`。描き方の 3 段は `../messagingLayouts/README.md`）: email = 汎用の描き方 `renderGeneric`（欄の型とブロックを宣言の順に lib/mail の部品で、全部の型、`email/genericView.tsx`）と要約から（題・画像・本文・行き先のボタン）/ inApp = 要約から（お知らせの行の中身 `{ title, body, image?, link? }`）/ line = 要約から（`shortBody ?? body` と行き先の URL）/ sms = 要約から（下の sms）。fork の送信チャンネルも描けるものを宣言する（汎用か `summaryRenderable: true` + `renderFromSummary`）
- 宣伝を送れない送信チャンネルは `refusesPromotion: true` を持つ（上流は sms だけ）: 宣伝のカテゴリーの `channels` に書いても外れ（`services/server/lists.ts` の 1 か所）、外す前に書かれた配達も理由 `promotion_refused` で止まる。書いた誤りは `messageRegistry.test.ts` が出す
- 表示名は項目の `label`（inApp = お知らせ）。選択肢を持たない所は `constants/channelLabels.ts` の `MESSAGE_CHANNEL_LABELS`（同じ値、テストで照合）

## Internals

### email（email/）

- 宛先 = `users.email`（削除済みを除く）。描いた html を `lib/mail` の `send()` へ渡す（描くのは宛先ごとに 1 回、冪等の鍵 = 配達の id）。`MailSendError` の分類（transient / permanent / unknown）をそのまま結果にし、ほかの例外は unknown
- 描き方（D124）: 送る口は描かずに組んだ中身 `MessageLayoutContent`（題・レイアウト・段・メールの欄だけの中身・要約）を渡す（`rendersAtSend: true`: 宛先ごとの停止のリンクを入れて描くため）。メールの項目が段に従って宛先ごとに描く: `layout` = レイアウトのメールの描き方（受け口の一覧 `layoutEmails`、`{ values, summary, theme, recipient? }`、本文だけ。`recipient` = 受信者の表示名 `{ displayName }`、send の 1 回で利用者 id をまとめて 1 度引き、引けなければその回は送らず transient `recipient_lookup_failed`）/ `channel` = 汎用（`genericView.tsx` の `GenericEmailView`、レイアウトの email の欄を宣言の順に）/ `summary` = 要約から（`SummaryEmailView`）。3 つとも本文だけを描き、メールの項目が全メール共通の枠 `MailFrame` に包む（D236: 頭 = `header()` の事業のロゴとサービス名、末尾 = 共通設定の末尾の文 + 配信停止のリンク、下見の文 = 要約の短い本文）。
- 共通設定（D237）: `mailSettings()`（差出人の名前・返信先・全メール共通の末尾の文、空 = 使わない）を send の 1 回・プレビューの 1 回で 1 度読む。差出人の名前・返信先は lib/mail `send()` の `fromName`・`replyTo` へ（空なら渡さず lib/mail の既定）、読めなければその回は送らず transient `settings_read_failed`。上流の項目は setting のキー `mailFromName`・`mailReplyTo`・`mailFooterText`（`messaging/plugs/settingFields`、設定の画面には出さない）を読む。setting の読みのメモの間、他の実例は保存の前の値で送ることがある。件名 = 中身の題。中身の形が違う・レイアウトや描き方が無い = 送らず permanent（`render_failed`）
- 連絡ごとの描き方は持たない（前の形の連絡ごとの view はやめた、背景は `../../Internals.md`）。見た目を替えるのはレイアウトの描き方の 1 行スイッチの `.replace`（`../messagingLayouts/README.md`）。vars は渡さない（差し込み済みの欄の中身だけ）
- 描画結果に React の「クライアントで描き直す」印（`<!--$!-->`・`$RX`）があれば送らず permanent（`render_fallback`、`fallback.ts`。部品が描画中に投げても `@react-email/render` はほぼ空のメールを返すため）
- 配信停止: ヘッダ（`List-Unsubscribe`・`List-Unsubscribe-Post`）はワンクリックの URL、枠の末尾のリンクは門 `messagingPreferences` が開なら好みのページ（`preferencesPageUrl`）、閉なら確認のページ（`unsubscribePageUrlOf`、../../services/server/unsubscribe/README.md）
- 色は `@/lib/mail` の `MAIL_THEME_COLORS`（生成物 `src/lib/mail/generated/themeColors.ts`）

### inApp（inApp/）

- お知らせ = `message_inbox_items`。宛先 = 利用者の id。選んだ宛先・グループ宛て・中身が受信者に依る送信は受信者ごとの行（同じ送信 × 利用者の行があれば書かない）
- 全員・ロール宛てで中身が受信者に依る鍵（`recipientName`・`recipientEmail`・enrichers の鍵など）を使わない送信は、cron の展開が送信に 1 行の共有の行を書く（../../services/server/sweep/README.md）
- 行 = 要約の列（`title` = 題・`body` = 短い本文か本文・`image`・`link` = 行き先の URL）+ レイアウトの鍵・版・お知らせの欄の中身（`layout`・`layout_version`・`values`、D121）。送る口は描かずに `MessageLayoutContent` + `layoutVersion` を渡す（`rendersAtSend: true`）。詳細の画面がレイアウトのお知らせの描き方で描く
- 行は記録ではなく届けた中身: 記録の段・required に依らずレイアウト・欄の中身を残す（D120）。秘密の値は空の字で差し込む（D130、送る口の `buildRowContent`）
- 画像（要約の列と欄の中身の中の `storage://`）は書く前に送信へ結ぶ（`bindImages`、../../services/server/inbox/README.md）。間引きのある連絡の行は送る口の取引の中で書く（形 `inAppItemRow`）

### line（line/）

- 既定は**切**（`config.ts` の `channels.line.enabled`。開ける fork は `src/config/domains/messaging.config.ts` に `channels: { line: { enabled: true } }`、LINE の Messaging API の env、LINE の提供元の項目の設定(lib line)と設定 `connections` の `line.notify` も要る）
- 宛先 = 通知の許可(用途 `notify`、`plugs/connectionUses/notify.ts`)が生きている LINE の身元の subject(auth の公開の読み口 `listNotifyRecipients` に lib line の `lineConnectionProvider` を渡す)。友だちでないと分かっている宛先(許可の提供元の状態 `friend: false`)は外し、分からない宛先は送る(届かなければ連絡の停止に記録)。友だちの状態の種は用途の項目の `granted`(つなぐ時に LINE が返した状態)、後の変化は auth の `lineFriendStatus`(webhook)。好みのページのつなぐ入口 `connectHref` = auth の `connectionStartUrl("line", { redirectAfter: <好みのページ> })`(LINE の開いた用途を 1 回の許可で全部頼む、notify が開いていれば `bot_prompt`)。届かない人 `unreachable` = 友だちでないと分かっている利用者、案内先 `href` = lib line の `friendAddUrl`(公式アカウントの友だち追加の URL、未設定なら案内の文だけ)
- `lib/line` の push（テキスト）に `X-Line-Retry-Key`（`lineRetryKey(冪等の鍵)`、宛先ごとに違い送り直しで同じ。受付済みの 409 = 成功）。`LineApiError` の `retryable` で分ける（429・5xx・応答なし → transient / ほかの 4xx → permanent / それ以外の例外 → unknown）。LINE が鍵を覚えるのは 24 時間で、`transientRetry` はその内に収まる

### sms（sms/）

- 既定は**切**（`channels.sms.enabled`）。開ける順・費用・上限・送れない時の見方 → [Twilio の手順](../../../../../../docs/setup/services/twilio.md)
- 宛先 = `users` の確かめ済みの番号（`phone_verified_at` があり、削除済みでない。E.164 に揃える）。端末の帳簿は使わない。送る直前に同じ引き方でもう 1 度引き、番号が替わっていれば permanent、読めなければ送らず transient。番号を直に渡した送信（利用者なし）は送らない
- 文（`smsText.ts`）= `【サービス名】` + `shortBody ?? body` + 改行 + 行き先の URL。`maxLength` に入るよう本文だけを縮め、URL は切らない。入らない文は `sms_text_too_long` で送らない
- 守り（`smsGuards.ts`）: 国（電話の確認の設定 `allowedCallingCodes`）→ 間隔（番号 + 文）→ 1 日の上限（番号・利用者・全体の通分）。数えは rateLimit の固定の窓で、先に全部を読んでから数える。数えを読めない時と書き込みの凍結中は送らない（transient）。番号と文は秘密つきの hash だけを鍵にする
- 結果の写し: accepted → sent（業者が受け付けた、まで）/ unknown → unknown（自動で送り直さない）/ refused → 番号の誤り・業者の番号（code）のある断りは permanent、速さの上限・つながらないは transient。鍵が無い = permanent（数えを使わない）
- 理由は固定の語（`sms_…`、英小文字と `_`）と業者の番号だけで、番号・本文・元の例外は残さない。語の文は `constants/deliveryErrors.ts`（`deliveryErrorText`）
- 好みの表で番号の無い人に出す案内 = `connectHref`（電話番号の画面。機能 `phoneVerification` と項目 phone が開いている時だけ）と `connectTexts`
- 差替点 `smsSender`（CHANGE_TYPES 1）: 1 行スイッチ `smsSender.ts` → `smsSender.default.ts`（lib sms の Twilio）。fork は `smsSender.replace.ts` に `MessagingSmsSender`（`SmsSender` + `provider`）を作って向ける。確かめ・守り・結果の写しは `createSmsChannel.ts` が持つので替えても掛かる

## Verification

- `pnpm test src/domains/core/messaging/channels`（`email.test.tsx` / `inApp.test.ts` / `line.test.ts`）
- `pnpm test src/domains/core/messaging/plugs/messagingChannels/sms`（偽の送り手と偽の数え。本物の業者への送信はまだ確かめていない）
