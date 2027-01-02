// src/lib/mail/contract.test.ts
//
// 口 mail の契約(./contract.ts)を、上流の 3 つの実装と fake に流す(外部通信なし)。
// - Resend・SendGrid: SDK を偽物に差し替え、SDK へ渡った物を届いた物として読む
// - SMTP: 手元の SMTP サーバー(./smtp/testServer.ts)と本当に話し、届いた生のメールを読む
// - フォークの実装: 上流に無い名前でも、型どおりに書けて契約を通る
// - 契約そのもの: 分類を間違える実装を落とす
// - 差し替え口: setMailAdapterOverride で send() の先に fake が入り、null で選んだ実装に戻る
// 実行: pnpm test src/lib/mail/contract.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, type ReactElement } from "react";

import { render } from "@react-email/render";

import type { MailAdapter, ProviderSendParams } from "./adapter";
import type { ContractFailure, ContractMail, MailContractSubject } from "./contract";
import { TEST_CERT, startTestSmtpServer, type SmtpScript, type TestSmtpServer } from "./smtp/testServer";

type ResendPayload = { to: string; from: string; subject: string; html?: string; react?: ReactElement; text?: string; replyTo?: string; headers?: Record<string, string> };
type SendGridPayload = Omit<ResendPayload, "from" | "react"> & { from: string | { email: string } };

const resendInbox: ResendPayload[] = [];
let resendFailure: { name: string; statusCode: number | null; message: string } | null = null;
mock.module(require.resolve("resend"), {
  namedExports: {
    Resend: class {
      emails = {
        send: async (payload: ResendPayload) => {
          if (resendFailure) return { data: null, error: resendFailure };
          resendInbox.push(payload);
          return { data: { id: "re_1" }, error: null };
        },
      };
    },
  },
});

const sendgridInbox: SendGridPayload[] = [];
let sendgridFailure: Error | null = null;
mock.module("@sendgrid/mail", {
  defaultExport: {
    setApiKey: () => {},
    send: async (payload: SendGridPayload) => {
      if (sendgridFailure) throw sendgridFailure;
      sendgridInbox.push(payload);
      return [{ statusCode: 202, headers: { "x-message-id": "sg_1" }, body: "" }, {}];
    },
  },
});

// 差し替え口の検査で「選んだ実装」を見分ける印
const selectedCalls: ProviderSendParams[] = [];
mock.module("./extensions/mail", {
  namedExports: {
    adapter: {
      isConfigured: () => ({ configured: true }),
      send: async (params: ProviderSendParams) => {
        selectedCalls.push(params);
        return { provider: "resend", providerMessageId: "selected" };
      },
    } satisfies MailAdapter,
    selected: "resend",
    compat: { from: "env", name: "MAIL_PROVIDER", map: { resend: "resend" }, default: "resend" },
  },
});

let contract: typeof import("./contract");
let fakeModule: typeof import("./fake");
let resend: MailAdapter;
let sendgrid: MailAdapter;
let createSmtpAdapter: typeof import("./smtp/createSmtpAdapter").createSmtpAdapter;
let reactBody: ReactElement;
let smtpServer: TestSmtpServer | null = null;

before(async () => {
  delete process.env.MAIL_PROVIDER;
  process.env.RESEND_API_KEY = "re_key";
  process.env.SENDGRID_API_KEY = "sg_key";
  contract = await import("./contract");
  fakeModule = await import("./fake");
  resend = (await import("./plugs/mail/resend")).adapter;
  sendgrid = (await import("./plugs/mail/sendgrid")).adapter;
  ({ createSmtpAdapter } = await import("./smtp/createSmtpAdapter"));
  reactBody = createElement("p", null, contract.CONTRACT_REACT_TEXT);
});

after(async () => {
  await smtpServer?.close();
});

/** "名前 <アドレス>" かアドレスだけの字からアドレスを取る */
const addressOf = (text: string) => /<([^>]+)>/.exec(text)?.[1] ?? text.trim();

