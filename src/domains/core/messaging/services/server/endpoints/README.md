# endpoints（端末の帳簿）

## Overview

利用者 × 送信チャンネル × 宛先（プッシュの購読トークン・電話番号など）の帳簿 `message_endpoints`。読むのは自前の宛先の引き方（`resolveAddresses`）を持たない送信チャンネルの項目（送る口が送れる行から宛先を引き、送る直前にもう一度確かめる → ../sendMessage/README.md「宛先の引き方」）。

- 受け付ける送信チャンネル: 送信チャンネルの受け口に項目があり、`enabled` で、`resolveAddresses` を持たない送信チャンネルだけ。**上流の email・inApp・line・sms は自前の引き方なので受け付けない（上流だけでは登録できる送信チャンネルが 0 で、どれも 400）**。push などを fork が足すと登録できる
- 通知の許可・Service Worker・ネイティブの SDK は fork が持つ（ここは宛先を受けて残すだけ）

## API

- `/api/me/messaging/endpoints`（`createMeRoute`、門なし = 常に開）
  - `GET` 本人の一覧 / `POST` `{ channel, address, kind?, metadata? }`（`keys?` も。本人の同じ宛先は更新し、入切は変えない = **切の端末は登録し直しても切のまま**。他人が登録した宛先は、送信チャンネルの宣言があれば付け替え、無ければ 409 → 下の「付け替え」）/ `DELETE ?id=`（他人の id・uuid の形でない id は 404）
  - 返す DTO: `id`・`channel`・`kind`・`addressHint`（宛先の末尾 6 文字）・`isActive`・`lastUsedAt`・`createdAt`。宛先の全体・`metadata`・購読の鍵は返さない
  - 汎用の形: `address` 2048 文字まで、`kind` 32 文字まで、`metadata` は平らな値で 2KB まで（秘密は入れない）、`keys` は文字の値だけで 8 個・1 つ 512 文字まで
- 送信チャンネルごとの宛先の形: 送信チャンネルの項目が `endpoint: { address: <zod> }` を宣言すると登録の口がそれで検査し（誤りは 400）、変換の後の値を残す。例（fork の SMS）: `endpoint: { address: z.string().transform((v) => v.replace(/-/g, "")).pipe(z.string().regex(/^\+[1-9]\d{6,14}$/)) }`
- 宛先の種類ごとの宣言: 1 つの送信チャンネルが形の違う宛先を受けるなら `endpoint: { kinds: { <kind>: { address, keys?, transfer? } } }`。登録に `kind` が必須になり、宣言に無い `kind` は 400。種類を分けないなら `{ address, keys?, transfer? }` をそのまま書く（`kind` は任意の印）。例（fork のプッシュ = ブラウザの購読とアプリのトークン）:

  ```ts
  endpoint: {
    kinds: {
      web: { address: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }), transfer: true },
      app: { address: z.string(), transfer: true },
    },
  }
  ```
- 購読の鍵 `keys`（zod）: 宣言した宛先だけが受け、その時は必須。宣言が無いのに送る・宣言があるのに無い・形が違うは 400（誤りの文に値を出さない）
- 付け替え `transfer: true`（同じ端末に別の人がログインした時）: 宣言した宛先だけ。残してある行と届いた登録の `kind` と鍵が全部一致した時だけ付け替え、違えば 409（鍵の無い種類を名乗って、鍵の要る行を付け替えられない）
  - 鍵の無い宣言は宛先を知っているだけで付け替わる → 他人が知りえない宛先（端末のトークン）だけで使う。電話番号では使わない
- client `services/client/endpointClient.ts`、hook `useMessageEndpoints()`（`{ endpoints, isLoaded, register, remove, … }`）

## Internals

- 登録の時刻 `registered_at`: 登録・登録し直し・付け替えのたびに今になる（`created_at` は今の持ち主の最初の登録）
- 付け替えた行: id だけ同じで、前の人の `metadata`・使った時刻・切の印・登録の時刻は残らない（新しい登録と同じ中身で書き替える）。UPDATE は前の持ち主の `user_id` を条件に持つ
- 同時の登録: 読んでから書くまでに行が増えた・持ち主が替わった時は、読み直して 1 回だけやり直す。それでも重なれば 409
- 書き込みの失敗は値を持たない誤りに替えて投げる（drizzle の誤りの文は SQL の引数 = 鍵と宛先を含み、サーバーの記録に出るため）
- 行が消える時: 本人の削除・退会・送信の返事で宛先の失効が分かった時（送る口が消す）・登録し直されないまま設定 `retention.endpointDays`（既定 270 日）を過ぎた時（期限削除の項目 `plugs/expiryRules/messageEndpointsStale.ts`、1 日 1 回）
  - 登録し直さない作りの宛先（電話番号など）を帳簿に置く送信チャンネルは、この日数で消える → 日数を延ばす
- パスワードの変更・利用停止など（セッションの失効）の後は、登録し直すまでその人の端末へ送らない（行は残る。送る口が `registered_at` を失効の境目と比べる）
- 最後に使った時刻: 送る口が送れた宛先の `last_used_at` を送信チャンネルごとに 1 回の UPDATE で記録（送れなかった宛先は記録しない。記録の失敗は警告だけ）
- 退会: user の後片付けの項目 `plugs/userLifecycle/messagingEndpoints.ts`（節目 cleanup）（required、失敗したら退会ごと戻す）が本人の行を全部消す

## Verification

- `pnpm test src/domains/core/messaging/services/server/endpoints`
