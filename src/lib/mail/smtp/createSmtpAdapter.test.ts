// src/lib/mail/smtp/createSmtpAdapter.test.ts
//
// メールの実装 smtp の検査(外部通信なし。手元の SMTP サーバー ./testServer.ts と本当に話す)。
// - 送る: STARTTLS に上げてからログインと送信、1 通 = 1 接続、Message-ID を返す、冪等の鍵とタグは捨てる
// - 暗号化できない・証明書を確かめられない時は、資格も本文も送らずに止める
// - 失敗の分類: 4xx = transient / 5xx = permanent / 送る段の前の無応答 = transient / 送る段の無応答・切断 = unknown
// - 宛先は 1 件だけ、題名・名前・ヘッダの改行で余分なヘッダや宛先が増えない
// - 足りない env の名前を全部言う、誤りにパスワードを出さない
// 実行: pnpm test src/lib/mail/smtp
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";

import type { ProviderSendParams } from "../adapter";
import { MailSendError, type MailSendErrorKind } from "../errors";
import { MailNotConfiguredError } from "../selectionErrors";
import { createSmtpAdapter } from "./createSmtpAdapter";
import { TEST_CERT, startTestSmtpServer, type SmtpScript, type TestSmtpServer } from "./testServer";

const PASSWORD = "secret-password";
const PASSWORD_ON_WIRE = Buffer.from(`\u0000user@example.com\u0000${PASSWORD}`).toString("base64");
const message: ProviderSendParams = {
  to: "to@example.com",
  subject: "件名",
  body: { html: "<p>本文</p>" },
  fromAddress: "from@example.com",
  fromName: "差出人",
};

const servers: TestSmtpServer[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
});

async function setup(script: SmtpScript = {}, options: { trust?: boolean; env?: Record<string, string | undefined> } = {}) {
  const server = await startTestSmtpServer(script);
  servers.push(server);
  const env = { SMTP_HOST: "localhost", SMTP_PORT: String(server.port), SMTP_USER: "user@example.com", SMTP_PASSWORD: PASSWORD, ...options.env };
  const adapter = createSmtpAdapter({
    env: () => env,
    timeouts: { connectMs: 1000, greetingMs: 400, idleMs: 400 },
    ...(options.trust === false ? {} : { ca: TEST_CERT }),
  });
  return { server, adapter };
}

/** 失敗を受け取り、分類とパスワードの漏れを見る */
async function failureOf(promise: Promise<unknown>, kind: MailSendErrorKind): Promise<MailSendError> {
  let caught: unknown;
  await assert.rejects(promise, (error: unknown) => {
    caught = error;
    return true;
  });
  assert.ok(caught instanceof MailSendError, String(caught));
  assert.equal(caught.kind, kind, caught.message);
  assert.equal(caught.provider, "smtp");
  assert.equal(caught.status, null);
  const text = [caught.message, String(caught.cause ?? ""), JSON.stringify(caught.cause ?? null)].join("\n");
  assert.ok(!text.includes(PASSWORD) && !text.includes(PASSWORD_ON_WIRE), "パスワードが出ている");
  return caught;
}

test("送る: STARTTLS の後だけログインと送信をし、Message-ID を返す。冪等の鍵とタグは捨てる", async () => {
  const { server, adapter } = await setup();
  const result = await adapter.send({ ...message, replyTo: "reply@example.com", idempotencyKey: "delivery-1", tags: { delivery_id: "d-1" } });
  assert.equal(result.provider, "smtp");
  assert.match(result.providerMessageId ?? "", /^<[^>]+@example\.com>$/);
  assert.equal(server.mails.length, 1);
  const [mail] = server.mails;
  assert.match(mail.from, /^MAIL FROM:<from@example\.com>/);
  assert.deepEqual(mail.to, ["RCPT TO:<to@example.com>"]);
  assert.ok(mail.data.includes(`Message-ID: ${result.providerMessageId}`));
  assert.match(mail.data, /^Reply-To: reply@example\.com$/m);
  assert.doesNotMatch(mail.data, /delivery-1|delivery_id/);
  const plain = server.commands.filter((command) => !command.secure).map((command) => command.line.split(" ")[0]);
  assert.deepEqual(plain, ["EHLO", "STARTTLS"]);
});

test("本文: react は描いて送り、text は html の時だけ付く", async () => {
  const { server, adapter } = await setup();
  await adapter.send({ ...message, body: { react: createElement("p", null, "react body") } });
  await adapter.send({ ...message, body: { html: "<p>html body</p>", text: "text body" } });
  assert.match(server.mails[0].data, /react body/);
  assert.doesNotMatch(server.mails[0].data, /text\/plain/);
  assert.match(server.mails[1].data, /text\/plain[\s\S]*text body[\s\S]*text\/html[\s\S]*html body/);
  // 1 通 = 1 接続
  assert.equal(server.connections(), 2);
});

test("暗号化: STARTTLS を断られたら、資格も本文も送らない", async () => {
  const { server, adapter } = await setup({ starttls: "454 TLS not available" });
  await failureOf(adapter.send(message), "transient");
  assert.deepEqual(server.commands.map((command) => command.line.split(" ")[0]), ["EHLO", "STARTTLS"]);
  assert.equal(server.mails.length, 0);
});

