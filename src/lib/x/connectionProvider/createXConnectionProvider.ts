// src/lib/x/connectionProvider/createXConnectionProvider.ts
//
// X の提供元の項目(増設点 connectionProviders、D106)を作る。差す物は ../plugs/connectionProviders/x.ts。
// 証し oauth2: X は ID トークンを持たないので、サーバーでコードを交換し(PKCE の S256 + 呼び手の state)、利用者の API(GET /2/users/me)の id を subject にする。
// - 発行元 X_ISSUER("https://x.com")= 項目が宣言する変わらない字面(X の API の用途 userXProfile も同じ定数で身元を引く)
// - 用途 login(users.read tweet.read users.email)と api(tweet.read tweet.write users.read offline.access)。鍵の枠 oauth2(api のトークン。暗号にして書くのは呼び手)
// - 認証時刻は分からない(authTime null = 強さ不明)
// - 1 回の許可で用途を幾つも頼める: 認可の URL は呼び手が合わせた要求(範囲の和)、verify は頼んだ用途の並び(uses)で読む物を決める
// - メール: login を頼んだ時だけ利用者の API に confirmed_email を求め、X の確かめたメールとして返す(返らなければ null)。X のアプリにメールの権限が要る(README)
// - 取り消し revoke = POST /2/oauth2/revoke(在らないトークンも成功)。アプリ内ブラウザで使える
// - 取り直し refresh = POST /2/oauth2/token(grant_type refresh_token、offline.access の鍵だけ。X のリフレッシュトークンは 1 回きりで新しい物が返る)
// - 誤り: 交換・利用者の API の 4xx = AuthCredentialRejectedError(元は cause)、届かない・5xx = そのまま投げる
// - DB を持たない。クライアントの値は lib の設定(../config.ts)の関数を呼んだ時に読む。揃わなければ isConfigured が false

import type { ConnectionIdentity, ConnectionKey, ConnectionProviderItem, ConnectionRequest, ConnectionVerifyInput } from "@/lib/authBackend/points";
import { AuthCredentialRejectedError } from "@/lib/authBackend/server";

/** X の身元の発行元(X の項目が宣言する変わらない字面。D4) */
export const X_ISSUER = "https://x.com";

/** X の鍵の枠(OAuth 2.0 のトークン) */
export const X_KEY_SLOT = "oauth2";

/** X の窓口(テストは手元のサーバーに向ける) */
export type XConnectionEndpoints = {
  authorize: string;
  token: string;
  revoke: string;
  me: string;
};

export const X_CONNECTION_ENDPOINTS: XConnectionEndpoints = {
  authorize: "https://x.com/i/oauth2/authorize",
  token: "https://api.x.com/2/oauth2/token",
  revoke: "https://api.x.com/2/oauth2/revoke",
  me: "https://api.x.com/2/users/me",
};

export type XConnectionClient = {
  /** クライアント ID を返す(空・undefined = 未設定) */
  clientId: () => string | undefined;
  /** クライアントシークレットを返す(空・undefined = 未設定) */
  clientSecret: () => string | undefined;
};

export type CreateXConnectionProviderOptions = {
  client: XConnectionClient;
  /** 省略 = X の本物の窓口 */
  endpoints?: XConnectionEndpoints;
};

/** 用途ごとの要求 */
function xRequest(use: string): ConnectionRequest {
  switch (use) {
    case "login":
      return { scopes: ["users.read", "tweet.read", "users.email"] };
    case "api":
      return { scopes: ["tweet.read", "tweet.write", "users.read", "offline.access"] };
    default:
      throw new Error(`X の項目は用途 ${use} を出さない`);
  }
}

type ClientValues = { clientId: string; clientSecret: string };

