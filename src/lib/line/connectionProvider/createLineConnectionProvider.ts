// src/lib/line/connectionProvider/createLineConnectionProvider.ts
//
// LINE ログイン(v2.1、OpenID Connect の認可コードのフロー)の提供元の項目(増設点 connectionProviders)を作る。差す物は ../plugs/connectionProviders/line.ts。
// 証し oidc。用途 login(openid profile email)と notify(openid profile + 友だち追加の bot_prompt、既定 aggressive)。鍵は持たない(通知は公式アカウントから送る)。
// LINE の中のブラウザで使える(inAppBrowserUsable)。
// 発行元 = 提供者の範囲を足した字面 lineIssuerOf(提供者の ID)= "https://access.line.me#provider=<ID>"(D97 D106: LINE の sub は提供者ごとに違う)。
// ID トークンの iss(LINE_TOKEN_ISSUER)とは別の字面(設定から読む関数は ../issuer.ts の lineIssuer)
// - 開始: 認可の URL(scope openid profile email・state・nonce・PKCE の S256 の code_challenge)
// - 確かめる: 認可コードを code_verifier と秘密つきでトークンに交換し、ID トークンをチャネルシークレット(HS256)で検証する
//   (ウェブの認可コードのフローの ID トークンは HS256 + チャネルシークレット。ES256 + JWKS は SDK・LIFF・ネイティブの物で、ここでは拒む。
//   src/lib/oidcVerify の共有鍵の入口: iss LINE_TOKEN_ISSUER・aud = チャネル ID・nonce・exp / iat)。Verify API は使わない
// - 身元: sub・email(チャネルにメールの権限がある時だけ)・emailVerified(LINE は email_verified を出さないので false)・name・
//   認証時刻(auth_time、無ければ iat)。用途 notify の時は交換したアクセストークンで友だちの状態を読み、received "line:friend" で届ける
//   (読めなければ届けない。用途の項目 notify が許可の提供元の状態の種にする)
// - 誤り: トークンの交換を断られた・ID トークンが通らない = AuthCredentialRejectedError(元は cause: 交換は状態と LINE の誤りのコードだけ、
//   ID トークンは拒んだ理由。トークン・秘密・コードは載せない)、届かない・5xx = そのまま投げる
// - webhook(出来事の通知、D54 (6)): Messaging API チャネルの秘密で x-line-signature を確かめ、本文を出来事に解く(../webhook.ts)。
//   ログインのチャネルとは別の設定: 秘密と提供者の ID が揃えば受ける(通知だけ使う fork も、ログインのチャネル無しで受けられる)
// - DB を持たない。チャネルの値と提供者の ID は lib の設定(../config.ts)の関数を呼んだ時に読む。揃わなければ isConfigured が false(項目は出ない)

import type { ConnectionIdentity, ConnectionProviderItem, ConnectionRequest, ConnectionVerifyInput } from "@/lib/authBackend/points";
import { AuthCredentialRejectedError } from "@/lib/authBackend/server";
import { OidcTokenRejectedError, verifyIdTokenWithSecret } from "@/lib/oidcVerify/server";

import { decodeWebhookBody, verifySignatureWith } from "../webhook";

/** LINE ログインの ID トークンの iss(検証で照らす値。身元の発行元は lineIssuerOf) */
export const LINE_TOKEN_ISSUER = "https://access.line.me";

/** 身元の発行元の字面: トークンの iss に提供者の範囲を足した物(D97 D106) */
export function lineIssuerOf(providerId: string): string {
  return `${LINE_TOKEN_ISSUER}#provider=${providerId}`;
}

/** LINE ログインの窓口(テストは手元のサーバーに向ける) */
export type LineLoginEndpoints = {
  authorize: string;
  token: string;
  /** 友だちの状態(用途 notify の確かめで読む。省略 = 読まない) */
  friendship?: string;
};

export const LINE_LOGIN_ENDPOINTS: LineLoginEndpoints = {
  authorize: "https://access.line.me/oauth2/v2.1/authorize",
  token: "https://api.line.me/oauth2/v2.1/token",
  friendship: "https://api.line.me/friendship/v1/status",
};

/** 用途 notify の確かめで届ける友だちの状態の鍵(received。用途の項目 notify が許可の提供元の状態の種にする) */
export const LINE_FRIEND_RECEIVED_KEY = "line:friend";

