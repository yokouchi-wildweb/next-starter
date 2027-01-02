# phoneVerification

## Overview

- SMS 認証(電話番号の認証)。利用者の電話番号を確かめ、認証済みの印を user の列(`phoneNumber`・`phoneVerifiedAt`)に書く core ドメイン
- 表は `phone_verification_codes` の 1 つ。サーバーがコードを作って照合する実装を選んだ時だけ使い、firebase・`none` では読み書きしない
- コードを送って照合するのは口 `phoneVerification`(lib [phoneVerificationBackend](../../../lib/phoneVerificationBackend/README.md)、上流の実装は firebase と twilio)。パスワードとは独立で、番号をログインのアカウントに結ばない
- 業者の側の準備: firebase は [SMS認証（電話番号認証）のセットアップ方法](../../../../docs/setup/SMS認証（電話番号認証）のセットアップ方法.md)、twilio は [Twilio(SMS の送信)](../../../../docs/setup/services/twilio.md)
- 使う時・直す時の決まりは札 .claude/rules/items/domains/phoneVerification.md にある

### 入切

- 使うかどうかは機能 `phoneVerification` の入切だけ(規則 `src/featureGate/rules/phoneVerification.ts`、上流の既定 閉)。開けるのは `pnpm ops features set phoneVerification on`(fork は `src/config/featureGate/switches.config.ts` に書かれる)
- 閉じると: API `/api/phone-verification/**` が 404、表は push で作られず、期限の削除の項目も外れる
- 外の読み手(どれも自分で入切を確かめる): マイページのアカウントの電話番号の行(`AccountDetails`、未認証の出し分け)・`EditPhone`(SMS の手順か SMS なしの入力か)・`PATCH /api/me/phone`(開なら 404)・財布の残高の「SMS 認証が要る」案内(`PhoneVerificationRequired`、閉なら出さず購入の欄を出す)・財布の購入の制限のサーバーでの強制(wallet の `assertWalletPurchaseAllowed`、`requirePhoneVerification` で 403。閉なら 403 で断る)
- 電話番号の画面(`/mypage/account/phone`、規則 `pageMypage` の pathPatterns)を出すかは user の設定 `account.editableItems` に `"phone"` があるか。この機能が開なら SMS の手順、閉なら user の SMS なしの入力(`PATCH /api/me/phone`、未認証で保存。`src/domains/core/user/README.md`)

- 口を使わない(選択表で `none`)リポでは、始めるのも確かめるのも 503 で断り、画面は「電話番号認証が現在利用できません。」を出す。`none` のまま購入に電話の確認を求める(wallet の `purchaseRestriction: "phoneVerified"`)と、未確認の利用者は購入できないままになる

## Usage

- 手順の部品とフックの使い方: `components/PhoneVerification/README.md`

## API

| メソッド・パス | 呼び手 | 処理 |
|---|---|---|
| `POST /api/phone-verification/start` | authenticated | `{ phoneNumber }`(E.164)。宛先の国・回数の上限・番号の重なり(自分は除く)を確かめ、口の `start` の結果をそのまま返す |
| `POST /api/phone-verification/verify` | authenticated | `{ phoneNumber, proof }`。証し(`{ kind: "token", token }` か `{ kind: "code", challengeId, code }`)を口の `confirm` で照らし、番号と認証日時を保存して返す |

- 断り: 400 = 入力の誤り・送れない国の番号・証しが通らない(理由ごとの文)/ 409 = 番号がほかの利用者の物 / 429 = 送る間隔・回数の上限(次に送れるまでの待ち時間を言う。どの上限かは言わない)か、提供元の上限 / 503 = 使えない(`none`、サーバーから送れなかった、サーバーと画面の実装の食い違い)。提供元の障害と設定の不足は隠さず 500

- client: `services/client/phoneVerification.ts` の `startPhoneVerification`・`verifyPhone`(axios)
- 判定: `utils/phoneVerificationGuard.ts` の `isPhoneVerified`・`requirePhoneVerification`(403)・`getPhoneVerificationStatus`
- スキーマ: `entities/phoneVerification.ts` の `PhoneVerificationStartSchema`・`PhoneVerificationSchema`。OTP の桁数・有効期限は `constants/`、失敗の文言は `constants/texts.ts`
- `index.ts` は client でも読める物(定数・スキーマ・判定)

