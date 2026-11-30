// src/lib/authBackend/loginMethods/types.ts
// 外部ログインの増設点 loginMethods の項目の型。項目 = <lib>/plugs/loginMethods/<名前>.ts の export const method(名前 = ファイル名)。
// 口 auth の選ぶ点とは別の物: どの実装を選んでも並べられる。項目は提供元と話すだけで DB を持たない(身元の結び付けはドメイン認証)

/** verify に渡す、提供元から戻った値(認可コードのフロー) */
export type LoginMethodVerifyInput = {
  /** 提供元が戻した認可コード */
  code: string;
  /** start で認可の URL に載せた nonce(ID トークンの nonce と照らす) */
  nonce: string;
  /** start で使った戻り先(提供元がコードの交換で同じ値を求める) */
  redirectUri: string;
  /** PKCE(S256)の code_verifier: start で渡した codeChallenge の元。コードの交換に載せる(PKCE を受けない提供元なら使わない) */
  codeVerifier: string;
};

/** verify が返す、確かめた身元。(issuer, subject) が身元の一意の鍵(D4) */
export type LoginMethodIdentity = {
  /** 提供元のトークンの iss をそのまま */
  issuer: string;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  /** 提供元の表示名(ID トークンの name など)、無ければ null。利用者の名前の元(名前の規則は呼び手が通す) */
  displayName: string | null;
  /** 提供元でログインした時刻(秒)、分からなければ null */
  authTime: number | null;
};

/** 増設点 loginMethods の項目(export const method) */
export type LoginMethodItem = {
  /** 身元の発行者の字面(D4: 提供元のトークンの iss そのまま)。項目どうしで重ならない */
  issuer: string;
  /** ログインの画面のボタンなどに出す名前 */
  label: string;
  /** 提供元が表示名を返さない時の利用者の既定の名前(例: "LINEユーザー")。省略 = 呼び手の既定 */
  defaultDisplayName?: string;
  /** 鍵・秘密の値が揃っているか。false の項目は読み手の list / find に出ない(開始・戻りは 404、画面にボタンが出ない)。省略 = いつも true */
  isConfigured?: () => boolean;
  /** ログインの開始: 提供元の認可の URL を作る(送り出すのは呼び手) */
  start: {
    /** codeChallenge = PKCE の S256 の code_challenge(呼び手が code_verifier から作る)。認可の URL に code_challenge_method=S256 と載せる */
    authorizationUrl(state: string, nonce: string, redirectUri: string, codeChallenge: string): string | Promise<string>;
  };
  /** 戻った認可コードを交換して身元を確かめる。通らなければ AuthCredentialRejectedError */
  verify(input: LoginMethodVerifyInput): Promise<LoginMethodIdentity>;
};

/** 読み手が返す項目(名前 = 項目のファイル名) */
export type LoginMethod = LoginMethodItem & { name: string };
