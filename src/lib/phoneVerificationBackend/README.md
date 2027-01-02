# phoneVerificationBackend — 電話番号の確認の口

## Overview

- 電話番号の確認の口(鍵 `phoneVerification`)の持ち主。口の単位は「コードを送り、照合し、確かめた番号を返す」まで。選ぶ点を 2 つ持つ
  - `phoneVerification`(サーバーの側): 始める `start`・証しを照らす `confirm`
  - `phoneVerificationClient`(画面の側): コードを送って続きを返す `start`・コードから証しを得る `confirm`
  - 同じ口の点なので、選択表の `phoneVerification` 1 つが両方の点で同じ名前の実装を選ぶ。使わないリポは `none` を選べる
- パスワードの持ち方(口 `auth`)とは独立: どちらも相手の選択を求めない。番号をログインのアカウントに結ばず、電話の証しをログインの資格にしない
- 送る側で 2 つの形があり、同じ型と契約に収まる
  - 提供元が送って照合する(`firebase`): `start` は `{ kind: "client" }`、証しは `{ kind: "token" }`
  - サーバーがコードを作って照合し、送信だけを業者に頼む: `start` は `{ kind: "sent" }`、証しは `{ kind: "code" }`。コードを作る・照らす核と、送る関数から実装を作る道具をこの lib が持つ(下の「自分の業者で送る」)。上流の `twilio` と、テスト用の fake がこの形
- 利用者の表への書き込み・番号の重なり・回数の上限・宛先の国・文言は呼び手のドメインが持つ。この lib は `@/domains`・lib `authBackend` を読まず、値は自分の設定(`@lib-config/phoneVerificationBackend`)だけから受ける
- 使う時の決まりは札 .claude/rules/items/lib/phoneVerificationBackend.md にある

## Usage

### 画面

```ts
import { getPhoneVerificationClientAdapter, PhoneVerificationRejectedError } from "@/lib/phoneVerificationBackend/client";

// requestCode = サーバーの start を呼ぶ操作(ドメインの services/client が作る)。結果をそのまま返す
const phone = getPhoneVerificationClientAdapter().bind({ requestCode: (phoneNumber) => requestPhoneCode({ phoneNumber }) });

const challenge = await phone.start({ phoneNumber, container: "recaptcha", onChallengeExpired: () => { /* 送り直しを促す */ } });
try {
  const proof = await challenge.confirm(code);
  await submitPhoneProof({ phoneNumber, proof }); // サーバーの confirm へ
} catch (error) {
  if (error instanceof PhoneVerificationRejectedError && error.reason === "invalid") {
    // コードの誤り: 同じ challenge で打ち直せる
  }
  // PhoneVerificationFailedError の network も、同じ challenge で試し直せる
}
challenge.clear();
```

- 画面を離れる時(unmount)は必ず `clear()` を呼ぶ。コードの誤り・通信の失敗の後は、もう一度試すために提供元の部品を残しているので、呼ばないと残り続ける。`start` を待っている間に離れた時は、返ってきた続きにすぐ `clear()` を呼ぶ
- 送り直す時は、前の続きを `clear()` してから `start` を呼ぶ
- コードの誤りは、提供元が照合する形では画面の `confirm`、サーバーが照合する形ではサーバーの `confirm` で分かる。呼び手は両方を同じ「打ち直し」に扱う

### サーバー

```ts
import { getPhoneVerificationAdapter } from "@/lib/phoneVerificationBackend/server";

// store = サーバーが照合するコードの置き場(PhoneCodeStore)。ドメイン phoneVerification の services/server/codeStore.ts が表の上に作る
const backend = getPhoneVerificationAdapter().bind(store);

// 始める(回数の上限・宛先の国は呼び手が先に見る)。resendAt = 呼び手の送る間隔で、もう一度送れるようになる時刻
const started = await backend.start({ userId, phoneNumber, ip, resendAt }); // そのまま画面へ返す

// 確かめる
const confirmed = await backend.confirm({ userId, phoneNumber, proof });
try {
  await savePhoneNumber(userId, confirmed.phoneNumber); // 呼び手の書き込み
} finally {
  // 書けても書けなくても、提供元に出来た一時のアカウントを片づける(投げない)
  await confirmed.discard({ isAppAccount: async (accountId) => isUserIdOrIdentity(accountId) });
}
```

