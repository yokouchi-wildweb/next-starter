// タスク auth:phone-provider-unlink の中身の検査(提供元・DB なし。一覧・持ち主の確かめ・外す操作は偽物)
// 実行: pnpm test src/domains/core/auth/scripts/tasks/lib.phone-provider-unlink.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { TaskNotStartedError, TaskRerunnableError } from "@/lib/task";

import { type FailureStep, type ProviderAccount, parseArgs, unlinkPhoneProviders } from "./lib.phone-provider-unlink";
import { errorCodeOf } from "./lib.safeErrorCode";

type Account = ProviderAccount & { email: string; disabled: boolean; phoneNumber?: string; providerData: Array<{ providerId: string }> };

const PHONE = "+819012345678";

function account(uid: string, over: Partial<Account> = {}): Account {
  return { uid, email: `${uid}@example.com`, disabled: false, phoneNumber: PHONE, providerData: [{ providerId: "password" }, { providerId: "phone" }], ...over };
}
const withoutPhone = (uid: string) => account(uid, { phoneNumber: undefined, providerData: [{ providerId: "password" }] });

/** 誤りの文に番号・メール・id を入れた偽物の誤り(出力に出ないことを確かめる) */
const leaky = (uid: string, code?: string) => Object.assign(new Error(`${uid} ${uid}@example.com ${PHONE}`), code ? { code } : {});

function world(pages: Account[][], options: { args?: string[]; strangers?: string[]; ownershipFails?: string[]; unlinkFails?: Record<string, string>; listFailsAt?: number } = {}) {
  const unlinked: string[] = [];
  const failures: Array<{ step: FailureStep; code: string }> = [];
  const run = () =>
    unlinkPhoneProviders({
      ...parseArgs(options.args ?? ["--apply"]),
      listPage: async (pageToken) => {
        const index = pageToken ? Number(pageToken) : 0;
        if (index === options.listFailsAt) throw leaky("listed", "auth/internal-error");
        return { users: pages[index] ?? [], pageToken: index + 1 < pages.length ? String(index + 1) : undefined };
      },
      isAppAccount: async (uid) => {
        if (options.ownershipFails?.includes(uid)) throw new Error(`Failed query params: ${uid}`, { cause: leaky(uid, "57P01") });
        return !options.strangers?.includes(uid);
      },
      unlinkPhone: async (uid) => {
        const code = options.unlinkFails?.[uid];
        if (code) throw leaky(uid, code);
        unlinked.push(uid);
        const found = pages.flat().find((a) => a.uid === uid);
        assert.ok(found);
        found.phoneNumber = undefined;
        found.providerData = found.providerData.filter((p) => p.providerId !== "phone");
      },
      logFailure: (failure) => failures.push(failure),
    });
  return { run, unlinked, failures };
}

async function rerunnable(run: () => Promise<unknown>): Promise<TaskRerunnableError> {
  try {
    await run();
  } catch (error) {
    assert.ok(error instanceof TaskRerunnableError);
    return error;
  }
  return assert.fail("失敗で終わるはず");
}

test("2 ページを通して、利用者の物だけから外す。無効のアカウントも、番号か提供元の片方だけの物も対象", async () => {
  const pages = [
    [account("ours"), account("stranger"), withoutPhone("plain")],
    [account("disabled", { disabled: true }), account("numberOnly", { providerData: [] }), account("providerOnly", { phoneNumber: undefined })],
  ];
  const w = world(pages, { strangers: ["stranger"] });
  assert.deepEqual(await w.run(), { dryRun: false, seen: 6, withPhone: 5, unlinked: 4, notOurs: 1, gone: 0, failed: 0 });
  assert.deepEqual(w.unlinked, ["ours", "disabled", "numberOnly", "providerOnly"]);
  // もう一度打つと、利用者の物には何も残っていない
  assert.deepEqual(await w.run(), { dryRun: false, seen: 6, withPhone: 1, unlinked: 0, notOurs: 1, gone: 0, failed: 0 });
  assert.equal(w.unlinked.length, 4);
});

test("旗なしと --dry-run は書かず、外す予定の数を出す", async () => {
  for (const args of [[], ["--dry-run"], ["--", "--dry-run"]]) {
    const w = world([[account("ours"), account("stranger")]], { args, strangers: ["stranger"] });
    assert.deepEqual(await w.run(), { dryRun: true, seen: 2, withPhone: 2, wouldUnlink: 1, notOurs: 1, gone: 0, failed: 0 });
    assert.deepEqual(w.unlinked, []);
  }
});

test("--apply と --dry-run の両方・知らない引数は始める前に止まる(引数の値は文に出さない)", () => {
  assert.deepEqual(parseArgs(["--", "--apply"]), { dryRun: false });
  assert.throws(() => parseArgs(["--apply", "--dry-run"]), TaskNotStartedError);
  assert.throws(
    () => parseArgs(["--apply", PHONE]),
    (error) => error instanceof TaskNotStartedError && error.message.includes("使い方") && !error.message.includes(PHONE),
  );
});

test("途中の失敗と持ち主を確かめられない物は数えて続け、最後に打ち直せる失敗になる。消えていた物は失敗でない", async () => {
  const pages = [[account("first"), account("broken"), account("unknownOwner"), account("vanished"), account("last")]];
  const w = world(pages, { ownershipFails: ["unknownOwner"], unlinkFails: { broken: "auth/internal-error", vanished: "auth/user-not-found" } });
  const error = await rerunnable(w.run);
  assert.deepEqual(error.result, { dryRun: false, seen: 5, withPhone: 5, unlinked: 2, notOurs: 0, gone: 1, failed: 2 });
  assert.deepEqual(w.unlinked, ["first", "last"]);
  assert.deepEqual(w.failures, [
    { step: "unlink", code: "auth/internal-error" },
    { step: "ownership", code: "57P01" },
  ]);
  assertNoPersonalData([error.message, error.result, w.failures], pages);
});

test("一覧が 2 ページ目で取れない: そこまでの件数を持って打ち直せる失敗になる", async () => {
  const pages = [[account("first")], [account("second")]];
  const w = world(pages, { listFailsAt: 1 });
  const error = await rerunnable(w.run);
  assert.deepEqual(error.result, { dryRun: false, seen: 1, withPhone: 1, unlinked: 1, notOurs: 0, gone: 0, failed: 0 });
  assert.deepEqual(w.failures, [{ step: "list", code: "auth/internal-error" }]);
  assertNoPersonalData([error.message, error.result, w.failures], pages);
});

test("コードは決まった形だけを出す", () => {
  assert.equal(errorCodeOf({ errorInfo: { code: "auth/too-many-requests" } }), "auth/too-many-requests");
  assert.equal(errorCodeOf(leaky("x", "ECONNRESET")), "ECONNRESET");
  assert.equal(errorCodeOf(leaky("x", PHONE)), "unknown");
  assert.equal(errorCodeOf(leaky("x")), "unknown");
  assert.equal(errorCodeOf("text"), "unknown");
});

function assertNoPersonalData(output: unknown, pages: Account[][]): void {
  const text = JSON.stringify(output);
  assert.ok(!text.includes(PHONE) && !text.includes("@example.com"));
  for (const { uid } of pages.flat()) assert.ok(!text.includes(uid), uid);
}