/** SDK へ渡った物 → 届いたメール(react は SDK が描く物なので、ここで描く) */
async function fromPayload(payload: ResendPayload | SendGridPayload): Promise<ContractMail> {
  const react = "react" in payload ? payload.react : undefined;
  return {
    to: [payload.to],
    fromAddress: typeof payload.from === "string" ? addressOf(payload.from) : payload.from.email,
    subject: payload.subject,
    html: react ? await render(react) : (payload.html ?? ""),
    text: payload.text,
    replyTo: payload.replyTo,
    headers: payload.headers ?? {},
  };
}

/** 契約の字が読める分だけの、生のメールの読み手 */
function readPart(raw: string): { headers: Record<string, string>; parts: { type: string; body: string }[] } {
  const split = raw.indexOf("\r\n\r\n");
  const headers: Record<string, string> = {};
  for (const line of raw.slice(0, split).replace(/\r\n[ \t]+/g, " ").split("\r\n")) {
    const colon = line.indexOf(":");
    headers[line.slice(0, colon)] = line.slice(colon + 1).trim();
  }
  const body = raw.slice(split + 4);
  const type = headers["Content-Type"] ?? "text/plain";
  const boundary = /boundary="?([^";]+)"?/.exec(type)?.[1];
  if (boundary) {
    const inner = body.split(`--${boundary}`).slice(1, -1);
    return { headers, parts: inner.flatMap((part) => readPart(part.replace(/^\r\n/, "")).parts) };
  }
  const encoding = (headers["Content-Transfer-Encoding"] ?? "7bit").toLowerCase();
  const decoded =
    encoding === "base64"
      ? Buffer.from(body, "base64").toString("utf8")
      : encoding === "quoted-printable"
        ? body.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
        : body;
  return { headers, parts: [{ type: type.split(";")[0], body: decoded }] };
}

/** 契約を流し、落ちた件・飛ばした件が無いことを見る */
async function expectPass(subject: MailContractSubject): Promise<void> {
  const report = await contract.mailContract.run(subject);
  assert.equal(report.results.length, contract.mailContract.cases.length);
  assert.deepEqual(report.results.filter((result) => result.status !== "pass"), []);
}

test("resend は契約を満たす", async () => {
  const failures: Record<ContractFailure, NonNullable<typeof resendFailure>> = {
    refused: { name: "validation_error", statusCode: 422, message: "Invalid `to`" },
    busy: { name: "rate_limit_exceeded", statusCode: 429, message: "Too many requests" },
    noAnswer: { name: "application_error", statusCode: null, message: "Unable to fetch data" },
    unreachable: { name: "application_error", statusCode: null, message: "Unable to fetch data" },
  };
  await expectPass({
    ...resend,
    provider: "resend",
    reactBody,
    received: () => Promise.all(resendInbox.map(fromPayload)),
    failNext: (failure) => void (resendFailure = failures[failure]),
    reset: () => {
      resendInbox.length = 0;
      resendFailure = null;
    },
  });
});

test("sendgrid は契約を満たす", async () => {
  const codes: Record<ContractFailure, number | string> = { refused: 400, busy: 429, noAnswer: "ECONNABORTED", unreachable: "ECONNREFUSED" };
  await expectPass({
    ...sendgrid,
    provider: "sendgrid",
    reactBody,
    received: () => Promise.all(sendgridInbox.map(fromPayload)),
    failNext: (failure) => void (sendgridFailure = Object.assign(new Error(failure), { code: codes[failure] })),
    reset: () => {
      sendgridInbox.length = 0;
      sendgridFailure = null;
    },
  });
});

