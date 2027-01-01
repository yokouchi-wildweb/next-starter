// src/domains/core/auth/config.ts
// 認証の設定(既定 + 上書き)。上書きは src/config/domains/auth.config.ts(このファイルだけが読む)。
// 置き方: src/config/README.md。合成: @/lib/defineConfig。fork 独自の鍵は上書きで `export type Extra = { <鍵>: <型> }` を宣言して値を書く(authConfig.<鍵> で読める)
// ほかの置き場: サインアップの入切 = 門番の規則 signup・mode = user/config.ts の signupMode・セッション Cookie = lib/jwt・メールチェック = lib/spamGuard・
// reCAPTCHA の閾値 = lib/routeFactory の設定(src/lib/routeFactory/config.ts、上書き src/config/lib/routeFactory.config.ts)

import { z } from "zod";

import override, { type Extra } from "@/config/domains/auth.config";
import type { LoginFailureCode } from "@/domains/core/auth/constants/loginFailure";
import type { ConnectionErrorCode } from "@/domains/core/auth/services/server/connections/flow/errors";
import { defineConfig, type OverrideOf, type WithExtra } from "@/lib/defineConfig";

/**
 * Hide My Email（Apple「メールを非公開」）検知時のアクション
 * - disabled: チェックなし
 * - block: 検知時にサイレントブロック（メール送信しない）
 * - challenge: 検知時にreCAPTCHA v2チャレンジを要求
 */
export type HideMyEmailAction = "disabled" | "block" | "challenge";

/**
 * 退会した人が戻った時(D63、全入口に共通の 1 か所の判断。本人を確かめた後):
 * - rejoin: 同じ利用者(同じ users.id)に戻す。普通の本登録フォーム(名前の初期値も普通の登録と同じ・規約の同意は取り直し・宣伝の同意は新しく聞く、D124)を通る
 * - refuse: 断る(文言 withdrawnRefusal と問い合わせの道)
 */
export type WithdrawnPolicy = "rejoin" | "refuse";

/** 提供元 × 用途の設定 1 つ(D54 (3)): enabled = 入切、info = 求める情報(省略 = 用途の項目の infoAsked) */
export type ConnectionUseSetting = { enabled: boolean; info?: readonly string[] };

/** 自前のパスワードのロックの決まり(ロールの区分 1 つ分) */
export type AuthLockoutPolicy = {
  /** 一時のロックが始まる、続けての失敗の数。ここから先は失敗 1 回ごとにロックする */
  shortLockThreshold: number;
  /** 一時のロックの長さ(秒)を順に。線に届いた失敗が 1 つ目、次の失敗が 2 つ目…、最後を繰り返す。1 つ以上 */
  shortLockDurationsSeconds: readonly number[];
  /** 永久のロック(users.status = security_locked、解くのは管理者)になる失敗の数。null・無し = 永久にはしない(上書きの null はキーを消すので同じ意味) */
  permanentLockThreshold?: number | null;
  /** 最後の失敗からこの秒数がたっていれば、次の失敗を 1 回目から数える */
  countResetWindowSeconds: number;
};

