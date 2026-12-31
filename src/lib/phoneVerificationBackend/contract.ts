// src/lib/phoneVerificationBackend/contract.ts
// 口 phoneVerification の契約(defineBackendContract)。上流の実装・fake・フォークの実装が自分のテストから同じ契約を流す。
// サーバーと画面の実装を組で受け取り、画面の requestCode をサーバーの start に結んで端から端まで流す。
// コードを照合する所が画面(提供元)でもサーバーでも、呼び手から見た振る舞いが同じであることが契約

import assert from "node:assert/strict";

import { defineBackendContract } from "@/lib/backends/node";
import type { BackendAdapter } from "@/lib/backends";

import type {
  ConfirmedPhone,
  PhoneVerificationAdapter,
  PhoneVerificationChallenge,
  PhoneVerificationClientAdapter,
  PhoneVerificationOperations,
  PhoneVerificationProof,
} from "./adapter";
import { PhoneVerificationRejectedError, PhoneVerificationUnsupportedError, type PhoneVerificationRejectedReason } from "./errors";
import { createMemoryPhoneCodeStore } from "./memoryStore";

/** 契約を流す組(サーバーと画面の実装)。組そのものの isConfigured は契約の形のためで、見るのは両側の物 */
export type PhoneVerificationContractSubject = BackendAdapter & {
  server: PhoneVerificationAdapter;
  client: PhoneVerificationClientAdapter;
  /** その番号に最後に届いたコード(偽の SDK・偽の送信の受け皿から読む) */
  receivedCode(phoneNumber: string): string | Promise<string>;
};

const USER_ID = "contract-user";
const RESEND_AT = new Date("2100-01-01T00:00:00.000Z");
/** 届いたコードと必ず違うコード(コードは乱数なので、決まった値では偶然に当たりうる) */
const wrongCodeFor = (code: string) => `${code.slice(0, -1)}${(Number(code.slice(-1)) + 1) % 10}`;
const notAppAccount = { isAppAccount: async () => false };

/** コードの置き場つきの組。1 つの試しの start と confirm は同じ置き場を使う */
type Bound = Omit<PhoneVerificationContractSubject, "server"> & { server: PhoneVerificationOperations };
const bound = (subject: PhoneVerificationContractSubject): Bound => ({
  isConfigured: subject.isConfigured,
  client: subject.client,
  receivedCode: (phoneNumber) => subject.receivedCode(phoneNumber),
  server: subject.server.bind(createMemoryPhoneCodeStore()),
});

function start(subject: Bound, phoneNumber: string): Promise<PhoneVerificationChallenge> {
  return subject.client
    .bind({ requestCode: (phone) => subject.server.start({ userId: USER_ID, phoneNumber: phone, ip: null, resendAt: RESEND_AT }) })
    .start({ phoneNumber, container: "contract-container" });
}

/** コードを入れて確かめ終わるまで(画面 → サーバー) */
async function submit(
  subject: Bound,
  challenge: PhoneVerificationChallenge,
  phoneNumber: string,
  code: string,
): Promise<ConfirmedPhone> {
  const proof = await challenge.confirm(code);
  return subject.server.confirm({ userId: USER_ID, phoneNumber, proof });
}

const rejectedWith = (reason: PhoneVerificationRejectedReason) => (error: unknown) =>
  error instanceof PhoneVerificationRejectedError && error.reason === reason;