test("smtp は契約を満たす(手元のサーバーと話す)", async () => {
  const script: SmtpScript = {};
  const server = await startTestSmtpServer(script);
  smtpServer = server;
  const env = { SMTP_HOST: "localhost", SMTP_PORT: String(server.port), SMTP_USER: "user", SMTP_PASSWORD: "password" };
  await expectPass({
    ...createSmtpAdapter({ env: () => env, ca: TEST_CERT, timeouts: { connectMs: 1000, greetingMs: 400, idleMs: 400 } }),
    provider: "smtp",
    reactBody,
    received: () =>
      server.mails.map((mail) => {
        const { headers, parts } = readPart(mail.data);
        const bodyOf = (type: string) => parts.find((part) => part.type === type)?.body;
        return {
          to: mail.to.map(addressOf),
          fromAddress: addressOf(headers.From),
          subject: headers.Subject,
          html: bodyOf("text/html") ?? "",
          text: bodyOf("text/plain"),
          replyTo: headers["Reply-To"],
          headers,
        };
      }),
    failNext: (failure) => {
      if (failure === "refused") script.rcptTo = "550 no such user";
      if (failure === "busy") script.mailFrom = "451 try later";
      if (failure === "noAnswer") script.dataEnd = "hang";
      // 誰も聞いていない port
      if (failure === "unreachable") env.SMTP_PORT = "1";
    },
    reset: () => {
      server.mails.length = 0;
      delete script.rcptTo;
      delete script.mailFrom;
      delete script.dataEnd;
      env.SMTP_PORT = String(server.port);
    },
  });
});

/** fake を契約の組にする */
function fakeSubject(kinds: Partial<Record<ContractFailure, "transient" | "permanent" | "unknown">> = {}): MailContractSubject {
  const fake = fakeModule.createFakeMail();
  const all = { refused: "permanent", busy: "transient", noAnswer: "unknown", unreachable: "transient", ...kinds } as const;
  return {
    ...fake.adapter,
    provider: "fake",
    reactBody,
    received: () =>
      Promise.all(
        fake.sent.map(async ({ to, fromAddress, subject, body, replyTo, headers }) => ({
          to: [to],
          fromAddress,
          subject,
          html: "react" in body ? await render(body.react) : body.html,
          text: "react" in body ? undefined : body.text,
          replyTo,
          headers: headers ?? {},
        })),
      ),
    failNext: (failure) => fake.failNext(all[failure]),
    reset: () => fake.reset(),
  };
}

test("fake は契約を満たす", async () => {
  await expectPass(fakeSubject());
});

test("上流に無い名前の実装(フォークの実装)も契約を満たす", async () => {
  const provider = "acme-mail";
  const subject = fakeSubject();
  const { MailSendError } = await import("./errors");
  await expectPass({
    ...subject,
    provider,
    async send(params) {
      try {
        return { ...(await subject.send(params)), provider };
      } catch (error) {
        if (!(error instanceof MailSendError)) throw error;
        throw new MailSendError({ message: error.message, kind: error.kind, provider, status: error.status });
      }
    },
  });
});

test("契約は分類を間違える実装を落とす(返事が無いのに transient = 二重に送る実装)", async () => {
  const report = await contract.mailContract.run(fakeSubject({ noAnswer: "transient" }));
  const failed = report.results.filter((result) => result.status === "fail");
  assert.equal(failed.length, 1);
  assert.match(failed[0].name, /unknown/);
});

test("差し替え口: send() の先に fake が入り、失敗は次の 1 回だけ、null で選んだ実装に戻る", async () => {
  const { send } = await import("./send");
  const { setMailAdapterOverride } = await import("./override");
  const { MailSendError } = await import("./errors");
  const fake = fakeModule.createFakeMail();
  const options = { to: "to@example.com", subject: "s", html: "<p>x</p>" };
  setMailAdapterOverride(fake.adapter);
  try {
    fake.failNext("transient");
    await assert.rejects(send(options), (error: unknown) => error instanceof MailSendError && error.kind === "transient" && error.provider === "fake");
    assert.equal((await send(options)).provider, "fake");
    assert.equal(fake.sent.length, 1);
    assert.equal(fake.sent[0].to, options.to);
    assert.equal(selectedCalls.length, 0);
  } finally {
    setMailAdapterOverride(null);
  }
  assert.equal((await send(options)).providerMessageId, "selected");
  assert.equal(selectedCalls.length, 1);
});
