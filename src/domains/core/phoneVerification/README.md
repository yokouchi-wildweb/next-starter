# phoneVerification

## Overview

- SMS 認証(電話番号の認証)。表を持たない core ドメインで、Firebase Phone Auth で利用者の電話番号を確かめ、認証済みの印を user の列(`phoneNumber`・`phoneVerifiedAt`)に書く
- Firebase 側の準備は [SMS認証（電話番号認証）のセットアップ方法](../../../../docs/setup/SMS認証（電話番号認証）のセットアップ方法.md)
- 使う時・直す時の決まりは札 .claude/rules/items/domains/phoneVerification.md にある

### 入切

- 使うかどうかは機能 `phoneVerification` の入切だけ(規則 `src/featureGate/rules/phoneVerification.ts`、上流の既定 閉)。開けるのは `pnpm ops features set phoneVerification on`(fork は `src/config/featureGate/switches.config.ts` に書かれる)
- 閉じると: API `/api/phone-verification/**` が 404
- 外の読み手(どれも自分で入切を確かめる): マイページのアカウントの電話番号の行(`AccountDetails`、未認証の出し分け)・`EditPhone`(SMS の手順か SMS なしの入力か)・`PATCH /api/me/phone`(開なら 404)・財布の残高の「SMS 認証が要る」案内(`PhoneVerificationRequired`、閉なら出さず購入の欄を出す)・財布の購入の制限のサーバーでの強制(wallet の `assertWalletPurchaseAllowed`、`requirePhoneVerification` で 403。閉なら 403 で断る)
- 電話番号の画面(`/mypage/account/phone`、規則 `pageMypage` の pathPatterns)を出すかは user の設定 `account.editableItems` に `"phone"` があるか。この機能が開なら SMS の手順、閉なら user の SMS なしの入力(`PATCH /api/me/phone`、未認証で保存。`src/domains/core/user/README.md`)

## Usage

- 手順の部品とフックの使い方: `components/PhoneVerification/README.md`

## API

| メソッド・パス | 呼び手 | 処理 |
|---|---|---|
| `POST /api/phone-verification/check` | authenticated | 番号が他の利用者に使われていないか(自分は除く) |
| `POST /api/phone-verification/verify` | authenticated | OTP の後の ID トークンを検証し、番号と認証日時を保存 |

- client: `services/client/phoneVerification.ts` の `checkPhoneAvailability`・`verifyPhone`(axios)
- 判定: `utils/phoneVerificationGuard.ts` の `isPhoneVerified`・`requirePhoneVerification`(403)・`getPhoneVerificationStatus`
- スキーマ: `entities/phoneVerification.ts` の `PhoneCheckSchema`・`PhoneVerificationSchema`。OTP の桁数・有効期限は `constants/`
- `index.ts` は client でも読める物(定数・スキーマ・判定)

## Internals

- フック: `usePhoneVerification`(手順の状態と認証の口の呼び出し)・`usePhoneVerificationModal`(Promise で認証を求める)
  - 画面の側の口の操作は auth の `getAuthClientOperations()`(`@/domains/core/auth/services/client/authClientPort`)から得る。`firebase/auth` は読まない(口は `src/lib/authBackend` の点 authClient)
  - 送る = `linkPhoneNumber`(登録 = add、変更 = replace、人の確認は reCAPTCHA の置き場の id、期限切れは `onChallengeExpired`)・再送 = 前の続きを `clear` して同じ操作をもう一度・照らす = 続きの `confirm`(ID トークンを返す)・ログインの待ちは `observeSession`(5 秒。聞き始められなければ `onError` ですぐ失敗)
  - 文言は提供元の誤りの名前で引く(口の誤りは cause に持つ: auth の `providerErrorCode` を `getFirebasePhoneAuthErrorMessage` に渡す)
- サーバー: `checkPhoneAvailability`(重複の確認)・`verifyPhoneOtp`(ID トークンを認証の口 `verifyCredential` で照合し(失効・無効化も拒む)、照合結果の番号との一致を確かめる)
  - 口の操作は auth の `getAuthOperations`(`@/domains/auth/services/server/authPort`)から得る。Firebase Admin は直接読まない(口は `src/lib/authBackend`)
  - 照合の失敗はどれも 401(提供元の未設定・通信の障害も今は 401 に含めている)
  - 照合の後、証明がログイン中の利用者自身のアカウントのものかを確かめ、違えば 403(`ownProviderAccount.ts` の `isOwnProviderAccount`。注文 10 のただ 1 つの振る舞いの変化: 前は他人のアカウントで確かめた番号も通った)
    - 通すのは (a) uid = `users.id`(アプリのカスタムトークンのアカウント)・(b) セッションが運ぶ身元(発行者・subject)と同じ・(c) 身元を運ばない古いトークンなら、証明の発行元でのその利用者の身元(auth の `identityFor`、身元の表)と同じ、のどれか
    - (a) を通す訳: 根の `useFirebaseAuthSync` が Firebase のセッションの無い利用者(LINE などの外部ログイン・自前のパスワード・Firebase のセッションが切れた後)を `createFirebaseToken`(uid = `users.id`)でサインインさせるので、その人の証明の uid は `users.id` になる
    - 身元はサービスの中で auth の `getSessionCarried` から読む(ルートはセッションの API を読まない)
- 書き込みは user が持つ: `verifyPhoneOtp` が user の `updatePhoneVerified`(`@/domains/core/user/services/server/phoneVerification`、重複の確認と base.update で監査を通す)を呼ぶ。番号の形式(`E164_PHONE_REGEX`・`formatToE164`・`formatForDisplay`)も user の `utils/phoneNumber`(札 pv_write_via_user / pv_phone_format)
- reCAPTCHA の置き場(`<Block id="phone-verification-recaptcha" />`)はこのドメインの根の常駐の部品 `plugs/rootMounts/recaptchaSlot.tsx`(根の枠の点 rootMounts、モーダルの外に 1 度だけ。閉じたドメインでは門番が外す。札 pv_recaptcha_slot)

## Verification

- `pnpm test "src/app/(user)/(protected)/mypage/account/phone"`(loader の入切)
- `pnpm test src/domains/core/auth/services/server/verifyIdTokenRevoked.test.ts`(verifyPhoneOtp の失効の検証)
- `pnpm test src/domains/core/phoneVerification/services/server/ownProviderAccount.test.ts`(証明が本人のアカウントかの判定)
- `FEATURE_GATE_CHECK=all pnpm test src/featureGate scripts/structure/proxies`(規則と依存の検査)

## Related

- `components/PhoneVerification/README.md`: 手順の部品とフック
- `src/domains/core/user/README.md`: 電話番号の列と SMS なしの入力
