// src/lib/authBackend/connectionProviders/types.ts
// 提供元の項目の増設点 connectionProviders の型(D106・D54 (1))。
// 項目 = <lib>/plugs/connectionProviders/<名前>.ts の export const provider(名前 = ファイル名)。
// 口 auth の選ぶ点とは別の物: どの実装を選んでも並べられる。項目は提供元と話すだけで DB を持たない(身元・用途の許可・鍵の書き込みはドメイン認証)。
// - 証し(proof): oidc = ID トークンの検証 / oauth2 = サーバーでのコードの交換 + PKCE + state + 利用者の API で subject / null = 証しが無い
// - 証しの無い項目は用途 login を並べられない(結び目 ./registry.ts が読み込みで止める)
// - 用途(uses)ごとの要求(範囲・提供元の値)は buildRequest。1 回の許可で用途を幾つも頼む時は、呼び手(ドメイン認証)が用途ごとの要求を
//   合わせた 1 つの要求(範囲は和・値は鍵ごと)を start に渡し、verify には頼んだ用途の並びを渡す。鍵の枠・鍵の取り消し・アプリ内ブラウザで使えるか(D64 (2))も項目が宣言する
// - 提供元の出来事(webhook、D54 (6)): 署名を確かめ、本文を出来事の並び(issuer・subject・出来事の id と種類・時刻・中身)に解く。
//   受け取りの記録と処理の項目へ渡すのはドメイン認証(受け口 /api/webhook/[provider])。webhook はログインのチャネルと別の設定でよい(webhook.isConfigured)

/** 用途 login の名前(証しの無い項目は並べられない) */
export const LOGIN_USE = "login";

/** 身元の証し方 */
export type ConnectionProof =
  /** ID トークンを提供元の公開鍵で確かめる(@/lib/oidcVerify) */
  | { kind: "oidc" }
  /** サーバーでコードを交換し(PKCE + state)、利用者の API で subject を得る */
  | { kind: "oauth2" };

/** 用途ごとに提供元へ出す要求 */
export type ConnectionRequest = {
  /** 要求する範囲 */
  scopes: readonly string[];
  /** 認可の URL に足す提供元の値(LINE の bot_prompt など) */
  params?: Readonly<Record<string, string>>;
};

/** verify に渡す、提供元から戻った値(認可コードのフロー) */
export type ConnectionVerifyInput = {
  /** 提供元が戻した認可コード */
  code: string;
  /** start で認可の URL に載せた nonce(ID トークンの nonce と照らす。oauth2 の項目は使わない) */
  nonce: string;
  /** start で使った戻り先(提供元がコードの交換で同じ値を求める) */
  redirectUri: string;
  /** PKCE(S256)の code_verifier: start で渡した codeChallenge の元 */
  codeVerifier: string;
  /** start で頼んだ用途の全部(1 回の許可で頼んだ用途。項目は用途ごとの読み・鍵をこれで決める) */
  uses: readonly string[];
};

/** 提供元から受け取った鍵(鍵の枠に入れる。暗号にして書くのは呼び手) */
export type ConnectionKey = {
  /** 項目の keySlots の 1 つ */
  slot: string;
  accessToken: string;
  refreshToken: string | null;
  /** 期限(分からなければ null) */
  expiresAt: Date | null;
};

/** verify が返す、確かめた身元。(issuer, subject) が身元の一意の鍵(D4) */
export type ConnectionIdentity = {
  /** 項目の issuer(ID トークンの iss の書き方が揺れる提供元も、項目の issuer の字面にそろえる) */
  issuer: string;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  /** 提供元の表示名、無ければ null。利用者の名前の元(名前の規則は呼び手が通す) */
  displayName: string | null;
  /** 提供元でログインした時刻(秒)、分からなければ null(強さが分からない) */
  authTime: number | null;
  /** 提供元から届いた情報(OIDC の標準の名前か「提供元:名前」の項目。メール・画像は入れない)。情報の入れ物へ写すのは呼び手 */
  received: Readonly<Record<string, unknown>>;
  /** 提供元が許した範囲(分からなければ null) */
  grantedScopes: readonly string[] | null;
  /** 受け取った鍵(鍵の枠を持つ用途だけ。無ければ []) */
  keys: readonly ConnectionKey[];
};