export type AuthConfig = {
  /**
   * ログインの入口の並び(画面に出す順)。名前 = connectionProviders の項目の名前(項目のファイル名)。
   * [] = 使えるログインの組(鍵が揃い connections.<提供元>.login が enabled)の全部を connections の順に。
   * 名前を並べたらその名前だけをその順に(使えない名前は出ない、項目でない名前は警告。読み手 services/server/loginEntries.ts)
   */
  loginEntries: readonly string[];
  signup: {
    /** 認証完了後の遷移先パス */
    afterVerificationPath: string;
    /** 本登録ページに進捗インディケーターを表示する */
    showRegistrationSteps: boolean;
    /** パスワード入力モード: "single"=確認なし, "double"=確認あり */
    passwordInputMode: "single" | "double";
    /** 本登録画面でロール選択を表示するか */
    showRoleSelection: boolean;
    /**
     * 本登録画面で選択可能なロール
     * user カテゴリかつ enabled: true のロールのみ指定可能
     * @see src/domains/core/user/roles/
     */
    allowedRoles: readonly string[];
    /** ロール選択非表示時のデフォルトロール（allowedRoles に含まれている必要あり） */
    defaultRole: string;
    /** ようこその画面の『はじめる』の既定の行き先(登録の流れが行き先を持たない時。サイト内のパス) */
    welcomeDestination: string;
    /** /entry(事前登録)から来た人のようこその『entryWelcomeLabel』の既定の行き先(D91 (e)。サイト内のパス) */
    entryWelcomeDestination: string;
    /**
     * 新規登録の画面の文言(D42 D63、fork の値)。{email} = 送った宛先 / {providers} = 外部の提供元の名前(「、」区切り)
     * - start*: 最初の画面 / sent*: リンクを送った後(同じ画面) / registered*: 本登録済みの人への案内(同じ画面、D86)
     * - emailUnavailable: 管理者が削除した(論理削除の)利用者のメールで登録しようとした時の断り(D122、問い合わせの道 = withdrawnRefusal.contactPath)
     * - continue*: リンクの着地(『続ける』、D65) / linkInvalid: 使えないリンク / register*: 本登録フォーム
     * - welcome*: ようこそ(D41 D42) / entry*: 事前登録(/entry、D91 (e)) / entryWelcome*: /entry から来た人のようこそ(D91 (e))
     * - step*: 本登録フォームの進み具合(showRegistrationSteps。どの入口も 本人確認 → 本登録フォーム → 完了 の 1 本)/ stepsRemaining = 残りの段の文言(数えずそのまま出す、D127)
     */
    texts: {
      startEmailLabel: string;
      startSubmitLabel: string;
      sentTitle: string;
      sentBody: string;
      sentRetryLabel: string;
      registeredPassword: string;
      registeredProviders: string;
      registeredNone: string;
      emailUnavailable: string;
      registeredLoginLabel: string;
      registeredForgotLabel: string;
      continueTitle: string;
      continueBody: string;
      continueLabel: string;
      linkInvalid: string;
      backToStartLabel: string;
      registerSubmitLabel: string;
      termsAgreement: string;
      welcomeTitle: string;
      welcomeBody: string;
      welcomeLabel: string;
      entryTitle: string;
      entrySubmitLabel: string;
      entrySentBody: string;
      entryWelcomeTitle: string;
      entryWelcomeBody: string;
      entryWelcomeLabel: string;
      stepIdentityLabel: string;
      stepFormLabel: string;
      stepDoneLabel: string;
      stepsRemaining: string;
      stepsNavLabel: string;
    };
    /** Hide My Email 検知時のアクション */
    hideMyEmailAction: HideMyEmailAction;
  };
  /**
   * 一般の利用者(ロールの区分が admin でない人)がメール + パスワードを使えるか(既定 true)。使う所: メール + パスワードのログイン・
   * メールでの新規登録(/signup・/entry)・パスワードを忘れた / 再設定・マイページのパスワードの設定 / 変更。false = どれもサーバーが断る。
   * 管理者(区分 admin)はいつも使える。local と firebase で同じ意味。パスワードの置き場は選んだ口 auth の実装
   * (local = 全ての区分が自前、firebase = 管理者だけ自前・一般の利用者は Firebase)。判断: services/server/emailPassword.ts
   */
  userEmailPassword: boolean;
  /** 退会した人が戻った時の扱い(全入口: メールのリンク・外部ログイン・パスワードのログイン) */
  withdrawn: WithdrawnPolicy;
  /** withdrawn refuse の時に出す文言(message)と問い合わせの道(contactPath、サイト内のパス。null = 出さない) */
  withdrawnRefusal: { message: string; contactPath: string | null };
  /**
   * 外部の提供元のつながりの設定(D54 (3)): 鍵 = 提供元の項目の名前(connectionProviders の項目のファイル名)→ 用途の名前(connectionUses の項目の名前)。
   * 組が使えるのは、提供元がその用途を出せて(提供元の uses か用途の requests)、ここが enabled で、用途の項目のドメインが開いている時だけ。
   * 書いていない組は閉。鍵・秘密は env(提供元の項目の lib の設定)で、ここには書かない。読み手 services/server/connections/catalog.ts
   */
  connections: Readonly<Record<string, Readonly<Record<string, ConnectionUseSetting>>>>;
  /**
   * 連携サービスの一覧の見せ方(D59)。showNames = 提供元の側でのその人の名前(LINE の表示名など)を連携中の行に出すか。
   * false = 名前を出さない(提供元の名前と［解除］だけ)。読み手 services/server/account/connections.ts
   * texts = 連携サービスの画面(部品 Connections)と『ログインして連携する』(部品 ConnectionClaim)の文言(fork の値)。
   *   pageTitle / pageDescription = 画面の名前と説明(マイページのメニューの項目・画面の見出しが読む、D143)。
   *   empty = 開いた提供元が 1 つも無い時 / connectLabel = 未連携・足りない用途がある行の［連携する］/ removeLabel = ［解除］/
   *   soleLoginNote = 単独のログイン方法の行で［解除］の代わりに出す文 / removeConfirm* = 解除の確認の窓(題・本文・確定・取り消し、
   *   本文の下に止まる用途を 1 行ずつ)/ removeLastLogin・removeNotFound・removeFailed = 解除を断られた時。
   *   {provider} = 提供元の名前。errors = 連携に失敗して戻った時(?connection_error=)のコードごとの文
   */
  connectionsDisplay: {
    showNames: boolean;
    texts: {
      pageTitle: string;
      pageDescription: string;
      empty: string;
      connectLabel: string;
      removeLabel: string;
      soleLoginNote: string;
      removeConfirmTitle: string;
      removeConfirmBody: string;
      removeConfirmLabel: string;
      removeCancelLabel: string;
      removeLastLogin: string;
      removeNotFound: string;
      removeFailed: string;
      errors: Record<ConnectionErrorCode, string>;
      claimTitle: string;
      claimBody: string;
      claimLabel: string;
      claimSkipLabel: string;
      claimInvalid: string;
      claimHeldByOther: string;
      claimLimit: string;
      claimFailed: string;
    };
  };
  /**
   * アプリ内ブラウザ(LINE・Instagram などの埋め込みの webview)の案内(D64 (3)-(5))。見分けは lib inAppBrowser
   * - texts.guide: 今のブラウザで使えない方法の上の案内(部品 InAppBrowserGuide)。{providers} = 使えない方法の名前(「、」区切り)
   * - texts.reopenLabel: 『通常ブラウザで開く』の文言 / texts.iosSteps: 移る手段の無い時(iPhone ほか)の手順の文
   * ページ全体の帯は根の枠の部品(設定 src/app/_layout/config.ts、D133)
   */
  inAppBrowser: {
    texts: {
      guide: string;
      reopenLabel: string;
      iosSteps: string;
    };
  };
  /**
   * 確かめのリンク(auth.verificationLinks、D8 D83): 新規登録・パスワードの再設定・メールの変更。読み手 services/server/verificationLinks
   * - ttlMinutes: リンクの寿命(分)(送り直しの間は置かない、D139)
   * - perEmail: 宛先のメールごとの送る回数の制限(windowSeconds 秒に limit 回、種類ごと)。IP ごとの制限はルートの rateLimit(signupEmail・passwordReset)
   */
  links: {
    ttlMinutes: number;
    perEmail: { windowSeconds: number; limit: number };
  };
  /** 登録の券(auth.registrationTicket、D77 D91 (b) D83): ttlMinutes = 券と Cookie の寿命(分)。読み手 services/server/registrationTicket */
  registrationTicket: {
    ttlMinutes: number;
  };
  /** 重複登録の警告モーダルの文言(本文は行ごと) */
  rateLimitWarning: {
    title: string;
    bodyLines: readonly string[];
  };
  /**
   * 自前のパスワードの続けての失敗のロック(ロールの区分ごと。知らないロールは admin の値)。Firebase のパスワードのロックは Firebase の物
   * - 数えとロックの期限は資格の行 auth_password_credentials。ロック中の試みは照らさず、数えず、期限も延ばさない
   * - 数が 0 に戻る時: 正しいパスワード・パスワードの再設定 / 設定・管理者の security_locked の解除・countResetWindowSeconds
   */
  authLockout: { admin: AuthLockoutPolicy; user: AuthLockoutPolicy };
  /**
   * メール + パスワードのログインの文言(D82 D87、fork の値)。応答の code(constants/loginFailure.ts)ごとの文
   * - failures: account_not_found / wrong_password(自前のログインの 401・account-status・再設定の 404 もこの文を返す)
   * - locked: 一時のロック中({minutes} = 残りの分、切り上げ)/ lockedNoTime: 残りの分が分からないロック(選んだ実装の提供元のロック)/
   *   lockedPermanent: 永続のロック(security_locked、再設定では戻らない)。ロック中は wrong_password を出さない
   * - limited: 失敗の回数の上限に届いた断り(429 login_limited、{minutes} = 待つ分)。どの上限(IP・サブネット・メール)かは書かない
   * - failed: 理由の分からない失敗 / forgotLabel: 再設定への道 / otherMeansHint: ほかの方法(外部のログインの入口)への案内
   * - accountUnavailable: 退会した利用者のログイン(メール + パスワード・外部の提供元)を断る文(D124。券もセッションも出さない、戻るのは登録の道だけ)
   */
  login: {
    texts: {
      failures: Record<LoginFailureCode, string>;
      locked: string;
      lockedNoTime: string;
      lockedPermanent: string;
      limited: string;
      failed: string;
      forgotLabel: string;
      otherMeansHint: string;
      accountUnavailable: string;
    };
  };
  /**
   * マイページのアカウントの画面の文言(02-7、fork の値)。{email} = 宛先・新しいアドレス
   * - details*: アカウント基本情報のメールとパスワードの項目(画面が部品 AccountDetails に値で渡す。タイトル・プロフィール・電話は user の account.texts)
   * - email*: メールの変更・登録(部品 EditEmail と hook useEmailChange の誤りの文)/ continue*: リンクの着地(部品 EmailChangeContinue)
   * - password*: パスワードの設定・変更(部品 EditPassword と hook useSetOwnPassword / useChangeOwnPassword の誤りの文)
   */
  account: {
    texts: {
      detailsEmailLabel: string;
      detailsEmailUnset: string;
      detailsPasswordLabel: string;
      detailsPasswordChange: string;
      detailsPasswordSet: string;
      detailsPasswordNeedsEmail: string;
      backLabel: string;
      emailChangeTitle: string;
      emailRegisterTitle: string;
      emailCurrentLabel: string;
      emailNewLabel: string;
      emailRegisterLabel: string;
      emailPlaceholder: string;
      emailChangeHint: string;
      emailRegisterHint: string;
      emailSubmitLabel: string;
      emailSentTitle: string;
      emailSentBody: string;
      emailRetryLabel: string;
      emailUnchanged: string;
      emailTaken: string;
      emailLimited: string;
      emailSendFailed: string;
      continueTitle: string;
      continueBody: string;
      continueLabel: string;
      continueDoneTitle: string;
      continueDoneBody: string;
      continueDoneLabel: string;
      continueLinkInvalid: string;
      continueTaken: string;
      continueRetryLabel: string;
      continueFailed: string;
      passwordSetTitle: string;
      passwordChangeTitle: string;
      passwordLabel: string;
      passwordConfirmLabel: string;
      passwordCurrentLabel: string;
      passwordNewLabel: string;
      passwordNewConfirmLabel: string;
      passwordPlaceholder: string;
      passwordConfirmPlaceholder: string;
      passwordSetSubmitLabel: string;
      passwordChangeSubmitLabel: string;
      passwordSetDone: string;
      passwordChangeDone: string;
      passwordBackLabel: string;
      passwordExists: string;
      passwordEmailRequired: string;
      passwordAccountTaken: string;
      passwordWrongCurrent: string;
      passwordSetFailed: string;
      passwordChangeFailed: string;
    };
  };
  /**
   * パスワードの再設定の画面の文言(D79 D80、fork の値)。{email} = 送った宛先
   * - forgot*: 再設定のリンクを送る画面 / sent*: 送った後 / emailLimited: 宛先ごとの回数の上限 /
   *   notFoundSignupLabel: アカウントが無い時の新規登録への道
   * - reset*: リンクの着地(新しいパスワード、送ると今の端末でログインして行き先へ)/ linkInvalid: 使えないリンク / retryLabel: 送り直しへ
   * - forgotTitle / resetTitle: ページの題(Screen が描く、部品 ForgotPassword / ResetPassword は描かない)
   */
  passwordReset: {
    texts: {
      forgotTitle: string;
      forgotBody: string;
      forgotSubmitLabel: string;
      sentTitle: string;
      sentBody: string;
      emailLimited: string;
      notFoundSignupLabel: string;
      backToLoginLabel: string;
      resetTitle: string;
      resetBody: string;
      resetSubmitLabel: string;
      linkInvalid: string;
      retryLabel: string;
    };
  };
};

