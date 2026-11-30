// src/lib/line/loginMethod/createLineLoginMethod.ts
//
// LINE ログイン(v2.1、OpenID Connect の認可コードのフロー)の loginMethods の項目を作る。差す物は ../plugs/loginMethods/line.ts。
// 連携の route(/api/auth/line/*、ログイン中の利用者に LINE を紐付ける)とは別の物: こちらは LINE でログインする道。
// - 開始: 認可の URL(scope openid profile email・state・nonce・PKCE の S256 の code_challenge)
// - 確かめる: 認可コードを code_verifier と秘密つきでトークンに交換し、ID トークンを LINE の公開鍵(JWKS、ES256)で検証する
//   (src/lib/oidcVerify: iss https://access.line.me・aud = チャネル ID・nonce・exp)。連携の route が使う Verify API は使わない
// - 身元: sub・email(チャネルにメールの権限がある時だけ)・emailVerified(LINE は email_verified を出さないので false)・name・
//   認証時刻(auth_time、無ければ iat)
// - 誤り: トークンの交換を断られた・ID トークンが通らない = AuthCredentialRejectedError(元は cause)、届かない・5xx = そのまま投げる
// - DB を持たない。チャネルの値は lib の設定(../config.ts)の関数を呼んだ時に読む。揃わなければ isConfigured が false(項目は出ない)

import type { LoginMethodIdentity, LoginMethodItem, LoginMethodVerifyInput } from "@/lib/authBackend/points";
import { AuthCredentialRejectedError } from "@/lib/authBackend/server";
import { OidcTokenRejectedError, verifyIdToken } from "@/lib/oidcVerify/server";

/** LINE ログインの ID トークンの iss(身元の発行元、D4) */
export const LINE_LOGIN_ISSUER = "https://access.line.me";

/** 提供元が表示名を返さない時の既定の名前 */
export const LINE_LOGIN_DEFAULT_DISPLAY_NAME = "LINEユーザー";

/** LINE ログインの窓口(テストは手元のサーバーに向ける) */
export type LineLoginEndpoints = {
  authorize: string;
  token: string;
  jwks: string;
};

export const LINE_LOGIN_ENDPOINTS: LineLoginEndpoints = {
  authorize: "https://access.line.me/oauth2/v2.1/authorize",
  token: "https://api.line.me/oauth2/v2.1/token",
  jwks: "https://api.line.me/oauth2/v2.1/certs",
};

/** 要求する範囲(email はチャネルにメールの権限がある時だけ返る) */
const LINE_LOGIN_SCOPE = "openid profile email";

export type LineLoginChannel = {
  /** チャネル ID を返す(空・undefined = 未設定) */
  channelId: () => string | undefined;
  /** チャネルシークレットを返す(空・undefined = 未設定) */
  channelSecret: () => string | undefined;
};

export type CreateLineLoginMethodOptions = {
  channel: LineLoginChannel;
  /** 省略 = LINE の本物の窓口 */
  endpoints?: LineLoginEndpoints;
};

type ChannelValues = { channelId: string; channelSecret: string };

function channelValues(channel: LineLoginChannel): ChannelValues | null {
  const channelId = channel.channelId();
  const channelSecret = channel.channelSecret();
  return channelId && channelSecret ? { channelId, channelSecret } : null;
}

function requireChannel(channel: LineLoginChannel): ChannelValues {
  const values = channelValues(channel);
  if (!values) throw new Error("LINE ログインのチャネル(ID・シークレット)が設定されていません");
  return values;
}

/** トークンの交換の応答のうち読む欄 */
type LineTokenExchangeResponse = { id_token?: unknown };

async function exchangeCode(
  endpoints: LineLoginEndpoints,
  values: ChannelValues,
  input: LoginMethodVerifyInput,
): Promise<string> {
  const response = await fetch(endpoints.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: input.redirectUri,
      client_id: values.channelId,
      client_secret: values.channelSecret,
      code_verifier: input.codeVerifier,
    }),
  });
  if (!response.ok) {
    const detail = new Error(`LINE のトークンの交換に失敗しました: ${response.status} ${await response.text()}`);
    // 4xx = コード・verifier・戻り先が通らない(資格の拒否)。5xx = 提供元の障害(そのまま)
    if (response.status >= 400 && response.status < 500) throw new AuthCredentialRejectedError({ cause: detail });
    throw detail;
  }
  const body = (await response.json()) as LineTokenExchangeResponse;
  if (typeof body.id_token !== "string" || !body.id_token) {
    throw new AuthCredentialRejectedError({ cause: new Error("LINE のトークンの応答に id_token が無い(scope に openid が要る)") });
  }
  return body.id_token;
}

/** LINE ログインの項目を作る */
export function createLineLoginMethod(options: CreateLineLoginMethodOptions): LoginMethodItem {
  const endpoints = options.endpoints ?? LINE_LOGIN_ENDPOINTS;
  const { channel } = options;

  return {
    issuer: LINE_LOGIN_ISSUER,
    label: "LINE",
    defaultDisplayName: LINE_LOGIN_DEFAULT_DISPLAY_NAME,
    isConfigured: () => channelValues(channel) !== null,
    start: {
      authorizationUrl(state, nonce, redirectUri, codeChallenge) {
        const { channelId } = requireChannel(channel);
        const params = new URLSearchParams({
          response_type: "code",
          client_id: channelId,
          redirect_uri: redirectUri,
          state,
          scope: LINE_LOGIN_SCOPE,
          nonce,
          code_challenge: codeChallenge,
          code_challenge_method: "S256",
        });
        return `${endpoints.authorize}?${params.toString()}`;
      },
    },
    async verify(input): Promise<LoginMethodIdentity> {
      const values = requireChannel(channel);
      const idToken = await exchangeCode(endpoints, values, input);
      let verified;
      try {
        verified = await verifyIdToken(idToken, {
          issuer: LINE_LOGIN_ISSUER,
          audience: values.channelId,
          jwksUri: endpoints.jwks,
          nonce: input.nonce,
        });
      } catch (error) {
        if (error instanceof OidcTokenRejectedError) throw new AuthCredentialRejectedError({ cause: error });
        throw error;
      }
      const { claims } = verified;
      return {
        issuer: LINE_LOGIN_ISSUER,
        subject: verified.sub,
        email: verified.email,
        emailVerified: verified.emailVerified,
        displayName: typeof claims.name === "string" && claims.name ? claims.name : null,
        authTime: verified.authTime ?? (typeof claims.iat === "number" ? claims.iat : null),
      };
    },
  };
}