function clientValues(client: XConnectionClient): ClientValues | null {
  const clientId = client.clientId();
  const clientSecret = client.clientSecret();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

function requireClient(client: XConnectionClient): ClientValues {
  const values = clientValues(client);
  if (!values) throw new Error("X の OAuth 2.0 のクライアント(ID・シークレット)が設定されていません");
  return values;
}

/** 機密のクライアントの Basic 認証 */
function basicAuth(values: ClientValues): string {
  return `Basic ${Buffer.from(`${values.clientId}:${values.clientSecret}`).toString("base64")}`;
}

/** 4xx は資格の拒否、ほかは提供元の障害(そのまま) */
async function failure(response: Response, what: string): Promise<Error> {
  const detail = new Error(`X の${what}に失敗しました: ${response.status} ${await response.text()}`);
  if (response.status >= 400 && response.status < 500) return new AuthCredentialRejectedError({ cause: detail });
  return detail;
}

/** トークンの交換の応答のうち読む欄 */
type XTokenResponse = { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown };
/** 利用者の API の応答のうち読む欄 */
type XMeResponse = { data?: { id?: unknown; name?: unknown; username?: unknown; confirmed_email?: unknown } };

/** 利用者の API に求める欄(メールは login を頼んだ時だけ: api の範囲に users.email は無い) */
function meFields(uses: readonly string[]): string {
  return uses.includes("login") ? "name,username,confirmed_email" : "name,username";
}

/** X の提供元の項目を作る */
export function createXConnectionProvider(options: CreateXConnectionProviderOptions): ConnectionProviderItem {
  const endpoints = options.endpoints ?? X_CONNECTION_ENDPOINTS;
  const { client } = options;

  return {
    issuer: X_ISSUER,
    label: "X",
    isConfigured: () => clientValues(client) !== null,
    proof: { kind: "oauth2" },
    uses: ["login", "api"],
    buildRequest: xRequest,
    keySlots: [X_KEY_SLOT],
    inAppBrowserUsable: true,
    start: {
      // nonce は使わない(ID トークンが無い。取り違えは呼び手の state と PKCE で防ぐ)
      // 要求は呼び手が頼む用途の要求を合わせた物(範囲の和)
      authorizationUrl(state, _nonce, redirectUri, codeChallenge, request) {
        const { clientId } = requireClient(client);
        const params = new URLSearchParams({
          response_type: "code",
          client_id: clientId,
          redirect_uri: redirectUri,
          scope: request.scopes.join(" "),
          state,
          code_challenge: codeChallenge,
          code_challenge_method: "S256",
          ...request.params,
        });
        return `${endpoints.authorize}?${params.toString()}`;
      },
    },
    async verify(input: ConnectionVerifyInput): Promise<ConnectionIdentity> {
      const values = requireClient(client);
      const tokenResponse = await fetch(endpoints.token, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basicAuth(values) },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: input.code,
          redirect_uri: input.redirectUri,
          code_verifier: input.codeVerifier,
          client_id: values.clientId,
        }),
      });
      if (!tokenResponse.ok) throw await failure(tokenResponse, "トークンの交換");
      const token = (await tokenResponse.json()) as XTokenResponse;
      if (typeof token.access_token !== "string" || !token.access_token) {
        throw new AuthCredentialRejectedError({ cause: new Error("X のトークンの応答に access_token が無い") });
      }
      const accessToken = token.access_token;

      const meResponse = await fetch(`${endpoints.me}?user.fields=${meFields(input.uses)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!meResponse.ok) throw await failure(meResponse, "利用者の API");
      const me = (await meResponse.json()) as XMeResponse;
      const subject = typeof me.data?.id === "string" ? me.data.id : "";
      if (!subject) throw new AuthCredentialRejectedError({ cause: new Error("X の利用者の API の応答に id が無い") });
      const name = typeof me.data?.name === "string" && me.data.name ? me.data.name : null;
      const username = typeof me.data?.username === "string" && me.data.username ? me.data.username : null;
      const email = typeof me.data?.confirmed_email === "string" && me.data.confirmed_email ? me.data.confirmed_email : null;

      const grantedScopes = typeof token.scope === "string" ? token.scope.split(" ").filter(Boolean) : null;
      const expiresAt = typeof token.expires_in === "number" ? new Date(Date.now() + token.expires_in * 1000) : null;
      // 鍵は api の用途を頼んだ時だけ持つ(login はトークンを使わない)
      const keys: ConnectionKey[] =
        input.uses.includes("api")
          ? [
              {
                slot: X_KEY_SLOT,
                accessToken,
                refreshToken: typeof token.refresh_token === "string" && token.refresh_token ? token.refresh_token : null,
                expiresAt,
              },
            ]
          : [];
      return {
        issuer: X_ISSUER,
        subject,
        email,
        emailVerified: email !== null,
        displayName: name,
        authTime: null,
        received: { ...(name ? { name } : {}), ...(username ? { preferred_username: username } : {}) },
        grantedScopes,
        keys,
      };
    },
    async refresh(key) {
      if (!key.refreshToken) throw new AuthCredentialRejectedError({ cause: new Error("X の鍵にリフレッシュトークンが無い") });
      const values = requireClient(client);
      const response = await fetch(endpoints.token, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basicAuth(values) },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: key.refreshToken, client_id: values.clientId }),
      });
      if (!response.ok) throw await failure(response, "トークンの取り直し");
      const token = (await response.json()) as XTokenResponse;
      if (typeof token.access_token !== "string" || !token.access_token) {
        throw new AuthCredentialRejectedError({ cause: new Error("X の取り直しの応答に access_token が無い") });
      }
      return {
        slot: key.slot,
        accessToken: token.access_token,
        refreshToken: typeof token.refresh_token === "string" && token.refresh_token ? token.refresh_token : key.refreshToken,
        expiresAt: typeof token.expires_in === "number" ? new Date(Date.now() + token.expires_in * 1000) : null,
      };
    },
    async revoke(key) {
      const values = requireClient(client);
      for (const [token, hint] of [
        [key.accessToken, "access_token"],
        [key.refreshToken, "refresh_token"],
      ] as const) {
        if (!token) continue;
        const response = await fetch(endpoints.revoke, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basicAuth(values) },
          body: new URLSearchParams({ token, token_type_hint: hint, client_id: values.clientId }),
        });
        if (!response.ok) throw await failure(response, "トークンの取り消し");
      }
    },
  };
}