const defaults: AuthConfig = {
  loginEntries: [],
  signup: {
    afterVerificationPath: "/signup/register",
    showRegistrationSteps: true,
    passwordInputMode: "single",
    showRoleSelection: false,
    allowedRoles: ["user"],
    defaultRole: "user",
    welcomeDestination: "/",
    entryWelcomeDestination: "/",
    texts: {
      startEmailLabel: "メールアドレス",
      startSubmitLabel: "メールアドレスで登録",
      sentTitle: "確認のメールを送りました",
      sentBody: "{email} に登録の続きのリンクを送りました。メールのリンクを開いて登録を続けてください。",
      sentRetryLabel: "メールアドレスの入力に戻る",
      registeredPassword: "このメールアドレスは登録済みです。パスワードでログインしてください。",
      registeredProviders: "このメールアドレスは登録済みです。{providers}でログインしてください。",
      registeredNone: "このメールアドレスは使われています。お心当たりが無い場合はお問い合わせください。",
      emailUnavailable: "このメールアドレスはご利用いただけません",
      registeredLoginLabel: "ログインへ",
      registeredForgotLabel: "パスワードを忘れた方",
      continueTitle: "登録を続けます",
      continueBody: "下のボタンを押すと、登録の手続きに進みます。",
      continueLabel: "続ける",
      linkInvalid: "このリンクは使えません(期限切れか、使用済みです)。もう一度最初からやり直してください。",
      backToStartLabel: "新規登録へ戻る",
      registerSubmitLabel: "登録を完了",
      termsAgreement: "利用規約とプライバシーポリシーに同意する",
      welcomeTitle: "登録完了",
      welcomeBody: "ご登録ありがとうございます。\nアカウントの作成が完了しました。",
      welcomeLabel: "はじめる",
      entryTitle: "事前登録はこちら",
      entrySubmitLabel: "メールアドレスで事前登録",
      entrySentBody: "{email} に事前登録の続きのリンクを送りました。メールのリンクを開いて登録を続けてください。",
      entryWelcomeTitle: "事前登録が完了しました",
      entryWelcomeBody: "事前登録ありがとうございます。始まりましたらお知らせします。",
      entryWelcomeLabel: "トップへ",
      stepIdentityLabel: "アカウント認証",
      stepFormLabel: "プロフィール入力",
      stepDoneLabel: "登録完了",
      stepsRemaining: "完了まで 残り1ステップ",
      stepsNavLabel: "登録の進捗",
    },
    hideMyEmailAction: "challenge",
  },
  userEmailPassword: true,
  withdrawn: "rejoin",
  withdrawnRefusal: { message: "退会済みのため利用できません。", contactPath: null },
  // 鍵の揃わない提供元は項目の isConfigured が隠す(ここで閉じなくてよい)
  connections: {
    line: { login: { enabled: true }, notify: { enabled: true } },
    x: { login: { enabled: false }, api: { enabled: true } },
    google: { login: { enabled: true } },
  },
  connectionsDisplay: {
    showNames: true,
    texts: {
      pageTitle: "連携サービス",
      pageDescription: "外部サービスのアカウントを連携",
      empty: "連携できるサービスはありません。",
      connectLabel: "連携する",
      removeLabel: "解除",
      soleLoginNote: "単独のログイン方法は解除できません",
      removeConfirmTitle: "{provider}の連携を解除しますか？",
      removeConfirmBody: "解除すると、次の機能が使えなくなります。",
      removeConfirmLabel: "解除する",
      removeCancelLabel: "キャンセル",
      removeLastLogin: "単独のログイン方法なので解除できません。ほかのログイン方法を追加してから解除してください。",
      removeNotFound: "この連携はもうありません。",
      removeFailed: "連携を解除できませんでした",
      errors: {
        invalid_state: "連携の手続きの有効期限が切れたか、正しくありません。もう一度お試しください。",
        provider_error: "連携先のサービスで問題が起きました。しばらくしてからお試しください。",
        rejected: "連携先のサービスで確認できませんでした。もう一度お試しください。",
        forbidden: "このアカウントでは連携できません。",
        held_by_other: "その外部のアカウントは、ほかの利用者と連携しています。",
        limit_reached: "この使い方で連携できる数の上限に達しています。",
        not_available: "今はこの組み合わせでは連携できません。",
        failed: "連携できませんでした。しばらくしてからお試しください。",
      },
      claimTitle: "外部アカウントを連携",
      claimBody: "さきほどログインに使った外部アカウントを、このアカウントに連携します。次からはそのアカウントでもログインできます。",
      claimLabel: "連携する",
      claimSkipLabel: "連携せずに進む",
      claimInvalid: "連携の手続きの有効期限が切れたか、もう済んでいます。もう一度、外部アカウントでログインからやり直してください。",
      claimHeldByOther: "その外部アカウントは、ほかの利用者と連携しています。",
      claimLimit: "この使い方で連携できる数の上限に達しています。",
      claimFailed: "アカウントを連携できませんでした",
    },
  },
  inAppBrowser: {
    texts: {
      guide: "アプリ内のブラウザでは{providers}でログインできません。通常のブラウザで開いてください。",
      reopenLabel: "通常ブラウザで開く",
      iosSteps: "画面のメニュー(「…」や共有のボタン)から「Safari で開く」/「ブラウザで開く」を選ぶか、このページの URL を写して Safari に貼り付けてください。",
    },
  },
  links: {
    ttlMinutes: 60,
    perEmail: { windowSeconds: 3600, limit: 5 },
  },
  registrationTicket: {
    ttlMinutes: 60,
  },
  rateLimitWarning: {
    title: "重複したユーザー登録が確認されました。",
    bodyLines: ["同一人物による複数アカウントの作成は", "重大な利用規約違反となります。"],
  },
  authLockout: {
    admin: {
      shortLockThreshold: 5,
      shortLockDurationsSeconds: [30 * 60],
      permanentLockThreshold: 15,
      countResetWindowSeconds: 24 * 60 * 60,
    },
    user: {
      shortLockThreshold: 5,
      shortLockDurationsSeconds: [60, 5 * 60, 15 * 60, 30 * 60, 60 * 60],
      permanentLockThreshold: null,
      countResetWindowSeconds: 24 * 60 * 60,
    },
  },
  login: {
    texts: {
      failures: {
        account_not_found: "このメールアドレスのアカウントはありません",
        wrong_password: "パスワードが違います",
      },
      locked: "ログインの試行回数が多すぎます。{minutes}分後にもう一度お試しください。パスワードの再設定もできます。",
      lockedNoTime: "ログインの試行回数が多すぎます。しばらくしてからもう一度お試しください。パスワードの再設定もできます。",
      lockedPermanent: "セキュリティ上の理由でアカウントがロックされています。サポートまでご連絡ください。",
      limited: "ログインの試行回数が多すぎます。{minutes}分後にもう一度お試しください。",
      failed: "ログインに失敗しました。しばらくしてからもう一度お試しください。",
      forgotLabel: "パスワードを再設定する",
      otherMeansHint: "下のほかの方法でもログインできます。",
      accountUnavailable: "このアカウントは利用できません",
    },
  },
  account: {
    texts: {
      detailsEmailLabel: "メールアドレス",
      detailsEmailUnset: "未設定(メールを登録)",
      detailsPasswordLabel: "パスワード",
      detailsPasswordChange: "パスワードを変更",
      detailsPasswordSet: "パスワードを設定",
      detailsPasswordNeedsEmail: "メールを登録すると設定できます",
      backLabel: "戻る",
      emailChangeTitle: "メールアドレスを変更",
      emailRegisterTitle: "メールアドレスを登録",
      emailCurrentLabel: "今のメールアドレス",
      emailNewLabel: "新しいメールアドレス",
      emailRegisterLabel: "メールアドレス",
      emailPlaceholder: "example@example.com",
      emailChangeHint: "入力したアドレスに確認のメールを送ります。メールのリンクを開いて『続ける』を押すと変更が終わります。",
      emailRegisterHint: "入力したアドレスに確認のメールを送ります。メールのリンクを開いて『続ける』を押すと登録が終わります。",
      emailSubmitLabel: "確認のメールを送る",
      emailSentTitle: "確認のメールを送りました",
      emailSentBody: "{email} に確認のリンクを送りました。メールのリンクを開いて『続ける』を押すと切り替わります。",
      emailRetryLabel: "別のメールアドレスにする",
      emailUnchanged: "今と同じメールアドレスです。",
      emailTaken: "このメールアドレスはほかのアカウントで使われています。",
      emailLimited: "このメールアドレスへの送信の回数が上限に達しました。しばらくしてからお試しください。",
      emailSendFailed: "確認のメールの送信に失敗しました",
      continueTitle: "メールアドレスを切り替えます",
      continueBody: "下のボタンを押すと、このメールアドレスに切り替わります。",
      continueLabel: "続ける",
      continueDoneTitle: "メールアドレスを変更しました",
      continueDoneBody: "新しいメールアドレス: {email}",
      continueDoneLabel: "アカウントへ",
      continueLinkInvalid: "このリンクは使えません(期限切れか、使用済みです)。もう一度メールアドレスの変更からやり直してください。",
      continueTaken: "このメールアドレスはほかのアカウントで使われています。別のメールアドレスでやり直してください。",
      continueRetryLabel: "メールアドレスの変更へ",
      continueFailed: "メールアドレスを変更できませんでした",
      passwordSetTitle: "パスワードを設定",
      passwordChangeTitle: "パスワードを変更",
      passwordLabel: "パスワード",
      passwordConfirmLabel: "パスワード(確認)",
      passwordCurrentLabel: "今のパスワード",
      passwordNewLabel: "新しいパスワード",
      passwordNewConfirmLabel: "新しいパスワード(確認)",
      passwordPlaceholder: "8文字以上",
      passwordConfirmPlaceholder: "同じパスワードを入力",
      passwordSetSubmitLabel: "パスワードを設定",
      passwordChangeSubmitLabel: "パスワードを変更",
      passwordSetDone: "パスワードを設定しました。次からメールアドレスとパスワードでもログインできます。",
      passwordChangeDone: "パスワードを変更しました。ほかの端末ではログインし直してください。",
      passwordBackLabel: "アカウントへ戻る",
      passwordExists: "パスワードはもう設定されています。",
      passwordEmailRequired: "先にメールアドレスを登録してください。",
      passwordAccountTaken: "このメールアドレスのアカウントはほかの方が使っています。",
      passwordWrongCurrent: "今のパスワードが違います。",
      passwordSetFailed: "パスワードの設定に失敗しました",
      passwordChangeFailed: "パスワードの変更に失敗しました",
    },
  },
  passwordReset: {
    texts: {
      forgotTitle: "パスワードの再設定",
      forgotBody: "ご登録のメールアドレスを入力してください。パスワードを再設定するリンクをお送りします。",
      forgotSubmitLabel: "再設定のリンクを送る",
      sentTitle: "メールを送りました",
      sentBody: "{email} にパスワードの再設定のリンクを送りました。メールのリンクを開いて、新しいパスワードを設定してください。届かない時は迷惑メールのフォルダもご確認ください。",
      emailLimited: "このメールアドレスへの送信の回数が上限に達しました。しばらくしてからお試しください。",
      notFoundSignupLabel: "新規登録へ",
      backToLoginLabel: "ログイン画面に戻る",
      resetTitle: "パスワードの再設定",
      resetBody: "新しいパスワードを入力すると、パスワードを更新してログインします。",
      resetSubmitLabel: "続ける",
      linkInvalid: "このリンクは使えません(期限切れか、使用済みです)。もう一度再設定のリンクを送ってください。",
      retryLabel: "再設定のリンクを送り直す",
    },
  },
};

const positive = z.number().int().positive();
const lockoutSchema = z.object({
  shortLockThreshold: positive,
  shortLockDurationsSeconds: z.array(positive).min(1),
  permanentLockThreshold: positive.nullish(),
  countResetWindowSeconds: positive,
});
// 検査はロックの値だけ(空の並びや 0 はロックが無いのと同じになる)
const schema = z.object({ authLockout: z.object({ admin: lockoutSchema, user: lockoutSchema }) });

export const authConfigDef = defineConfig(defaults, { label: "auth", schema });

/** 上書きのファイルの型(`export default { ... } satisfies AuthOverride`)。fork 独自の鍵は上書きの `export type Extra` */
export type AuthOverride<E extends object = Record<never, never>> = OverrideOf<typeof authConfigDef, E>;

/** 合成済みの設定(上流の値 + 上書き、fork が Extra で足した鍵も入る) */
export const authConfig: WithExtra<AuthConfig, Extra> = authConfigDef.compose<Extra>(override);