### 実装を選ぶ

- 選択表 `backend-selection.json` の `phoneVerification`(両方の点に効く)。書くのは `pnpm workflow backend-selection set phoneVerification <firebase | twilio | none>` だけ。鍵が無いリポは `fill` が `firebase` を書く(compat fixed)
- `none` を選ぶと、どの操作も `BackendNoneSelectedError` を投げる(写さなければ API では 501。画面の側は `bind` が投げる)

### テストで fake を入れる

```ts
import { createFakePhoneVerification, createMemoryPhoneCodeStore } from "@/lib/phoneVerificationBackend/node";
import { setPhoneVerificationAdapterOverride } from "@/lib/phoneVerificationBackend/server";
import { setPhoneVerificationClientAdapterOverride } from "@/lib/phoneVerificationBackend/client";

const fake = createFakePhoneVerification();
setPhoneVerificationAdapterOverride(fake.server);
setPhoneVerificationClientAdapterOverride(fake.client);
const code = fake.receivedCode("+819012345678"); // その番号に最後に届いたコード
// 口だけを試す時の置き場: fake.server.bind(createMemoryPhoneCodeStore())
// …
setPhoneVerificationAdapterOverride(null); // 既定に戻す
setPhoneVerificationClientAdapterOverride(null);
```

### 契約テスト

```ts
import { phoneVerificationContract } from "@/lib/phoneVerificationBackend/node";

// サーバーと画面の実装を組で渡す。receivedCode = 偽の SDK・偽の送信の受け皿から、届いたコードを読む
const report = await phoneVerificationContract.run({ isConfigured: () => ({ configured: true }), server, client, receivedCode });
// report.results = [{ name, status: "pass" | "fail" | "skipped", reason? }]
```

## API

### サーバーの点 phoneVerification

- `PhoneVerificationAdapter` = `BackendAdapter & { bind(store) }`。`bind` が操作 `PhoneVerificationOperations` を得るただ 1 つの道
  - `start({ userId, phoneNumber, ip, resendAt })` → `{ kind: "client" }`(画面の SDK が送る)| `{ kind: "sent", challengeId, expiresAt, resendAt }`(送った。時刻は ISO 文字列で、JSON のまま画面へ返せる)
  - `confirm({ userId, phoneNumber, proof })` → `ConfirmedPhone` = `{ phoneNumber, discard({ isAppAccount }) }`
- `PhoneVerificationProof` = `{ kind: "token", token }` | `{ kind: "code", challengeId, code }`
- `PhoneCodeStore` = サーバーが照合するコードの置き場。`firebase` はどの操作も呼ばない
  - `digest(value)`: サーバーの秘密を使う鍵つきの hash(いつも同じ長さの文字列)
  - `create(record)`・`find(id)`・`end(id, now)`・`endOlder({ userId, createdAt }, now)`
  - `takeTry(id, now)`: 生きていて回数が残る時だけ 1 回分を取り、残りを返す(取れなければ null)。`use(id, now)`: 生きている時だけ終わらせ、終わらせた呼び出しだけが true。どちらも条件つきの 1 文の書き込みで行う
- `phoneNumber` はどこでも E.164 の形(`+81…`)、`ip` は分からなければ null
- `discard`: 呼び手が書き込みを終えた後に、成功でも失敗でも呼ぶ。`isAppAccount(accountId)` は、そのアカウントがアプリの利用者の物か(`users.id` と同じか、身元の行があるか)を答える。投げず、何度呼んでもよい。一時のアカウントを作らない実装では何もしない

