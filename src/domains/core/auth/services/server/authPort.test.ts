// 提供元の口の見張りのテスト: どの場面の tx の段の中でも getAuthOperations は投げる(ProviderCallInSceneTxError、label を載せる)
import assert from "node:assert/strict";
import { test } from "node:test";

import { runInSceneTxStage } from "@/lib/scenes/server";

import { getAuthOperations, ProviderCallInSceneTxError } from "./authPort";

test("場面の tx の段の中では投げる(利用者の節目もほかの場面も)", async () => {
  for (const label of ["user.cleanup:auth/providerAccount", "wallet.balanceChanged:x/y"]) {
    await runInSceneTxStage(label, async () => {
      assert.throws(
        () => getAuthOperations(),
        (error: unknown) => error instanceof ProviderCallInSceneTxError && error.message.includes(label),
      );
    });
  }
});
