// src/lib/firebase/server/passwordHashConfig.ts
// Firebase のプロジェクトがパスワードのハッシュに使う鍵 4 つを、プロジェクトの設定から読む(読むだけ。projects.getConfig の 1 回)。
// API: https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects/getConfig
// 値は秘密: 戻り値だけで渡し、ログにも誤りの文にも出さない。API の応答の本文も誤りに載せない(載せるのは誤りのコードだけ)。
// 保存済みの鍵(env)を読むのは入口 "." の firebasePasswordHashKeys。こちらは Firebase にある元の値

import { firebaseConfig } from "../config";
import { getServerApp } from "./app";

/** 鍵 4 つ。signerKey と saltSeparator は API が返す base64 のまま */
export type FirebaseProjectPasswordHashKeys = { signerKey: string; saltSeparator: string; rounds: number; memCost: number };

const TIMEOUT_MS = 10_000;
const PERMISSIONS = ["firebaseauth.configs.get", "firebaseauth.configs.getHashConfig"] as const;

/**
 * 鍵を読めない: サービスアカウントに権限が無いか、設定にハッシュの欄が無い。
 * 権限が足りない時に欄を落として返すのかを公式の資料は書いていないので、2 つを分けずに権限の付け方を案内する
 */
export class FirebaseHashConfigUnavailableError extends Error {
  constructor() {
    super(
      [
        `Firebase のパスワードのハッシュの設定を読めません。サービスアカウントに権限 ${PERMISSIONS.join(" と ")} が要ります。`,
        "付け方(ロールを作れて IAM を変えられる人、またはプロジェクトのオーナー):",
        "  画面: Google Cloud コンソール > IAM と管理 > ロール で 2 つの権限を持つロールを作り、IAM でサービスアカウントに付ける",
        `  命令: gcloud iam roles create <ロールID> --project=<プロジェクト> --permissions=${PERMISSIONS.join(",")}`,
        "        gcloud projects add-iam-policy-binding <プロジェクト> --member=serviceAccount:<サービスアカウントのメール> --role=projects/<プロジェクト>/roles/<ロールID>",
        "権限があるのに出る時は、そのプロジェクトで Authentication のメールとパスワードのログインを使っているかを確かめてください。",
      ].join("\n"),
    );
    this.name = "FirebaseHashConfigUnavailableError";
  }
}

/** 権限の不足ではない失敗。文はコードだけ */
const readFailed = (code: string): Error => new Error(`Firebase のプロジェクトの設定を読めませんでした(コード ${code})`);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isFilled = (value: unknown): value is string => typeof value === "string" && value !== "";
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0;

/** 誤りの応答 → 投げる誤り。API が止まっている 403(SERVICE_DISABLED)は権限の不足と分ける */
function errorOf(httpStatus: number, body: unknown): Error {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const status = typeof error.status === "string" && /^[A-Z_]+$/.test(error.status) ? error.status : `HTTP_${httpStatus}`;
  const details = Array.isArray(error.details) ? error.details : [];
  if (details.some((detail) => isRecord(detail) && detail.reason === "SERVICE_DISABLED")) return readFailed("SERVICE_DISABLED");
  return httpStatus === 403 ? new FirebaseHashConfigUnavailableError() : readFailed(status);
}

function keysOf(body: unknown): FirebaseProjectPasswordHashKeys {
  const signIn = isRecord(body) && isRecord(body.signIn) ? body.signIn : {};
  const config = isRecord(signIn.hashConfig) ? signIn.hashConfig : {};
  const { algorithm, signerKey, saltSeparator, rounds, memoryCost } = config;
  if (!isFilled(signerKey) || !isFilled(saltSeparator) || !isCount(rounds) || !isCount(memoryCost)) throw new FirebaseHashConfigUnavailableError();
  // 鍵 4 つが意味を持つのは Firebase の改変 scrypt だけ
  if (algorithm !== "SCRYPT") throw readFailed("UNSUPPORTED_HASH_ALGORITHM");
  return { signerKey, saltSeparator, rounds, memCost: memoryCost };
}

/** 設定を 1 回読む。fetch の誤りの文は宛先や応答の断片を含みうるので渡さない */
export async function fetchPasswordHashKeys({
  projectId,
  accessToken,
  timeoutMs = TIMEOUT_MS,
}: {
  projectId: string;
  accessToken: string;
  timeoutMs?: number;
}): Promise<FirebaseProjectPasswordHashKeys> {
  const signal = AbortSignal.timeout(timeoutMs);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`https://identitytoolkit.googleapis.com/admin/v2/projects/${encodeURIComponent(projectId)}/config`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: "error",
      signal,
    });
    const text = await response.text();
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  } catch {
    throw readFailed(signal.aborted ? "TIMEOUT" : "NETWORK");
  }
  if (!response.ok) throw errorOf(response.status, body);
  return keysOf(body);
}

/** サービスアカウントのアクセストークン。SDK の文は鍵に触れうるので、コードだけを渡す */
async function accessTokenOf(app: ReturnType<typeof getServerApp>): Promise<string> {
  try {
    const token = await app.options.credential?.getAccessToken();
    if (token?.access_token) return token.access_token;
  } catch (error) {
    throw readFailed(isRecord(error) && typeof error.code === "string" ? error.code : "ACCESS_TOKEN");
  }
  throw readFailed("ACCESS_TOKEN");
}

/**
 * プロジェクトの鍵 4 つを Firebase から読む。
 * @throws FirebaseNotConfiguredError サービスアカウントの鍵が空
 * @throws FirebaseHashConfigUnavailableError 権限が無い、またはハッシュの設定が無い
 * @throws Error ほかの失敗(文はコードだけ)
 */
export async function readPasswordHashKeys(): Promise<FirebaseProjectPasswordHashKeys> {
  const app = getServerApp();
  const { projectId } = firebaseConfig;
  if (!projectId) throw new Error("Firebase のプロジェクトの ID(上流は env の NEXT_PUBLIC_FIREBASE_PROJECT_ID)が空です");
  return fetchPasswordHashKeys({ projectId, accessToken: await accessTokenOf(app) });
}