### 画面の側の点 phoneVerificationClient

- `PhoneVerificationClientAdapter` = `BackendAdapter & { bind({ requestCode }) }`。`bind` が操作を得るただ 1 つの道
- `start({ phoneNumber, container, onChallengeExpired? })` → `PhoneVerificationChallenge` = `{ confirm(code) → PhoneVerificationProof, clear() }`
  - どの実装も先に `requestCode(phoneNumber)` を呼ぶ。投げた誤りはそのまま出て、コードは送らない
  - `container` = 提供元の人の確認(reCAPTCHA)を置く要素か、その id。使わない実装は無視する

### 誤り

- `PhoneVerificationRejectedError`(`reason`): `invalid` = 誤ったコード・壊れた証し・電話以外の手段 / `expired` = 期限切れ・終わった続き(送り直す)/ `mismatch` = 別の番号・別の利用者の証し / `exhausted` = 試せる回数を使い切った(正しいコードでも通らない。送り直す)
- `PhoneVerificationRateLimitedError`(`retryAt: Date | null`): 回数の上限。null = 提供元が時刻を教えない
- `PhoneVerificationFailedError`(`reason`): 送る・確かめる操作の失敗。画面の側と、サーバーから送る形の `start`(`invalidNumber` か `unavailable`)が投げる。`invalidNumber` = 番号の形 / `humanCheckFailed` = 人の確認が通らない / `unavailable` = 使えない(許されていない・設定が無い・SDK を読めない・知らない誤り)/ `network` = 通信の失敗
- `PhoneVerificationUnsupportedError`(`implementation`・`operation`): 選んだ実装が扱わない証し・始め方
- 提供元の元の誤りは `cause`(サーバーから送る形では付けない。業者の誤りの文に番号やコードが入りうる)。画面の側の失敗は上の 4 つの型のどれかになる(`requestCode` が投げた誤りだけはそのまま)。サーバーの側は、未設定(`FirebaseNotConfiguredError`・`SmsNotConfiguredError`)と、firebase の通信の障害をそのまま投げる

### 実装

| 実装 | 形 | 課金 | env |
| --- | --- | --- | --- |
| firebase | 提供元が送って照合 | usage(sms) | サーバー: MY_SERVICE_ACCOUNT_KEY / 画面: NEXT_PUBLIC_FIREBASE_API_KEY・AUTH_DOMAIN・PROJECT_ID・STORAGE_BUCKET・MESSAGING_SENDER_ID・APP_ID |
| twilio | サーバーがコードを作って照合し、lib [sms](../sms/README.md) の Twilio で送る | usage(sms) | サーバー: TWILIO_ACCOUNT_SID・TWILIO_API_KEY_SID・TWILIO_API_KEY_SECRET・TWILIO_SENDER / 画面: なし |

### 送る関数から実装を作る道具(入口 `@/lib/phoneVerificationBackend`)

- `createCodeSenderAdapter({ implementation, isConfigured, deliver })` → サーバーの側の実装
  - `deliver({ phoneNumber, code, expiresAt })`: 業者が受け付けたら返り、受け付けなければ投げる
- `createCodeSenderClientAdapter({ implementation })` → 画面の側の実装
- `phoneCodeText(code)` → SMS の文。`【<サービス名>】認証コード: 123456(改行)5分間有効です。他の人に教えないでください。`
  - サービス名は設定 `serviceName`。どの名前でも全体を 70 字(1 通)に収め、長い名前だけを「…」で縮める(今の文なら 32 字まで)。空なら【】ごと出さない
- `PHONE_CODE_LENGTH`(6)・`PHONE_CODE_TTL_SECONDS`(300)・`PHONE_CODE_MAX_TRIES`(5)と、`deliver` が投げる誤り `PhoneVerificationRateLimitedError`・`PhoneVerificationFailedError`

## Extension

### 送る文のサービス名

