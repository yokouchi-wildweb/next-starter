// src/domains/core/auth/services/server/sendMailMessage.test.ts
// 認証のメールの送れなかった理由の文(偽物の messagingService、DB 不要): unknown だけにしない・理由の種類の語・宛先を入れない
// 実行: pnpm test src/domains/core/auth/services/server/sendMailMessage.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

type Result = { status: string; deliveries: Array<{ channel: string; status: string; reason: string | null }> };
const state = { result: { status: "completed", deliveries: [] } as Result };
mock.module("@/domains/core/messaging/services/server", {
  namedExports: { messagingService: { sendMessage: async () => state.result } },
});

let sendMailMessage: typeof import("./sendMailMessage").sendMailMessage;
before(async () => {
  ({ sendMailMessage } = await import("./sendMailMessage"));
});

const send = () => sendMailMessage({} as never, "who@example.com", {});
const email = (status: string, reason: string | null = null) => ({ channel: "email", status, reason });

test("sent は投げない", async () => {
  state.result = { status: "completed", deliveries: [email("sent")] };
  await send();
});

test("unknown(送信チャンネル・鍵が無いなど)は理由の種類を名指し、unknown だけの文にしない・宛先を入れない", async () => {
  state.result = { status: "completed_with_failures", deliveries: [email("unknown")] };
  await assert.rejects(send(), (error: unknown) => {
    const message = (error as Error).message;
    return message !== "unknown" && message.includes("送信の結果が返りませんでした") && message.includes("鍵") && !message.includes("who@example.com");
  });
});

test("送らなかった理由(reason)はその語、配達の行が無ければ送信の状態", async () => {
  state.result = { status: "completed", deliveries: [email("suppressed", "suppression")] };
  await assert.rejects(send(), /送信停止の一覧.*suppressed: suppression/);
  state.result = { status: "completed_with_failures", deliveries: [email("failed")] };
  await assert.rejects(send(), /送り手がメールを受け付けませんでした/);
  state.result = { status: "disabled", deliveries: [] };
  await assert.rejects(send(), /止められています.*dispatch disabled/);
});
