# phoneVerificationBackend — 電話番号の確認の口

## Overview

- 電話番号の確認の口(鍵 `phoneVerification`)の持ち主。口の単位は「コードを送り、照合し、確かめた番号を返す」まで。選ぶ点を 2 つ持つ
  - `phoneVerification`(サーバーの側): 始める `start`・証しを照らす `confirm`
  - `phoneVerificationClient`(画面の側): コードを送って続きを返す `start`・コードから証しを得る `confirm`
  - 同じ口の点なので、選択表の `phoneVerification` 1 つが両方の点で同じ名前の実装を選ぶ。使わないリポは `none` を選べる
- パスワードの持ち方(口 `auth`)とは独立: どちらも相手の選択を求めない。番号をログインのアカウントに結ばず、電話の証しをログインの資格にしない
- 送る側で 2 つの形があり、同じ型と契約に収まる
  - 提供元が送って照合する(`firebase`): `start` は `{ kind: "client" }`、証しは `{ kind: "token" }`
  - サーバーがコードを作って照合し、送信だけを業者に頼む: `start` は `{ kind: "sent" }`、証しは `{ kind: "code" }`。テスト用の fake がこの形
- 利用者の表への書き込み・番号の重なり・回数の上限・宛先の国・文言は呼び手のドメインが持つ。この lib は `@/domains`・`@/config`・lib `authBackend` を読まない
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

const backend = getPhoneVerificationAdapter();

// 始める(回数の上限・宛先の国は呼び手が先に見る)
const started = await backend.start({ userId, phoneNumber, ip }); // そのまま画面へ返す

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

- 選択表 `backend-selection.json` の `phoneVerification`(両方の点に効く)。書くのは `pnpm workflow backend-selection set phoneVerification <firebase | none>` だけ。鍵が無いリポは `fill` が `firebase` を書く(compat fixed)
- `none` を選ぶと、どの操作も `BackendNoneSelectedError` を投げる(写さなければ API では 501。画面の側は `bind` が投げる)

### テストで fake を入れる

```ts
import { createFakePhoneVerification } from "@/lib/phoneVerificationBackend/node";
import { setPhoneVerificationAdapterOverride } from "@/lib/phoneVerificationBackend/server";
import { setPhoneVerificationClientAdapterOverride } from "@/lib/phoneVerificationBackend/client";

const fake = createFakePhoneVerification();
setPhoneVerificationAdapterOverride(fake.server);
setPhoneVerificationClientAdapterOverride(fake.client);
const code = fake.receivedCode("+819012345678"); // その番号に最後に届いたコード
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

- `PhoneVerificationAdapter` = `BackendAdapter` と次の 2 つ
  - `start({ userId, phoneNumber, ip })` → `{ kind: "client" }`(画面の SDK が送る)| `{ kind: "sent", challengeId, expiresAt, resendAt }`(送った。時刻は ISO 文字列で、JSON のまま画面へ返せる)
  - `confirm({ userId, phoneNumber, proof })` → `ConfirmedPhone` = `{ phoneNumber, discard({ isAppAccount }) }`
- `PhoneVerificationProof` = `{ kind: "token", token }` | `{ kind: "code", challengeId, code }`
- `phoneNumber` はどこでも E.164 の形(`+81…`)、`ip` は分からなければ null
- `discard`: 呼び手が書き込みを終えた後に、成功でも失敗でも呼ぶ。`isAppAccount(accountId)` は、そのアカウントがアプリの利用者の物か(`users.id` と同じか、身元の行があるか)を答える。投げず、何度呼んでもよい。一時のアカウントを作らない実装では何もしない

### 画面の側の点 phoneVerificationClient

- `PhoneVerificationClientAdapter` = `BackendAdapter & { bind({ requestCode }) }`。`bind` が操作を得るただ 1 つの道
- `start({ phoneNumber, container, onChallengeExpired? })` → `PhoneVerificationChallenge` = `{ confirm(code) → PhoneVerificationProof, clear() }`
  - どの実装も先に `requestCode(phoneNumber)` を呼ぶ。投げた誤りはそのまま出て、コードは送らない
  - `container` = 提供元の人の確認(reCAPTCHA)を置く要素か、その id。使わない実装は無視する

### 誤り

- `PhoneVerificationRejectedError`(`reason`): `invalid` = 誤ったコード・壊れた証し・電話以外の手段 / `expired` = 期限切れ・終わった続き(送り直す)/ `mismatch` = 別の番号・別の利用者の証し
- `PhoneVerificationRateLimitedError`(`retryAt: Date | null`): 回数の上限。null = 提供元が時刻を教えない
- `PhoneVerificationFailedError`(`reason`): 画面の側の操作の失敗。`invalidNumber` = 番号の形 / `humanCheckFailed` = 人の確認が通らない / `unavailable` = 使えない(許されていない・設定が無い・SDK を読めない・知らない誤り)/ `network` = 通信の失敗
- `PhoneVerificationUnsupportedError`(`implementation`・`operation`): 選んだ実装が扱わない証し・始め方
- 提供元の元の誤りは `cause`。画面の側の失敗は上の 4 つの型のどれかになる(`requestCode` が投げた誤りだけはそのまま)。サーバーの側は、未設定(`FirebaseNotConfiguredError`)と通信の障害をそのまま投げる

### 実装

| 実装 | 形 | 課金 | env |
| --- | --- | --- | --- |
| firebase | 提供元が送って照合 | usage(sms) | サーバー: MY_SERVICE_ACCOUNT_KEY / 画面: NEXT_PUBLIC_FIREBASE_API_KEY・AUTH_DOMAIN・PROJECT_ID・STORAGE_BUCKET・MESSAGING_SENDER_ID・APP_ID |

## Extension

- 実装を足す: 自分の lib の `plugs/phoneVerification/<名前>.ts` と `plugs/phoneVerificationClient/<名前>.ts` に、同じ名前で字面の `export const declaration` と `export const adapter` を置き、`pnpm workflow backend-selection set phoneVerification <名前>` で選ぶ
- 組を `phoneVerificationContract` に流す
- 扱わない種類の証しと、サーバーの `start` の合わない結果は `PhoneVerificationUnsupportedError`
- 画面の側の項目は、読んだだけでブラウザの SDK を読まない(起動時の知らせが `./server` から読む)

## Internals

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

- `phoneVerification.test.ts`: fake と firebase(偽の Firebase)に同じ契約を流す・拒むトークン・残すアカウントの種類・インスタンスの片づけ・ログに番号やトークンが出ないこと
- 本物の SDK の口 `firebaseClient/sdk.ts` はブラウザと Firebase が要るので、テストは通らない