- 設定 `src/config/lib/phoneVerificationBackend.config.ts` の `serviceName`。上流は `@/business` の `serviceNameShort` を写す。電話番号や URL の入った名前にしない(そのまま文に出る)

### 自分の業者で送る

書くのは送る関数だけ。コードを作る・残す・照らす・終わらせるのは道具がする。

```ts
// <自分の lib>/plugs/phoneVerification/mySms.ts
import type { BackendDeclaration } from "@/lib/backends";
import { createCodeSenderAdapter, phoneCodeText, PhoneVerificationRateLimitedError } from "@/lib/phoneVerificationBackend";

export const declaration = {
  provides: ["phoneVerification.start", "phoneVerification.confirm"],
  requires: [],
  billing: [{ kind: "usage", unit: "sms" }],
  env: { required: ["MY_SMS_KEY"] },
  about: "コードの作成と照合はアプリ、送信は mySms。mySms との契約が要る", // 選ぶ人へ向けた説明(backend-selection show が出す)
} as const satisfies BackendDeclaration;

export const adapter = createCodeSenderAdapter({
  implementation: "mySms",
  isConfigured: () => (process.env.MY_SMS_KEY ? { configured: true } : { configured: false, missing: ["MY_SMS_KEY"] }),
  async deliver({ phoneNumber, code }) {
    const result = await sendMySms(phoneNumber, phoneCodeText(code)); // 上流と同じ文(1 通に収まる)
    if (result.unclear) return; // 受け付けたか分からない: 返る(下の説明)
    if (result.limited) throw new PhoneVerificationRateLimitedError(null);
    if (!result.accepted) throw new Error("mySms refused"); // 名前の無い誤りは unavailable(503)
  },
});

// <自分の lib>/plugs/phoneVerificationClient/mySms.ts(declaration は env.required を空にし、about を書かない。型は BackendSideDeclaration)
export const adapter = createCodeSenderClientAdapter({ implementation: "mySms" });
```

- `deliver` は、業者の答えを待ってから返す。待つ時間の上限も `deliver` が持つ
- 結果が分からない時(時間切れ・途中の切断)は、投げずに返る。SMS は届くことが多く、投げるとそのコードが終わって、届いても使えない。届かなければ利用者が間隔の後に送り直せる
  - 投げるのは、はっきり断られた時と、つながらなかったと分かる時だけ。業者に同じ要求を見分ける鍵が無ければ、自分で送り直さない
- `deliver` の中で番号・コードをログに書かない
- 選ぶ前に、表 `phone_verification_codes` を `pnpm db:push` で作る(ドメイン phoneVerification の README)

### ほかの形の実装を足す

- 実装を足す: 自分の lib の `plugs/phoneVerification/<名前>.ts` と `plugs/phoneVerificationClient/<名前>.ts` に、同じ名前で字面の `export const declaration`(選ぶ人へ向けた説明 `about` は `phoneVerification` の側だけ)と `export const adapter` を置き、`pnpm workflow backend-selection set phoneVerification <名前>` で選ぶ
- 組を `phoneVerificationContract` に流す
- 扱わない種類の証しと、サーバーの `start` の合わない結果は `PhoneVerificationUnsupportedError`
- 画面の側の項目は、読んだだけでブラウザの SDK を読まない(起動時の知らせが `./server` から読む)

## Internals

### サーバーがコードを照合する形(codeCore.ts)

- `start`: 記録する → 送る → 受け付けられたら、同じ利用者のそれより前のコードを終える
  - 送れなければ新しい方だけを終える。前に届いたコードは期限まで使える
  - 終えるのは「自分より前に作った物」だけ。同時の 2 本の送信が互いを終わらせることは無い(後に作った方が残る)
  - 答え: 上限と番号の誤りはその誤り、設定なしはそのまま、ほかは `unavailable`。ログは実装の名前と誤りの名前だけ
