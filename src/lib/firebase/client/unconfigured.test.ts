// src/lib/firebase/client/unconfigured.test.ts
//
// クライアント側 Firebase が未設定（設定の apiKey / projectId が空 = NEXT_PUBLIC_FIREBASE_* が空）のときの契約の検査（Firebase 不要）。
// import だけでは落ちず、`auth` / `fstore` に触れた時点で FirebaseNotConfiguredError("client") を投げる。
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";

import { withAppEnv } from "@/lib/appEnv";

import { FirebaseNotConfiguredError } from "../errors";

// 設定を未設定(公開の値が空)に差し替える(.env の値に左右されない)
mock.module("../config", {
  namedExports: {
    firebaseConfig: {
      apiKey: "",
      authDomain: "",
      projectId: "",
      storageBucket: "",
      messagingSenderId: "",
      appId: "",
      measurementId: "",
      serviceAccountKey: () => undefined,
    },
  },
});

let client: typeof import("./app");
before(async () => {
  client = await import("./app");
});

function assertNotConfigured(run: () => unknown) {
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof FirebaseNotConfiguredError);
    assert.equal(error.side, "client");
    return true;
  });
}

test("未設定なら import は落ちず、isFirebaseClientConfigured は false", () => {
  assert.equal(client.isFirebaseClientConfigured(), false);
});

test("未設定の fstore は触れた時点で FirebaseNotConfiguredError(client) を投げる", async () => {
  assertNotConfigured(() => (client.fstore as unknown as { type: unknown }).type);
  // SDK 関数に渡しても接続を待たずに同じエラーで止まる
  const { collection } = await import("firebase/firestore");
  assertNotConfigured(() => collection(client.fstore, "chat_rooms"));
});

test("未設定の auth は触れた時点で FirebaseNotConfiguredError(client) を投げる", () => {
  assertNotConfigured(() => client.auth.currentUser);
});

test("then とシンボルのキーは素通しする（await やログ出力で落ちない）", () => {
  assert.equal((client.fstore as unknown as { then: unknown }).then, undefined);
  assert.equal((client.fstore as unknown as Record<symbol, unknown>)[Symbol.toStringTag], undefined);
});

test("足りない env の案内は開発中のブラウザのコンソールに 1 回だけ出る(本番・サーバーでは出ない)", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const touch = () => assertNotConfigured(() => client.auth.currentUser);
  withAppEnv("development", touch);
  assert.equal(warn.mock.callCount(), 0, "window が無い");
  const g = globalThis as Record<string, unknown>;
  g.window = {};
  try {
    withAppEnv("production", touch);
    assert.equal(warn.mock.callCount(), 0, "本番");
    withAppEnv("development", () => {
      touch();
      touch();
    });
  } finally {
    delete g.window;
  }
  assert.equal(warn.mock.callCount(), 1);
  assert.match(String(warn.mock.calls[0].arguments[0]), /NEXT_PUBLIC_FIREBASE_/);
});