export const phoneVerificationContract = defineBackendContract<PhoneVerificationContractSubject>("phoneVerification", [
  {
    name: "isConfigured は両側とも同期で configured か足りない名前を返す",
    run({ server, client }) {
      for (const result of [server.isConfigured(), client.isConfigured()]) {
        assert.equal(typeof result.configured, "boolean");
        if (!result.configured) assert.ok(Array.isArray(result.missing));
      }
    },
  },
  {
    name: "サーバーの start の結果は JSON で往復できる",
    async run(pair) {
      const { server } = bound(pair);
      const started = await server.start({ userId: USER_ID, phoneNumber: "+819000000001", ip: "192.0.2.1", resendAt: RESEND_AT });
      assert.deepEqual(JSON.parse(JSON.stringify(started)), started);
      if (started.kind === "sent") {
        assert.ok(started.challengeId);
        assert.ok(!Number.isNaN(Date.parse(started.expiresAt)));
        assert.equal(started.resendAt, RESEND_AT.toISOString());
      }
    },
  },
  {
    name: "正しいコードで、確かめた番号が返る。discard は何度呼んでも投げない",
    async run(pair) {
      const subject = bound(pair);
      const phoneNumber = "+819000000002";
      const challenge = await start(subject, phoneNumber);
      const confirmed = await submit(subject, challenge, phoneNumber, await subject.receivedCode(phoneNumber));
      assert.equal(confirmed.phoneNumber, phoneNumber);
      await confirmed.discard(notAppAccount);
      await confirmed.discard(notAppAccount);
      challenge.clear();
    },
  },
  {
    name: "コードの誤りは invalid で拒み、同じ続きで打ち直せる",
    async run(pair) {
      const subject = bound(pair);
      const phoneNumber = "+819000000003";
      const challenge = await start(subject, phoneNumber);
      await assert.rejects(submit(subject, challenge, phoneNumber, wrongCodeFor(await subject.receivedCode(phoneNumber))), rejectedWith("invalid"));
      const confirmed = await submit(subject, challenge, phoneNumber, await subject.receivedCode(phoneNumber));
      assert.equal(confirmed.phoneNumber, phoneNumber);
      challenge.clear();
    },
  },
  {
    name: "別の番号の証しは mismatch で拒む",
    async run(pair) {
      const subject = bound(pair);
      const phoneNumber = "+819000000004";
      const challenge = await start(subject, phoneNumber);
      await assert.rejects(
        submit(subject, challenge, "+819000000005", await subject.receivedCode(phoneNumber)),
        rejectedWith("mismatch"),
      );
      challenge.clear();
    },
  },
  {
    name: "壊れた証しは invalid で拒み、扱わない種類の証しは PhoneVerificationUnsupportedError",
    async run(pair) {
      const { server } = bound(pair);
      const broken: PhoneVerificationProof[] = [
        { kind: "token", token: "not-a-token" },
        { kind: "code", challengeId: "missing", code: "000000" },
        { kind: "code", challengeId: "00000000-0000-4000-8000-000000000000", code: "000000" },
      ];
      let handled = 0;
      for (const proof of broken) {
        await assert.rejects(server.confirm({ userId: USER_ID, phoneNumber: "+819000000006", proof }), (error: unknown) => {
          if (error instanceof PhoneVerificationUnsupportedError) return true;
          handled++;
          return rejectedWith("invalid")(error);
        });
      }
      assert.ok(handled > 0, "no proof kind is handled");
    },
  },
  {
    name: "clear は何度呼んでもよく、その後の confirm は expired で拒む",
    async run(pair) {
      const subject = bound(pair);
      const phoneNumber = "+819000000007";
      const challenge = await start(subject, phoneNumber);
      challenge.clear();
      challenge.clear();
      await assert.rejects(challenge.confirm(await subject.receivedCode(phoneNumber)), rejectedWith("expired"));
    },
  },
  {
    name: "requestCode の誤りは start からそのまま出る(コードは送らない)",
    async run(pair) {
      const subject = bound(pair);
      const phoneNumber = "+819000000008";
      const refused = new Error("refused by the caller");
      const operations = subject.client.bind({
        requestCode: async () => {
          throw refused;
        },
      });
      await assert.rejects(operations.start({ phoneNumber, container: "contract-container" }), (error: unknown) => error === refused);
      await assert.rejects(async () => subject.receivedCode(phoneNumber));
    },
  },
]);