- `confirm` の順: 知らない id → `invalid` / 別の利用者・番号 → `mismatch`(回数を使わない)/ 終わった・期限切れ → `expired` / 1 回分を取る / 比べる / 使い切る
  - 比べる前に 1 回分を取るので、同時に何本来ても比べるのは 5 回まで。5 回目が正しければ通り、5 回目の誤りから後は `exhausted`
  - 同時の正しい答えは、`use` が true を返した 1 本だけが通る
- 残す値は `digest("number:<id>:<番号>")` と `digest("code:<id>:<コード>")`。id も混ぜるので、同じ番号の行どうしも見分けられない
- 道具を入口 `.` に置くのは、`./server`・`./client` が選んだ実装を読むため(実装の項目がそこから道具を読むと輪になる)。`.` は画面の側からも読めるので、核は node の部品を使わず Web Crypto を使う

### twilio の送り方(smsDelivery.ts)

- lib sms の結果を口の答えに直す: 受け付けた・分からない = 返る(コードが生きる) / 断られた = 上限・番号の誤り・`unavailable`
- 遅れて届かないように、コードの期限までの残りの秒数を業者に渡す
- ログは、分からない時が `result unknown`(実装の名前と理由)、断られた時が `refused by the provider`(加えて業者の誤りの番号)
- 本物の Twilio への送信はまだ確かめていない([手順](../../../docs/setup/services/twilio.md))

### firebase の画面の側

- 確認ごとに名前の違う Firebase のインスタンスを作り、ログインを記憶の中だけに持つ。既定のインスタンスからは公開の設定だけを借り、そのログインは読まず書かない
- トークンを取ったら、人の確認の部品・ログイン・インスタンスを順に片づける。片づけるのは、成功・送れない・期限切れ・ほかの失敗・`clear`。コードの誤りと、確かめる間の通信の失敗だけは残す
- コードは 1 度しか通らないので、ログインの後にトークンだけ取れなかった時は、同じコードの試し直しではログインし直さずトークンだけを取り直す
- 人の確認の部品は `container` の中に確認ごとの空の要素を作って置く(見えない reCAPTCHA は同じ要素に 2 度置けない)

### firebase のサーバーの側

- ID トークンを失効の確認つきで検証し、ログインの手段が電話(`sign_in_provider` = `phone`)・番号が入力と同じ・ログインから 5 分以内の物だけを通す。知らない手段も拒む
- 電話のログインは、番号がどのアカウントにも無ければ、番号だけの一時のアカウントを Firebase に作る。`discard` が消すのは次の全部に当たる物だけ
  - ログインの時刻と作成の時刻の差が 10 秒以内(この確認で出来た)
  - 手段が電話だけで、メールが無い
  - `isAppAccount` が false。カスタムトークンのアカウント(uid = `users.id`)に番号を結んだ物も電話だけに見えるので、見分けられるのは呼び手だけ
- 残る一時のアカウント: 証しが拒まれた・画面が途中で閉じられた・消すのに失敗した時は残る。次に同じ番号を確かめる時は前からあるアカウントに見えるので、消さない
  - 身元の行が指さないのでアプリのログインには使えず、同じ番号の確認もそのまま通る。害は無いが、少しずつ溜まる
- SMS は画面が Firebase に直に頼む。呼び手の回数の上限と宛先の国は `requestCode` で送る前に効くが、それを飛ばして直に頼む物は止められない。そこは Firebase の側の上限と地域の設定が持つ

## Verification

- `codeCore.test.ts`: コードを作る・照らす核(同時の要求・送り直し・送れない時・残す値)
- `codeText.test.ts`: 送る文と長い名前の縮め方
- `smsDelivery.test.ts`: SMS の送り手の結果ごとの口の答えとログ、twilio の未設定
- `phoneVerification.test.ts`: fake と firebase(偽の Firebase)に同じ契約を流す・拒むトークン・残すアカウントの種類・インスタンスの片づけ・ログに番号やトークンが出ないこと
- 本物の SDK の口 `firebaseClient/sdk.ts` はブラウザと Firebase が要るので、テストは通らない