/** webhook を解いた出来事 1 つ。(提供元の名前, eventId) が受け取りの記録の一意の鍵 */
export type ConnectionEvent = {
  /** 身元の発行者の字面(項目の issuer と同じ) */
  issuer: string;
  /** 出来事の主の外部アカウントの番号。主の無い出来事(LINE のグループへの参加など)は null */
  subject: string | null;
  /** 提供元が付けた出来事の id(再送でも同じ) */
  eventId: string;
  /** 出来事の種類(提供元の語のまま: LINE の follow・unfollow・message・join …) */
  kind: string;
  /** 提供元で起きた時刻 */
  occurredAt: Date;
  /** 提供元の出来事の中身(提供元の形のまま。処理の項目が読む) */
  payload: unknown;
};

/** 提供元の webhook(出来事の通知)を受ける部分 */
export type ConnectionWebhook = {
  /** 署名の秘密などが揃っているか(ログインのチャネルとは別。省略 = いつも true)。false なら受け口は 404 */
  isConfigured?: () => boolean;
  /** 生の本文と見出しで署名を確かめる(通らなければ false。例外を出さない) */
  verify(rawBody: string, headers: Headers): boolean;
  /** 署名の通った本文を出来事の並びに解く(解けない本文は投げる) */
  decode(rawBody: string): ConnectionEvent[];
};

/** 増設点 connectionProviders の項目(export const provider) */
export type ConnectionProviderItem = {
  /** 身元の発行者の字面(D4: ID トークンの iss / 証しが oauth2 の提供元は項目が宣言する変わらない字面)。項目どうしで重ならない。ログインと 02-4 の埋め戻しが同じ値を読む */
  issuer: string;
  /** 画面のボタンなどに出す名前 */
  label: string;
  /** 鍵・秘密の値が揃っているか。false の項目は読み手の list / find に出ない。省略 = いつも true */
  isConfigured?: () => boolean;
  /** 身元の証し方。null = 証しが無い(用途 login を並べられない) */
  proof: ConnectionProof | null;
  /** この提供元で出せる用途の名前(login・notify・api …。用途の中身は用途の項目が宣言する) */
  uses: readonly string[];
  /** 用途ごとの要求(uses に無い用途は投げる) */
  buildRequest(use: string): ConnectionRequest;
  /** 鍵の枠(鍵を持たない提供元は []) */
  keySlots: readonly string[];
  /** 鍵を提供元の側で取り消す(在らなくても成功する形で)。取り消しの無い提供元は省く */
  revoke?(key: ConnectionKey): Promise<void>;
  /**
   * 期限の切れた鍵をリフレッシュトークンで取り直す(同じ枠の新しい鍵を返す。提供元が新しいリフレッシュトークンを返さなければ元の物を残す)。
   * 取り直せない(リフレッシュトークンが無い・失効)= AuthCredentialRejectedError。取り直しの無い提供元は省く(読み手は期限切れの鍵をそのまま返す)
   */
  refresh?(key: ConnectionKey): Promise<ConnectionKey>;
  /** アプリ内ブラウザ(LINE・Instagram などの中のブラウザ)で使えるか(D64 (2)) */
  inAppBrowserUsable: boolean;
  /** 開始: 提供元の認可の URL を作る(送り出すのは呼び手) */
  start: {
    /**
     * codeChallenge = PKCE の S256 の code_challenge(呼び手が code_verifier から作る)。
     * request = 頼む用途の要求を呼び手が合わせた物(範囲と提供元の値。項目はそのまま URL に載せる)
     */
    authorizationUrl(state: string, nonce: string, redirectUri: string, codeChallenge: string, request: ConnectionRequest): string | Promise<string>;
  };
  /** 戻った認可コードを交換して身元を確かめる。通らなければ AuthCredentialRejectedError */
  verify(input: ConnectionVerifyInput): Promise<ConnectionIdentity>;
  /** 出来事の通知を受ける部分(webhook の無い提供元は省く) */
  webhook?: ConnectionWebhook;
};

/** 読み手が返す項目(名前 = 項目のファイル名) */
export type ConnectionProvider = ConnectionProviderItem & { name: string };