/** 友だち追加を出す値(bot_prompt)。normal = 同意の画面に並べる / aggressive = 同意の後に別の画面で出す */
export type LineBotPrompt = "normal" | "aggressive";

/** 用途ごとの要求(email はチャネルにメールの権限がある時だけ返る) */
function lineRequest(use: string, botPrompt: LineBotPrompt): ConnectionRequest {
  switch (use) {
    case "login":
      return { scopes: ["openid", "profile", "email"] };
    case "notify":
      return { scopes: ["openid", "profile"], params: { bot_prompt: botPrompt } };
    default:
      throw new Error(`LINE の項目は用途 ${use} を出さない`);
  }
}

export type LineLoginChannel = {
  /** チャネル ID を返す(空・undefined = 未設定) */
  channelId: () => string | undefined;
  /** チャネルシークレットを返す(空・undefined = 未設定) */
  channelSecret: () => string | undefined;
  /** LINE の提供者の ID を返す(空・undefined = 未設定)。身元の発行元の範囲 */
  providerId: () => string | undefined;
};

/** webhook を受ける Messaging API チャネル */
export type LineMessagingChannel = {
  /** Messaging API チャネルの秘密を返す(空・undefined = 未設定: webhook を受けない) */
  channelSecret: () => string | undefined;
};

export type CreateLineConnectionProviderOptions = {
  channel: LineLoginChannel;
  /** webhook を受けるチャネル(省略 = webhook を受けない)。身元の発行元の範囲は channel.providerId を読む */
  messaging?: LineMessagingChannel;
  /** 省略 = LINE の本物の窓口 */
  endpoints?: LineLoginEndpoints;
  /** 用途 notify の友だち追加の出し方(省略 = aggressive) */
  botPrompt?: LineBotPrompt;
};

type ChannelValues = { channelId: string; channelSecret: string; issuer: string };

function channelValues(channel: LineLoginChannel): ChannelValues | null {
  const channelId = channel.channelId();
  const channelSecret = channel.channelSecret();
  const providerId = channel.providerId();
  return channelId && channelSecret && providerId ? { channelId, channelSecret, issuer: lineIssuerOf(providerId) } : null;
}

function requireChannel(channel: LineLoginChannel): ChannelValues {
  const values = channelValues(channel);
  if (!values) throw new Error("LINE ログインのチャネル(ID・シークレット)か提供者の ID が設定されていません");
  return values;
}

/** トークンの交換の応答のうち読む欄 */
type LineTokenExchangeResponse = { id_token?: unknown; access_token?: unknown };

async function exchangeCode(
  endpoints: LineLoginEndpoints,
  values: ChannelValues,
  input: ConnectionVerifyInput,
): Promise<{ idToken: string; accessToken: string | null }> {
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
    // 原因に載せるのは状態と LINE の誤りのコード(応答の JSON の error)だけ(本文の全部・送った値は載せない)
    const errorCode = await response
      .json()
      .then((body: unknown) => (body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string" ? (body as { error: string }).error : null))
      .catch(() => null);
    const detail = new Error(`LINE のトークンの交換に失敗しました: ${response.status}${errorCode ? ` ${errorCode}` : ""}`);
    // 4xx = コード・verifier・戻り先が通らない(資格の拒否)。5xx = 提供元の障害(そのまま)
    if (response.status >= 400 && response.status < 500) throw new AuthCredentialRejectedError({ cause: detail });
    throw detail;
  }
  const body = (await response.json()) as LineTokenExchangeResponse;
  if (typeof body.id_token !== "string" || !body.id_token) {
    throw new AuthCredentialRejectedError({ cause: new Error("LINE のトークンの応答に id_token が無い(scope に openid が要る)") });
  }
  return { idToken: body.id_token, accessToken: typeof body.access_token === "string" && body.access_token ? body.access_token : null };
}

/**
 * 公式アカウントの友だちか(GET /friendship/v1/status、交換したアクセストークンで)。読めない(窓口が無い・応答の誤り・届かない)= null(分からない)。
 * つなぐ流れは止めない: 状態は後で webhook の follow / unfollow が書き直す
 */
async function readFriendship(endpoint: string | undefined, accessToken: string | null): Promise<boolean | null> {
  if (!endpoint || !accessToken) return null;
  try {
    const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) return null;
    const body = (await response.json()) as { friendFlag?: unknown };
    return typeof body.friendFlag === "boolean" ? body.friendFlag : null;
  } catch {
    return null;
  }
}

