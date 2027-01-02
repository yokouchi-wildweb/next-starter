# Twilio(SMS の送信)

使い道は 2 つ。片方だけでも使え、Twilio の 4 つの値は同じ物を使う。

| 使い道 | 出る条件 | 読む所 |
|---|---|---|
| A. 電話番号の確認のコード | 選択表 `backend-selection.json` の `phoneVerification` が `twilio` | 「Twilio の準備」→「A. 電話番号の確認に使う」 |
| B. 大事なお知らせの SMS | messaging の設定 `channels.sms.enabled` が true | 「B. お知らせの SMS を使い始める順」 |

- **電話番号の確認に Firebase を選んだリポも、B を使うなら Twilio の値が要る**。Firebase は確認のコードしか送れない
- **本物の Twilio への送信はまだ 1 度も確かめていない**(偽の応答のテストだけ)。初めて送る時は「確かめ方」を全部行う

## B. お知らせの SMS を使い始める順

1. 「Twilio の準備」を済ませ、4 つの値を入れる
2. 機能 `phoneVerification` を開ける: `pnpm ops features set phoneVerification on` → `pnpm db:push`
   - SMS は**確かめ済みの電話番号だけ**へ送る。機能が閉じていると番号は確かめずに登録されるので、誰にも届かない
   - 確認の実装は firebase でも twilio でもよい(Firebase の手順: [SMS 認証](../SMS認証（電話番号認証）のセットアップ方法.md))
3. 設定 `src/config/domains/messaging.config.ts` で開け、上限の数を見直す
   - 既定の全体の上限は 1 日 500 通分。**利用者の多いリポでは、必須の知らせが止まらない数に上げる**。「費用と上限」を読んで決める

   ```ts
   export default {
     channels: { sms: { enabled: true, limits: { totalPartsPerDay: 2000 } } },
   } satisfies MessagingOverride;
   ```

4. SMS で出すカテゴリーの `channels` に `"sms"` を足す。上流のカテゴリーには 1 つも入っていないので、足すまで SMS は出ない
   - 自分のカテゴリーは、その項目の `channels` に書く
   - 上流のカテゴリーは、隣に上書きを置く。元の送信チャンネルも書く(`channels` は丸ごと替わる)

   ```ts
   // src/domains/core/wallet/plugs/messagingCategories/walletExpired.override.ts
   import type { MessageCategory } from "@/lib/messaging";

   export const override = { channels: ["email", "inApp", "sms"] } satisfies Partial<MessageCategory>;
   ```

   - 同じカテゴリーの中で SMS に出さない連絡は、連絡の定義(上流の連絡は `<名前>.override.ts`)で外す

   ```ts
   channelModes: { sms: "off" }, // on = 必ず送る / off = 送らない / free = 管理者が送る時に選べる(書かない時)
   ```

   - 置いたら `pnpm generate extensions`
5. `pnpm ops setup status` の「SMS 送信」の行が設定済みになるのを見て、「確かめ方」へ進む

### 文の決まり

- 送る文 = `【サービス名】` + 短い本文(無ければ本文)+ 改行 + 行き先の URL。題は入らない。サービス名は `@/business` の短い名前
- 長さの上限は `maxLength`(既定 134 字)。超えると本文だけが「…」で縮み、URL は切らない。本文がほとんど入らない時は送らずに失敗にする
- **文に電話番号を書かない**。日本宛てでは業者の決まりで断られることがある。賭け事・成人向け・貸金の内容も断られる(2026-12 時点の調べ、要確認)
- **宣伝は送れない**。種別 promotion のカテゴリーに `"sms"` を書いても外れ、出荷の検査が直し方を出す
  - 管理者が「お知らせ」として書いた文の中身が宣伝かどうかは、仕組みでは見分けられない。管理者が自由に書けるカテゴリー(`announcement`・`operatorDirect`)に `"sms"` を足すなら、運用で決める

### 費用と上限