## Extension

### コードを送る前の守りの値

- 既定と型は `config.ts`、変えるのは上書き `src/config/domains/phoneVerification.config.ts`。誤った値(空の国の一覧・`+` つきの国番号・1 未満の上限)は読み込みの時に落ちる

| 鍵 | 既定 | 意味 |
|---|---|---|
| `allowedCallingCodes` | `["81"]` | 送ってよい国番号(`+` なし)。一覧は丸ごと置き換わる。お知らせの SMS(messaging の送信チャンネル `sms`)もこの一覧に従う |
| `resendIntervalSeconds` | 60 | 同じ番号へもう一度送れるまでの秒数 |
| `limits.perNumber` | 24 時間に 5 回 | 同じ番号へ(送る人が違っても合わせて数える) |
| `limits.perUser` | 24 時間に 10 回 | 1 人の利用者が(「使われている番号」の答えも数える) |
| `limits.perIp` | 1 時間に 100 回 | 同じ IP から(「使われている番号」の答えも数える)。IP が分からない時はこの上限だけを飛ばす |

```ts
// 日本と台湾の番号に送る
export default { allowedCallingCodes: ["81", "886"] } satisfies PhoneVerificationOverride;
```

- 1 つの国番号が複数の国を含むことがある(`"1"` = 米国・カナダ・カリブ海の国々)。続く番号まで書けば狭められる
- 国を外しても、確認済みの人の印はそのまま残る

### 自分の業者で SMS を送る

- 送る関数だけを書いて実装を足す(lib [phoneVerificationBackend](../../../lib/phoneVerificationBackend/README.md) の「自分の業者で送る」)。このドメインに書く物は無い

## Internals

### 表 phone_verification_codes

| 列 | 中身 |
|---|---|
| `id` | 続きの id(uuid) |
| `user_id` | 利用者。利用者の行を消すと一緒に消える |
| `number_hash`・`code_hash` | 番号とコードの HMAC(秘密 = `AUTH_JWT_SECRET`)。元の値は残さない |
| `tries_left` | 残りの試せる回数 |
| `expires_at`・`ended_at`・`created_at` | 期限 / 使った・送れなかった・新しいコードに替わった時刻 / 作った時刻 |

- 読み書きは `services/server/codeStore.ts` だけ。口の `bind` に渡し、コードの決まり(桁・期限・回数・順)は lib が持つ
- 期限を過ぎた行は増設点 expiryRules の項目 `plugs/expiryRules/phoneVerificationCodesPrune.ts` が消す(1 日 1 回)
- 機能を開けているリポは、実装が firebase でもデプロイの前に `pnpm db:push` で表を作る。表が無い間は期限の削除 `expiry-prune` がこの項目で止まり、ほかの表の期限の行も消えない
- 秘密を替えると、送ってあるコードは通らなくなる(送り直せば通る)

### 流れ

- フック: `usePhoneVerification`(手順の状態と口の呼び出し)・`usePhoneVerificationModal`(Promise で認証を求める)
  - 画面の側の口 `getPhoneVerificationClientAdapter().bind({ requestCode })` だけを使う。`requestCode` = `/start` を呼ぶ `startPhoneVerification`(どの実装も、コードを送る前に呼ぶ)
  - 送る・再送 = 口の `start`、照らす = 続きの `confirm` で得た証しを `/verify` へ。登録と変更の違いは画面の文だけ
  - 続きは、画面を離れる時・リセット・サーバーが送り直しを受けた時に片づける。サーバーが送り直しを断った時は残り、届いているコードをそのまま打てる。送っている間に画面を離れたら、後から届いた続きもすぐ片づける
  - ログインしているかは自分で確かめない(API の 401 の文が出る)
