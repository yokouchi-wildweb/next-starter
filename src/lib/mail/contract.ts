// src/lib/mail/contract.ts
// 口 mail の契約(defineBackendContract)。上流の実装・fake・フォークの実装が自分のテストから同じ契約を流す。
// 見るのは呼び手から見た振る舞いだけ: 渡した物がそのまま 1 通届くか、失敗が MailSendError の 3 つの分類で返るか。
// - 字は英数字だけ(題名の符号化は実装の中の事)
// - 「env が無い時の送信」は入れない: 送る道具を使い回す実装では、流す順で結果が変わる(各実装のテストが見る)

import assert from "node:assert/strict";
import type { ReactElement } from "react";

import { defineBackendContract } from "@/lib/backends/node";

import type { MailAdapter, ProviderSendParams } from "./adapter";
import { MailSendError, type MailSendErrorKind } from "./errors";
import type { MailProvider } from "./provider";

/** 届いたメール(流す側が、業者へ渡った形・生のメールからこの形に直す) */
export type ContractMail = {
  to: string[];
  fromAddress: string;
  subject: string;
  html: string;
  /** 付いていなければ undefined */
  text?: string;
  replyTo?: string;
  /** 追加のヘッダ(少なくとも渡した物を含む) */
  headers: Readonly<Record<string, string>>;
};

/**
 * 次の 1 通の失敗の起こし方
 * - refused: 相手が断る(宛先・送信元が不正など、送り直しても通らない)
 * - busy: 相手が混んでいる(時間を置けば通る)
 * - noAnswer: 渡した後に返事が来ない(受け付けたか分からない)
 * - unreachable: 相手につながらない
 */
export type ContractFailure = "refused" | "busy" | "noAnswer" | "unreachable";

/** 契約を流す組(実装と、相手の側の仕掛け) */
export type MailContractSubject = MailAdapter & {
  /** 結果と誤りに書く自分の名前 */
  provider: MailProvider;
  /** 届いたメール(古い順) */
  received(): ContractMail[] | Promise<ContractMail[]>;
  failNext(failure: ContractFailure): void | Promise<void>;
  /** 届いた物と仕掛けを消す(件ごとに呼ぶ) */
  reset(): void | Promise<void>;
  /** 本文が CONTRACT_REACT_TEXT の React の部品(この入口は React を読まないので、流す側が作る) */
  reactBody: ReactElement;
};

/** reactBody に入れる字 */
export const CONTRACT_REACT_TEXT = "contract react text";

const BASE: ProviderSendParams = {
  to: "to@example.com",
  subject: "contract subject",
  body: { html: "<p>contract html</p>" },
  fromAddress: "from@example.com",
  fromName: "Contract",
};

/** 1 通送り、届いた 1 通を返す */
async function deliver(subject: MailContractSubject, params: Partial<ProviderSendParams> = {}): Promise<ContractMail> {
  await subject.reset();
  const result = await subject.send({ ...BASE, ...params });
  assert.equal(result.provider, subject.provider, "結果の provider");
  assert.ok(result.providerMessageId === null || (typeof result.providerMessageId === "string" && result.providerMessageId !== ""), "providerMessageId は空でない字か null");
  const mails = await subject.received();
  assert.equal(mails.length, 1, "届いた数");
  return mails[0];
}

/** 失敗を起こし、MailSendError の分類が許す物のどれかであることを見る */
async function failWith(subject: MailContractSubject, failure: ContractFailure, allowed: readonly MailSendErrorKind[]): Promise<void> {
  await subject.reset();
  await subject.failNext(failure);
  let caught: unknown = null;
  try {
    await subject.send(BASE);
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof MailSendError, `${failure}: MailSendError を投げる`);
  assert.ok(allowed.includes(caught.kind), `${failure}: 分類 ${caught.kind} は ${allowed.join("・")} でない`);
  assert.equal(caught.provider, subject.provider, `${failure}: 誤りの provider`);
  await subject.reset();
}

export const mailContract = defineBackendContract<MailContractSubject>("mail", [
  {
    name: "isConfigured は同期で configured か足りない名前を返す",
    run(subject) {
      const result = subject.isConfigured();
      assert.equal(typeof result.configured, "boolean");
      if (!result.configured) assert.ok(Array.isArray(result.missing));
    },
  },
  {
    name: "1 件の宛先へ 1 通だけ、送信元・題名・html が渡した通りに届く",
    async run(subject) {
      const mail = await deliver(subject);
      assert.deepEqual(mail.to, [BASE.to]);
      assert.equal(mail.fromAddress, BASE.fromAddress);
      assert.equal(mail.subject, BASE.subject);
      assert.ok(mail.html.includes("<p>contract html</p>"), "html");
      assert.equal(mail.text, undefined, "渡していない text は付かない");
      assert.equal(mail.replyTo, undefined, "渡していない返信先は付かない");
    },
  },
  {
    name: "text・返信先・追加のヘッダが届く",
    async run(subject) {
      const mail = await deliver(subject, {
        body: { html: "<p>contract html</p>", text: "contract text" },
        replyTo: "reply@example.com",
        headers: { "List-Unsubscribe": "<https://example.com/u>" },
      });
      assert.ok(mail.html.includes("<p>contract html</p>"), "html");
      assert.equal(mail.text?.trim(), "contract text");
      assert.equal(mail.replyTo, "reply@example.com");
      assert.equal(mail.headers["List-Unsubscribe"], "<https://example.com/u>");
    },
  },
  {
    name: "react の本文は html に描かれて届く",
    async run(subject) {
      const mail = await deliver(subject, { body: { react: subject.reactBody } });
      assert.ok(mail.html.includes(CONTRACT_REACT_TEXT));
    },
  },
  {
    name: "冪等の鍵とタグを渡しても送れる(使うかは実装しだい)",
    async run(subject) {
      await deliver(subject, { idempotencyKey: "contract-1", tags: { delivery_id: "contract-1" } });
    },
  },
  { name: "相手が断った送信は permanent", run: (subject) => failWith(subject, "refused", ["permanent"]) },
  { name: "相手が混んでいる時は transient", run: (subject) => failWith(subject, "busy", ["transient"]) },
  { name: "渡した後に返事が無ければ unknown(二重に送らないため)", run: (subject) => failWith(subject, "noAnswer", ["unknown"]) },
  { name: "つながらない時は permanent にしない", run: (subject) => failWith(subject, "unreachable", ["transient", "unknown"]) },
]);