- 1 通分 = 70 字まで。超えると 67 字ごとに 1 通分(134 字 = 2 通分)
- 日本宛ては 1 通分およそ 0.089 USD(2026-12 時点の調べ、要確認)。既定の上限 500 通分で、1 日およそ 45 USD が目安

| 設定(`channels.sms`) | 既定 | 当たった時 |
|---|---|---|
| `resendIntervalSeconds` | 同じ番号へ同じ文は 30 秒空ける | 後で自動で送る(必須の連絡は失敗で終わることがある)。文が違えば当たらない |
| `limits.perNumberPerDay` | 1 つの番号へ 10 通 | 送らず失敗 |
| `limits.perUserPerDay` | 1 人へ 10 通 | 送らず失敗 |
| `limits.totalPartsPerDay` | 全体で 500 通分 | 送らず失敗 |

- 1 日 = 最初の 1 通から 24 時間(日付では切らない)。窓の終わりと次の始まりに送信が集まると、短い間に上限の 2 倍近くまで出うる。費用の目安も 2 倍で見ておく
- **一斉の知らせと必須の知らせは、全体の枠を分け合う**。一斉で使い切ると、その後の必須の知らせも送れない。一斉に使うなら、宛先の人数 × 通分より大きい数にする
- 業者に断られた分も 1 日の数に入る
- 送れる国は `src/config/domains/phoneVerification.config.ts` の `allowedCallingCodes`(上流の既定は日本だけ)。電話番号の確認と同じ一覧を使う

### 送れなかった時の見え方と送り直し

- 管理画面の送信一覧(`/admin/messaging`)の送信の詳細に、宛先ごとの「送信エラー」と理由が出る(例「サービス全体の1日のSMSの上限に達したため、送信しませんでした」)。全体の上限に当たった時はサーバーのログにも件数が出る
- 送り直す: 上限なら窓が明けてから(急ぐなら設定の数を上げて)、送信の詳細の「失敗分を再送」
- 上限・鍵の不足・番号の変更で失敗した分は、**自動では送り直されない**。鍵を後から入れた時も「失敗分を再送」を押す
- 「結果不明」は、業者が受け付けたか分からない分。自動では送り直さない。再送に含めると 2 通届くことがある
- 「送信完了」は業者が受け付けたところまで。携帯電話に届いたかは分からない(Twilio の管理画面の記録で見る)

### Twilio 以外の業者で送る

- `src/domains/core/messaging/plugs/messagingChannels/sms/smsSender.replace.ts` に送り手 `smsSender`(型 `MessagingSmsSender` = lib [sms](../../../src/lib/sms/README.md) の `SmsSender` + 業者の名前 `provider`)を作り、1 行スイッチ `smsSender.ts` をそちらへ向ける
- 替わるのは業者へ渡す所だけ。宛先の確かめ・国・間隔・上限・結果の扱いは同じく掛かる
- `provider` を `"twilio"` 以外にすると、準備の一覧に Twilio は出なくなる。自分の業者のセットアップ定義には `need: { messagingChannel: ["sms.<業者>"] }` と書く([lib setup](../../../src/lib/setup/README.md))

## Twilio の準備

### 持ち帰る値

- `TWILIO_ACCOUNT_SID` — 管理画面から写す(how: console)・秘密でない(secret: false)。`AC` で始まる
- `TWILIO_API_KEY_SID` — API キーを作って写す(how: console)・秘密でない(secret: false)。`SK` で始まる
- `TWILIO_API_KEY_SECRET` — API キーを作った時に写す(how: console)・秘密(secret: true)
- `TWILIO_SENDER` — 送信元(how: console)・秘密でない(secret: false)。Twilio の番号(E.164 の形、例 `+15005550006`)か英数字の名前

### 手順