/** LINE の提供元の項目を作る */
export function createLineConnectionProvider(options: CreateLineConnectionProviderOptions): ConnectionProviderItem {
  const endpoints = options.endpoints ?? LINE_LOGIN_ENDPOINTS;
  const { channel } = options;
  const botPrompt = options.botPrompt ?? "aggressive";
  const buildRequest = (use: string) => lineRequest(use, botPrompt);
  const { messaging } = options;
  // webhook の値: 秘密と提供者の ID(出来事の issuer)。ログインのチャネルの ID・秘密は要らない
  const webhookValues = () => {
    const channelSecret = messaging?.channelSecret();
    const providerId = channel.providerId();
    return channelSecret && providerId ? { channelSecret, issuer: lineIssuerOf(providerId) } : null;
  };

  return {
    // 提供者の ID から作る(呼んだ時に読む)。未設定の間はトークンの iss のまま(isConfigured が false なので項目は出ない)
    get issuer() {
      return channelValues(channel)?.issuer ?? LINE_TOKEN_ISSUER;
    },
    label: "LINE",
    isConfigured: () => channelValues(channel) !== null,
    proof: { kind: "oidc" },
    uses: ["login", "notify"],
    buildRequest,
    keySlots: [],
    inAppBrowserUsable: true,
    start: {
      // 要求は呼び手が頼む用途の要求を合わせた物(範囲の和・bot_prompt などの値)
      authorizationUrl(state, nonce, redirectUri, codeChallenge, request) {
        const { channelId } = requireChannel(channel);
        const params = new URLSearchParams({
          response_type: "code",
          client_id: channelId,
          redirect_uri: redirectUri,
          state,
          scope: request.scopes.join(" "),
          nonce,
          code_challenge: codeChallenge,
          code_challenge_method: "S256",
          ...request.params,
        });
        return `${endpoints.authorize}?${params.toString()}`;
      },
    },
    async verify(input): Promise<ConnectionIdentity> {
      const values = requireChannel(channel);
      const { idToken, accessToken } = await exchangeCode(endpoints, values, input);
      let verified;
      try {
        verified = await verifyIdTokenWithSecret(idToken, {
          issuer: LINE_TOKEN_ISSUER,
          audience: values.channelId,
          sharedSecret: values.channelSecret,
          nonce: input.nonce,
        });
      } catch (error) {
        if (error instanceof OidcTokenRejectedError) throw new AuthCredentialRejectedError({ cause: error });
        throw error;
      }
      const { claims } = verified;
      const displayName = typeof claims.name === "string" && claims.name ? claims.name : null;
      // 用途 notify を頼んだ時: 友だちの状態を届ける(分からなければ届けない)
      const friend = input.uses.includes("notify") ? await readFriendship(endpoints.friendship, accessToken) : null;
      return {
        issuer: values.issuer,
        subject: verified.sub,
        email: verified.email,
        emailVerified: verified.emailVerified,
        displayName,
        authTime: verified.authTime ?? (typeof claims.iat === "number" ? claims.iat : null),
        // 画像(picture)は取らない(no_provider_image)
        received: { ...(displayName ? { name: displayName } : {}), ...(friend !== null ? { [LINE_FRIEND_RECEIVED_KEY]: friend } : {}) },
        grantedScopes: null,
        keys: [],
      };
    },
    ...(messaging
      ? {
          webhook: {
            isConfigured: () => webhookValues() !== null,
            verify(rawBody: string, headers: Headers) {
              const values = webhookValues();
              const signature = headers.get("x-line-signature");
              if (!values || !signature) return false;
              return verifySignatureWith(values.channelSecret, rawBody, signature);
            },
            decode(rawBody: string) {
              const values = webhookValues();
              if (!values) throw new Error("LINE の webhook の秘密か提供者の ID が設定されていません");
              return decodeWebhookBody(rawBody, values.issuer);
            },
          },
        }
      : {}),
  };
}
