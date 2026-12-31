# Twilio(SMS の送信)

## 仕組み

- 電話番号の確認の口(選ぶ点 `phoneVerification`)の実装の 1 つ。根の選択表 `backend-selection.json` の `phoneVerification` を `twilio` にした時に使われ、セットアップ定義もその時に出る(上流の版は `firebase`)
- コードはこのアプリが作って照合し、Twilio は SMS を送るだけ(Messages API。Twilio Verify は使わない)。どの送信もアプリの上限(国・間隔・回数)を通る
- 送るのは lib `src/lib/sms`。結果の扱い(受け付けた・分からない・断られた)は [README](../../../src/lib/sms/README.md)
- 鍵が無くてもアプリは起動し、画面も開く。コードを送る時だけ未設定の誤り(500)になる
- **本物の Twilio への送信はまだ 1 度も確かめていない**(偽の応答のテストだけ)。初めて送る時は「確かめ方」を全部行う
- 料金: 日本宛ては 1 通およそ 0.089 USD(2026-12 時点の調べ、要確認)。文は 1 通の長さ(日本語 70 字)に収まる

## 持ち帰る値

- `TWILIO_ACCOUNT_SID` — 管理画面から写す(how: console)・秘密でない(secret: false)。`AC` で始まる
- `TWILIO_API_KEY_SID` — API キーを作って写す(how: console)・秘密でない(secret: false)。`SK` で始まる
- `TWILIO_API_KEY_SECRET` — API キーを作った時に写す(how: console)・秘密(secret: true)
- `TWILIO_SENDER` — 送信元(how: console)・秘密でない(secret: false)。Twilio の番号(E.164 の形、例 `+15005550006`)か英数字の名前

## 手順

1. https://www.twilio.com でアカウントを作る(人がログインする)。試用の契約のままでは、Twilio で確認済みにした番号にしか送れない。利用者に送る前に支払いを登録して本契約にする
2. 管理画面(https://console.twilio.com)の Account SID を `TWILIO_ACCOUNT_SID` に入れる
3. API キーを作り、SID を `TWILIO_API_KEY_SID`、秘密を `TWILIO_API_KEY_SECRET` に入れる。権限を絞れる種類(Restricted)なら、メッセージを送る権限だけにする。秘密はその場で env に入れる(チャットに出さない)
4. 送信元を決めて `TWILIO_SENDER` に入れる

   | 送信元 | 日本での見え方 |
   |---|---|
   | Twilio の番号 | 海外の番号からの SMS に見える。KDDI では番号の頭に `010` が付く。途中で別の番号に替わることがある |
   | 英数字の名前(例 `MyShop`) | 名前が出る。返信はできない。途中で別の名前に替わることがある |

   - どちらも国際の経路なら事前の登録は要らない。国内の経路は登録が要り、およそ 5 週間かかる(2026-12 時点の調べ、要確認)
5. 管理画面の Messaging の Geo permissions で、送る国だけを許可する。アプリの `src/config/domains/phoneVerification.config.ts` の `allowedCallingCodes`(上流の既定は日本だけ)と同じ国にし、国を足す時は両方を変える
6. 表 `phone_verification_codes` を作る: 機能 `phoneVerification` を開けて(`pnpm ops features set phoneVerification on`)`pnpm db:push`。**実装を選ぶ前に行う**。表が無いとコードを送れない
7. 実装を選ぶ: `pnpm workflow backend-selection set phoneVerification twilio`

- 文の頭のサービス名は `src/config/lib/phoneVerificationBackend.config.ts` の `serviceName`(上流は `@/business` の短い名前)。長い名前は「…」で縮む

## 人にしかできない場面

- login: Twilio のアカウント作成とログイン
- identity: アカウントを作る時の電話番号の確認
- payment: 本契約にする時の支払いの登録

## 確かめ方

- `pnpm ops setup status` で 4 つの値が揃っているかを見る
- 自分の番号で、電話番号の画面からコードを送る。見る所:
  - SMS が届き、文のサービス名・コード・期限が正しく、1 通で届いている
  - 送信元の見え方(携帯電話の会社ごとに違う)
  - そのコードで確認が通る
- 管理画面のメッセージの記録で、受け付けと配達の状態を見る
- 許可していない国の番号や、わざと違えた鍵で断られた時、ログに業者の誤りの番号が出る(`refused by the provider`)

## 落とし穴

- 届かない時: ログの `refused by the provider` の `code` を見る

  | code | 意味 |
  |---|---|
  | 21211・21614 | 番号の誤り・SMS を受け取れない番号 |
  | 21408 | Geo permissions で許可していない国 |
  | 21610 | 受け取りを止めた番号 |
  | 20003 | 鍵の誤りか、止められたアカウント |
  | 20429・14107 | 送る速さの上限 |

- ログに `result unknown` が出た時は、Twilio が受け付けたか分からない。画面は次へ進み、届けばそのコードが使える。届かなければ間隔の後に送り直す。アプリは自分では送り直さない(2 通届くのを避ける)
- 日本宛ての文に電話番号を入れると届かないことがある。サービス名に電話番号や URL を入れない
- 鍵を替えたら、手元の env とホスティング側の環境変数の両方を替える