1. https://www.twilio.com でアカウントを作る(人がログインする)。試用の契約のままでは、Twilio で確認済みにした番号にしか送れない。利用者に送る前に支払いを登録して本契約にする
2. 管理画面(https://console.twilio.com)の Account SID を `TWILIO_ACCOUNT_SID` に入れる
3. API キーを作り、SID を `TWILIO_API_KEY_SID`、秘密を `TWILIO_API_KEY_SECRET` に入れる。権限を絞れる種類(Restricted)なら、メッセージを送る権限だけにする。秘密はその場で env に入れる(チャットに出さない)
4. 送信元を決めて `TWILIO_SENDER` に入れる

   | 送信元 | 日本での見え方 |
   |---|---|
   | Twilio の番号 | 海外の番号からの SMS に見える。KDDI では番号の頭に `010` が付く。途中で別の番号に替わることがある |
   | 英数字の名前(例 `MyShop`) | 名前が出る。返信はできない。途中で別の名前に替わることがある |

   - どちらも国際の経路なら事前の登録は要らない。国内の経路は登録が要り、およそ 5 週間かかる(2026-12 時点の調べ、要確認)
5. 管理画面の Messaging の Geo permissions で、送る国だけを許可する。アプリの `src/config/domains/phoneVerification.config.ts` の `allowedCallingCodes` と同じ国にし、国を足す時は両方を変える

### 人にしかできない場面

- login: Twilio のアカウント作成とログイン
- identity: アカウントを作る時の電話番号の確認
- payment: 本契約にする時の支払いの登録

## A. 電話番号の確認に使う

- コードはこのアプリが作って照合し、Twilio は SMS を送るだけ(Messages API。Twilio Verify は使わない)。どの送信もアプリの上限(国・間隔・回数)を通る。お知らせの SMS の上限とは別に数える
- 鍵が無くてもアプリは起動し、画面も開く。コードを送る時だけ未設定の誤り(500)になる

1. 表 `phone_verification_codes` を作る: 機能 `phoneVerification` を開けて(`pnpm ops features set phoneVerification on`)`pnpm db:push`。**実装を選ぶ前に行う**。表が無いとコードを送れない
2. 実装を選ぶ: `pnpm workflow backend-selection set phoneVerification twilio`

- 文の頭のサービス名は `src/config/lib/phoneVerificationBackend.config.ts` の `serviceName`(上流は `@/business` の短い名前)。長い名前は「…」で縮む。文は 1 通分に収まる

## 確かめ方

- `pnpm ops setup status` で 4 つの値が揃っているかを見る
- A: 自分の番号で、電話番号の画面からコードを送る。見る所:
  - SMS が届き、文のサービス名・コード・期限が正しく、1 通で届いている
  - そのコードで確認が通る
- B: 自分の番号を確かめ済みにしたアカウントへ、SMS を足したカテゴリーの連絡を 1 通だけ送る。見る所:
  - 文の【サービス名】・日本語・URL が崩れず、1 通につながって届いている
  - 送信の詳細で、その宛先の SMS が「送信完了」になっている
- どちらも:
  - 送信元の見え方(携帯電話の会社ごとに違う)
  - 管理画面のメッセージの記録の、受け付け・配達の状態と、1 通の料金・通分の数
  - わざと違えた鍵で断られた時、業者の誤りの番号が出る(A = ログの `refused by the provider`、B = 送信の詳細の「エラー番号」)

## 落とし穴

- 届かない時は業者の誤りの番号を見る

  | 番号 | 意味 |
  |---|---|
  | 21211・21614 | 番号の誤り・SMS を受け取れない番号 |
  | 21408 | Geo permissions で許可していない国 |
  | 21610 | 受け取りを止めた番号 |
  | 20003 | 鍵の誤りか、止められたアカウント |
  | 20429・14107 | 送る速さの上限 |

- A でログに `result unknown` が出た時は、Twilio が受け付けたか分からない。画面は次へ進み、届けばそのコードが使える。届かなければ間隔の後に送り直す。アプリは自分では送り直さない(2 通届くのを避ける)
- 日本宛ての文に電話番号を入れると届かないことがある。サービス名にも電話番号や URL を入れない
- 鍵を替えたら、手元の env とホスティング側の環境変数の両方を替える
