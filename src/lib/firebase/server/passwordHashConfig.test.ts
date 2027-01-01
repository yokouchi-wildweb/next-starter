// src/lib/firebase/server/passwordHashConfig.test.ts
// プロジェクトのハッシュの鍵の読み手: 読む要求の形・権限なし・設定なし・ほかの失敗。どの文にも値が出ないこと(Firebase に接続しない。fetch と app は代役)
import { before, mock, test, type TestContext } from "node:test";
import assert from "node:assert/strict";

const SIGNER = "U0lHTkVSX01BUktFUg==";
const SEPARATOR = "U0VQ";
const TOKEN = "TOKEN_MARKER";
const HASH_CONFIG = { algorithm: "SCRYPT", signerKey: SIGNER, saltSeparator: SEPARATOR, rounds: 8, memoryCost: 14 };

const config = { projectId: "demo-project" };
let getAccessToken: () => Promise<{ access_token: string; expires_in: number }>;
mock.module("../config", { namedExports: { firebaseConfig: config } });
mock.module("./app", { namedExports: { getServerApp: () => ({ options: { credential: { getAccessToken: () => getAccessToken() } } }) } });

let reader: typeof import("./passwordHashConfig");
before(async () => {
  reader = await import("./passwordHashConfig");
});

type Answer = (init: RequestInit) => Promise<Response>;
const json = (status: number, body: unknown): Answer => async () => Response.json(body, { status });

function answerWith(t: TestContext, answer: Answer) {
  config.projectId = "demo-project";
  getAccessToken = async () => ({ access_token: TOKEN, expires_in: 3600 });
  return t.mock.method(globalThis, "fetch", (async (_url, init) => answer(init!)) as typeof fetch);
}

/** 投げた誤りを返す。文・持ち物のどこにも値と応答の文が無いこと */
async function failureOf(run: () => Promise<unknown>): Promise<Error> {
  const error = await run().then(
    () => assert.fail("投げるはず"),
    (e: unknown) => e,
  );
  assert.ok(error instanceof Error);
  const all = `${error.message} ${JSON.stringify(error)} ${String(error.cause)}`;
  for (const secret of [SIGNER, SEPARATOR, TOKEN, "REPLY_TEXT"]) assert.ok(!all.includes(secret), secret);
  return error;
}

test("読む要求は設定の GET 1 回だけで、鍵 4 つを API の字面のまま返す", async (t) => {
  const fetched = answerWith(t, json(200, { name: "x", signIn: { hashConfig: HASH_CONFIG } }));
  assert.deepEqual(await reader.readPasswordHashKeys(), { signerKey: SIGNER, saltSeparator: SEPARATOR, rounds: 8, memCost: 14 });
  assert.equal(fetched.mock.callCount(), 1);
  const [url, init] = fetched.mock.calls[0].arguments;
  assert.equal(url, "https://identitytoolkit.googleapis.com/admin/v2/projects/demo-project/config");
  assert.equal(init?.method ?? "GET", "GET");
  assert.deepEqual(init?.headers, { Authorization: `Bearer ${TOKEN}` });
});

test("権限なし(403)とハッシュの設定なし(200): 専用の誤りで、権限の名前と付け方を言う", async (t) => {
  const denied = { error: { code: 403, status: "PERMISSION_DENIED", message: "REPLY_TEXT" } };
  const bodies: Answer[] = [
    json(403, denied),
    json(200, { signIn: { email: { enabled: true } } }),
    json(200, {}),
    json(200, { signIn: { hashConfig: { algorithm: "SCRYPT", rounds: 8, memoryCost: 14 } } }),
  ];
  for (const body of bodies) {
    const fetched = answerWith(t, body);
    const error = await failureOf(reader.readPasswordHashKeys);
    assert.ok(error instanceof reader.FirebaseHashConfigUnavailableError);
    assert.match(error.message, /firebaseauth\.configs\.get と firebaseauth\.configs\.getHashConfig/);
    assert.match(error.message, /gcloud iam roles create/);
    fetched.mock.restore();
  }
});

test("ほかの失敗はコードだけを言い、権限の不足とは言わない", async (t) => {
  const disabled = { error: { status: "PERMISSION_DENIED", message: "REPLY_TEXT", details: [{ reason: "SERVICE_DISABLED" }] } };
  const cases: [Answer, string][] = [
    [json(403, disabled), "SERVICE_DISABLED"],
    [json(404, { error: { status: "NOT_FOUND", message: "REPLY_TEXT" } }), "NOT_FOUND"],
    [async () => new Response("REPLY_TEXT", { status: 502 }), "HTTP_502"],
    [json(200, { signIn: { hashConfig: { ...HASH_CONFIG, algorithm: "BCRYPT" } } }), "UNSUPPORTED_HASH_ALGORITHM"],
    [async () => Promise.reject(new TypeError("REPLY_TEXT")), "NETWORK"],
  ];
  for (const [answer, code] of cases) {
    const fetched = answerWith(t, answer);
    const error = await failureOf(reader.readPasswordHashKeys);
    assert.ok(!(error instanceof reader.FirebaseHashConfigUnavailableError), code);
    assert.ok(error.message.includes(`コード ${code}`), error.message);
    fetched.mock.restore();
  }
});

test("時間切れ・トークンを取れない・プロジェクトの ID が空", async (t) => {
  const fetched = answerWith(t, (init) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason))));
  // AbortSignal.timeout のタイマーはプロセスを生かさないので、待つ間だけ生かす
  const alive = setTimeout(() => {}, 5_000);
  const slow = await failureOf(() => reader.fetchPasswordHashKeys({ projectId: "demo-project", accessToken: TOKEN, timeoutMs: 5 }));
  clearTimeout(alive);
  assert.match(slow.message, /コード TIMEOUT/);

  const calls = fetched.mock.callCount();
  getAccessToken = async () => {
    throw Object.assign(new Error("REPLY_TEXT"), { code: "app/invalid-credential" });
  };
  assert.match((await failureOf(reader.readPasswordHashKeys)).message, /コード app\/invalid-credential/);
  config.projectId = "";
  assert.match((await failureOf(reader.readPasswordHashKeys)).message, /NEXT_PUBLIC_FIREBASE_PROJECT_ID/);
  assert.equal(fetched.mock.callCount(), calls, "どちらも設定の API を呼ばない");
});