- 文言: 口の中立な理由 → 文の表は `constants/texts.ts` の 1 つだけで、サーバーの `DomainError` と画面の両方が引く。提供元の誤りの名前はこのドメインに出てこない
  - 画面に出す文は `utils/phoneVerificationMessage.ts` が選ぶ: 自分の API の断り(400 番台・503)= サーバーの文 / 画面の側の口の失敗 = 表の文 / ほか = 操作ごとの代わりの文
- サーバー: `startPhoneVerification`(送る前の守り → 口の `start`)・`verifyPhone`(口の `confirm` → 書き込み → 片づけ)
  - 送る前の守りの順: 番号の形 → 宛先の国 → 上限(`services/server/sendGuards.ts`)→ 番号の重なり。上限は全部を読み、1 つでも断る時は何も数えない。通って番号も空いていれば、間隔・番号・利用者・IP の順に数える
  - 番号が使われている時(409)は利用者と IP の上限だけに数える: 番号が使用中かを何度も調べさせない。番号の上限に数えると、他人の番号を打ち続けてその持ち主の送る回数を使い切れる
  - 同時の要求が先に数えた時は、数える途中で断る(その前に数えた分は残る)。口が送れなかった 1 回も数えたままになる
  - 数え方は rateLimit の固定の窓(最初の 1 回から始まる)、scope は `phoneVerification.interval`・`.number`・`.user`・`.ip`。番号と IP は `AUTH_JWT_SECRET` の HMAC(`services/server/keyedHash.ts`)で残し、元の値を残さない(秘密を替えると数えは始めからになる)
  - 守りの届く範囲: アプリを通る送信。実装 firebase は SMS を画面から Firebase に頼むので、Firebase の側の「SMS を送れる地域」の設定も必ず行う(手順は上のセットアップ方法)。サーバーがコードを作って送る形の実装(twilio)なら、全部の送信がこの守りを通る
  - 証しが示すのは「その番号を持っている」ことだけで、書く相手はいつもセッションの利用者
  - 書き込みが成功しても失敗しても、確かめた番号の `discard` を答えの前に待って呼ぶ(一時のアカウントを残すと、次の確認からは前からある物に見えて消せない)。片づけの失敗は答えを変えない
  - 消してよいかの判断 `isAppAccount` は auth が答える(`@/domains/core/auth/services/server/identity`)
  - 口の誤りの写しは `services/server/portErrors.ts`。提供元の障害は、操作と誤りの名前だけを持つ誤りに替えて投げる(元の文には番号やトークンが入りうる)
- 送り直せる時刻 `resendAt` は、送る間隔の上限が空く時刻を `countSend` が返し、口の `start` に渡す
- 書き込みは user が持つ: `verifyPhone` が user の `updatePhoneVerified`(`@/domains/core/user/services/server/phoneVerification`、重複の確認と base.update で監査を通す)を呼ぶ。番号の形式(受け口の `PhoneNumberSchema`、`formatToE164`・`formatForDisplay`)も user の物で、`+810…` は受けた時に `+81…` にそろう(上限の鍵も同じになる)(札 pv_write_via_user / pv_phone_format)
- reCAPTCHA の置き場(`<Block id="phone-verification-recaptcha" />`)はこのドメインの根の常駐の部品 `plugs/rootMounts/recaptchaSlot.tsx`(根の枠の点 rootMounts、モーダルの外に 1 度だけ。閉じたドメインでは門番が外す。札 pv_recaptcha_slot)

## Verification

- `pnpm test "src/app/(user)/(protected)/mypage/account/phone"`(loader の入切)
- `pnpm test src/domains/core/phoneVerification`(始める・証しを照らすサービスの断りと片づけ、送る前の守り、待ち時間の文、画面に出す文)
- `pnpm test --db src/domains/core/phoneVerification/services/server/codeStore.db.test.ts`(表の条件つきの書き込みと同時の書き込み。DB と表が要る)
- `pnpm test src/lib/phoneVerificationBackend`(口の契約・コードの核・firebase の実装)
- `FEATURE_GATE_CHECK=all pnpm test src/featureGate scripts/structure/proxies`(規則と依存の検査)

## Related

- `components/PhoneVerification/README.md`: 手順の部品とフック
- `src/domains/core/user/README.md`: 電話番号の列と SMS なしの入力