test("暗号化: 確かめられない証明書のサーバーへは送らない", async () => {
  const { server, adapter } = await setup({}, { trust: false });
  await failureOf(adapter.send(message), "transient");
  assert.ok(server.commands.every((command) => !command.secure));
  assert.equal(server.mails.length, 0);
});

test("分類: 応答のある失敗は 4xx = transient・5xx = permanent(どの段でも)", async () => {
  const cases: [SmtpScript, MailSendErrorKind][] = [
    [{ greeting: "421 busy" }, "transient"],
    [{ greeting: "554 no service" }, "permanent"],
    [{ auth: "454 try later" }, "transient"],
    [{ mailFrom: "451 try later" }, "transient"],
    [{ mailFrom: "550 sender refused" }, "permanent"],
    [{ rcptTo: "450 greylisted" }, "transient"],
    [{ rcptTo: "550 no such user" }, "permanent"],
    [{ dataEnd: "452 full" }, "transient"],
    [{ dataEnd: "421 closing" }, "transient"],
    [{ dataEnd: "554 refused" }, "permanent"],
  ];
  for (const [script, kind] of cases) {
    const { adapter } = await setup(script);
    const error = await failureOf(adapter.send(message), kind);
    assert.match(error.message, /^メール送信に失敗しました（SMTP）: /, JSON.stringify(script));
  }
});

test("分類: 送る段の前の無応答・切断・つながらないは transient", async () => {
  for (const script of [{ greeting: "hang" }, { greeting: "close" }, { starttls: "hang" }, { auth: "hang" }, { auth: "close" }] satisfies SmtpScript[]) {
    const { server, adapter } = await setup(script);
    await failureOf(adapter.send(message), "transient");
    assert.equal(server.mails.length, 0, JSON.stringify(script));
  }
  const { server, adapter } = await setup();
  await server.close();
  await failureOf(adapter.send(message), "transient");
});

test("分類: 本文を渡した後の無応答・切断は unknown(受け付けた後かもしれない)", async () => {
  for (const dataEnd of ["hang", "close"] as const) {
    const { server, adapter } = await setup({ dataEnd });
    await failureOf(adapter.send(message), "unknown");
    assert.equal(server.mails.length, 1);
  }
});

test("ログインの失敗: 資格を写して返すサーバーの文を載せず、応答の番号だけを言う", async () => {
  const { adapter } = await setup({ auth: `535 bad command AUTH PLAIN ${PASSWORD_ON_WIRE}` });
  const error = await failureOf(adapter.send(message), "permanent");
  assert.match(error.message, /ログインできません\(応答 535\)/);
  assert.equal(error.cause, undefined);
});

test("宛先と送信元: 1 件に読めない字はつながずに permanent", async () => {
  const { server, adapter } = await setup();
  const bad = ["a@example.com, b@example.com", "a@example.com\r\nRCPT TO:<b@example.com>", "<a@example.com>", "A <a@example.com>", "a@b@example.com", "no-at", ""];
  for (const address of bad) {
    await failureOf(adapter.send({ ...message, to: address }), "permanent");
    await failureOf(adapter.send({ ...message, fromAddress: address }), "permanent");
  }
  assert.equal(server.connections(), 0);
});

test("題名・名前・ヘッダの改行で、ヘッダも宛先も増えない", async () => {
  const { server, adapter } = await setup();
  const inject = "x\r\nBcc: evil@example.com\r\n\r\ninjected";
  await adapter.send({
    ...message,
    subject: inject,
    fromName: inject,
    headers: { "List-Unsubscribe": "<https://example.com/u>", "X-Note": inject, Cc: "copy@example.com" },
  });
  const [mail] = server.mails;
  assert.deepEqual(mail.to, ["RCPT TO:<to@example.com>"]);
  const head = mail.data.slice(0, mail.data.indexOf("\r\n\r\n"));
  assert.doesNotMatch(head, /^(Bcc|injected)/im);
  assert.match(head, /^List-Unsubscribe: <https:\/\/example\.com\/u>$/m);
});

test("env: 足りない名前を全部言い(値は出さない)、番号でない SMTP_PORT も足りない扱い", async () => {
  const empty = createSmtpAdapter({ env: () => ({}) });
  assert.deepEqual(empty.isConfigured(), { configured: false, missing: ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"] });
  await assert.rejects(empty.send(message), (error: unknown) => {
    assert.ok(error instanceof MailNotConfiguredError);
    assert.equal(error.message, "SMTP_HOST・SMTP_USER・SMTP_PASSWORD が設定されていません。環境変数を確認してください。");
    assert.equal(error.implementation, "smtp");
    assert.deepEqual(error.missing, ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"]);
    return true;
  });
  const filled = { SMTP_HOST: "smtp.example.com", SMTP_USER: "u", SMTP_PASSWORD: "p" };
  assert.deepEqual(createSmtpAdapter({ env: () => filled }).isConfigured(), { configured: true });
  for (const SMTP_PORT of ["abc", "0", "70000"]) {
    assert.deepEqual(createSmtpAdapter({ env: () => ({ ...filled, SMTP_PORT }) }).isConfigured(), { configured: false, missing: ["SMTP_PORT"] });
  }
});
