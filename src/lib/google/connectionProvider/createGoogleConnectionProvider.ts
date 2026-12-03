// src/lib/google/connectionProvider/createGoogleConnectionProvider.ts
//
// Google の提供元の項目(増設点 connectionProviders、D106・D102)を作る。差す物は ../plugs/connectionProviders/google.ts。
// 証し oidc: 認可コードを PKCE の code_verifier と秘密でトークンに交換し、ID トークンを Google の公開鍵(JWKS)で検証する(@/lib/oidcVerify)。
// - 発行元 GOOGLE_ISSUER("https://accounts.google.com")。Google の ID トークンの iss は "accounts.google.com" のこともあるので両方を通し、身元は GOOGLE_ISSUER にそろえる
//   (02-4 の埋め戻しが Firebase の providerData の rawId で作る Google の身元と同じ字面)
// - 用途 login(openid email profile)だけ。鍵は持たない。Google は埋め込みのブラウザを断るので inAppBrowserUsable は false(D64 (2))
// - 身元: sub・email・email_verified・name・認証時刻(auth_time、無ければ iat)。画像(picture)は取らない
// - 誤り: 交換の 4xx・ID トークンが通らない = AuthCredentialRejectedError(元は cause)、届かない・5xx = そのまま投げる
// - DB を持たない。クライアントの値は lib の設定(../config.ts)の関数を呼んだ時に読む。揃わなければ isConfigured が false

import type { ConnectionIdentity, ConnectionProviderItem, ConnectionRequest, ConnectionVerifyInput } from "@/lib/authBackend/points";
import { AuthCredentialRejectedError } from "@/lib/authBackend/server";
import { OidcTokenRejectedError, verifyIdToken } from "@/lib/oidcVerify/server";

/** Google の身元の発行元(D4) */
export const GOOGLE_ISSUER = "https://accounts.google.com";
/** Google の ID トークンが名乗る iss の 2 つの書き方 */
const GOOGLE_TOKEN_ISSUERS = [GOOGLE_ISSUER, "accounts.google.com"] as const;

/** 提供元が表示名を返さない時の既定の名前 */
export const GOOGLE_DEFAULT_DISPLAY_NAME = "Googleユーザー";

/** Google の窓口(テストは手元のサーバーに向ける) */
export type GoogleConnectionEndpoints = {
  authorize: string;
  token: string;
  jwks: string;
};

export const GOOGLE_CONNECTION_ENDPOINTS: GoogleConnectionEndpoints = {
  authorize: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
  jwks: "https://www.googleapis.com/oauth2/v3/certs",
};

export type GoogleConnectionClient = {
  /** クライアント ID を返す(空・undefined = 未設定) */
  clientId: () => string | undefined;
  /** クライアントシークレットを返す(空・undefined = 未設定) */
  clientSecret: () => string | undefined;
};

export type CreateGoogleConnectionProviderOptions = {
  client: GoogleConnectionClient;
  /** 省略 = Google の本物の窓口 */
  endpoints?: GoogleConnectionEndpoints;
};

function googleRequest(use: string): ConnectionRequest {
  if (use === "login") return { scopes: ["openid", "email", "profile"] };
  throw new Error(`Google の項目は用途 ${use} を出さない`);
}

type ClientValues = { clientId: string; clientSecret: string };

function clientValues(client: GoogleConnectionClient): ClientValues | null {
  const clientId = client.clientId();
  const clientSecret = client.clientSecret();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

function requireClient(client: GoogleConnectionClient): ClientValues {
  const values = clientValues(client);
  if (!values) throw new Error("Google の OAuth のクライアント(ID・シークレット)が設定されていません");
  return values;
}

async function exchangeCode(endpoints: GoogleConnectionEndpoints, values: ClientValues, input: ConnectionVerifyInput): Promise<string> {
  const response = await fetch(endpoints.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: input.redirectUri,
      client_id: values.clientId,
      client_secret: values.clientSecret,
      code_verifier: input.codeVerifier,
    }),
  });
  if (!response.ok) {
    const detail = new Error(`Google のトークンの交換に失敗しました: ${response.status} ${await response.text()}`);
    if (response.status >= 400 && response.status < 500) throw new AuthCredentialRejectedError({ cause: detail });
    throw detail;
  }
  const body = (await response.json()) as { id_token?: unknown };
  if (typeof body.id_token !== "string" || !body.id_token) {
    throw new AuthCredentialRejectedError({ cause: new Error("Google のトークンの応答に id_token が無い(scope に openid が要る)") });
  }
  return body.id_token;
}

/** Google の提供元の項目を作る */
export function createGoogleConnectionProvider(options: CreateGoogleConnectionProviderOptions): ConnectionProviderItem {
  const endpoints = options.endpoints ?? GOOGLE_CONNECTION_ENDPOINTS;
  const { client } = options;

  return {
    issuer: GOOGLE_ISSUER,
    label: "Google",
    defaultDisplayName: GOOGLE_DEFAULT_DISPLAY_NAME,
    isConfigured: () => clientValues(client) !== null,
    proof: { kind: "oidc" },
    uses: ["login"],
    buildRequest: googleRequest,
    keySlots: [],
    inAppBrowserUsable: false,
    start: {
      authorizationUrl(state, nonce, redirectUri, codeChallenge, use = "login") {
        const { clientId } = requireClient(client);
        const params = new URLSearchParams({
          response_type: "code",
          client_id: clientId,
          redirect_uri: redirectUri,
          scope: googleRequest(use).scopes.join(" "),
          state,
          nonce,
          code_challenge: codeChallenge,
          code_challenge_method: "S256",
        });
        return `${endpoints.authorize}?${params.toString()}`;
      },
    },
    async verify(input): Promise<ConnectionIdentity> {
      const values = requireClient(client);
      const idToken = await exchangeCode(endpoints, values, input);
      let verified;
      try {
        verified = await verifyIdToken(idToken, {
          issuer: GOOGLE_TOKEN_ISSUERS,
          audience: values.clientId,
          jwksUri: endpoints.jwks,
          nonce: input.nonce,
        });
      } catch (error) {
        if (error instanceof OidcTokenRejectedError) throw new AuthCredentialRejectedError({ cause: error });
        throw error;
      }
      const { claims } = verified;
      const displayName = typeof claims.name === "string" && claims.name ? claims.name : null;
      return {
        issuer: GOOGLE_ISSUER,
        subject: verified.sub,
        email: verified.email,
        emailVerified: verified.emailVerified,
        displayName,
        authTime: verified.authTime ?? (typeof claims.iat === "number" ? claims.iat : null),
        received: displayName ? { name: displayName } : {},
        grantedScopes: null,
        keys: [],
      };
    },
  };
}
