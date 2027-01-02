// src/lib/routeFactory/maintenance.test.mts
// メンテナンス中、全 Factory の土台が書く経路を宣言で止めること(通常の段と厳しい段)。厳しい段の要求は DB の凍結の中で走り、
// DB の層が断った誤り(WriteFrozenError)は止めた時と同じ見せ方になること。
// 実行: pnpm test src/lib/routeFactory/maintenance.test.mts
import assert from "node:assert/strict";
import { mock, test } from "node:test";

import nextServer, { NextRequest } from "next/server";

// 入口の芯は最初に next/server の connection() を待つ。Next のリクエストの外(ここ)では throw するので空にする
mock.module("next/server", { namedExports: { ...nextServer, connection: async () => {} } });

const { createRouteFactories } = await import("./createRouteFactories.ts");
const { MAINTENANCE_CODE } = await import("@/lib/errors");
const { isWriteFrozen, runLossyWrite, WriteFrozenError } = await import("@/lib/drizzle");

type User = { userId: string; role: string; status: string; isDemo: boolean };

const admin: User = { userId: "a1", role: "admin", status: "active", isDemo: false };
const suspendedAdmin: User = { ...admin, status: "suspended" };
const member: User = { userId: "u1", role: "user", status: "active", isDemo: false };

type Level = "normal" | "strict" | null;

function factories(opts: { level: Level; user: User | null; counter?: { activeLevel: number; resolveUser: number }; onServerError?: () => Promise<void>; routeSetting?: (request: { method: string; pathname: string }) => "pass" | "stop" | null }) {
  const counter = opts.counter ?? { activeLevel: 0, resolveUser: 0 };
  return createRouteFactories<Record<string, unknown>, any, any, any>({
    rateLimit: { checkRateLimit: async () => ({ allowed: true, resetAt: new Date() }) },
    user: {
      resolveUser: async () => {
        counter.resolveUser += 1;
        return opts.user;
      },
      resolveTokenSession: async () => null,
      evaluateAccess: () => "granted",
      availableStatuses: ["active"],
    },
    device: {
      authenticateRequestDevice: async () => null,
      syncPairedDeviceCookie: (response) => response,
      checkPairedDeviceRateLimit: async () => null,
      pairedDeviceErrorResponse: () => null,
    },
    // 汎用 CRUD の行は認可(登録表の行・access・空のサービス)を通るだけの形
    domains: { x: { service: async () => ({}) as never, access: { read: "public", write: "public" }, table: "x", idColumn: "id" } } as never,
    maintenance: {
      activeLevel: async () => {
        counter.activeLevel += 1;
        return opts.level;
      },
      canBypass: (user: User | null) => user?.role === "admin",
      pagePath: "/maintenance",
      ...(opts.routeSetting ? { routeSetting: opts.routeSetting } : {}),
    },
    ...(opts.onServerError ? { serverError: { onServerError: opts.onServerError } } : {}),
  });
}

const call = (route: (req: NextRequest, ctx: { params: Promise<object> }) => Promise<Response>, method: string) =>
  route(new NextRequest("http://localhost/api/x", { method }), { params: Promise.resolve({}) });

const ok = async () => ({ done: true });

test("期間中、書き込みのメソッド(POST・PUT・PATCH・DELETE)は 503 + code maintenance で止まり、ハンドラは呼ばれない", async () => {
  let called = 0;
  const route = factories({ level: "normal", user: member }).createApiRoute(
    { operation: "x", operationType: "write", access: "public" },
    async () => {
      called += 1;
      return { done: true };
    },
  );
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const res = await call(route, method);
    assert.equal(res.status, 503, method);
    const body = await res.json();
    assert.equal(body.code, MAINTENANCE_CODE);
    assert.equal(typeof body.message, "string");
  }
  assert.equal(called, 0);
});

test("宣言の無い GET・HEAD・OPTIONS は読む経路として通る(段は要求ごとに 1 回読む)", async () => {
  const counter = { activeLevel: 0, resolveUser: 0 };
  const route = factories({ level: "normal", user: member, counter }).createApiRoute(
    { operation: "x", operationType: "read", access: "public", user: "skip" },
    ok,
  );
  for (const method of ["GET", "HEAD", "OPTIONS"]) {
    assert.equal((await call(route, method)).status, 200, method);
  }
  assert.equal(counter.activeLevel, 3);
});

test("期間の外は書き込みも通る", async () => {
  const route = factories({ level: null, user: member }).createApiRoute(
    { operation: "x", operationType: "write", access: "public" },
    ok,
  );
  assert.equal((await call(route, "POST")).status, 200);
});

test("バイパスできる利用者(管理者)は通り、利用できない status の管理者は止まる", async () => {
  const config = { operation: "x", operationType: "write", access: "authenticated" } as const;
  assert.equal((await call(factories({ level: "normal", user: admin }).createApiRoute(config, ok), "POST")).status, 200);
  // 認可は通す束(evaluateAccess = granted)でも、バイパスは利用できる status の利用者だけ(proxy と同じ)
  assert.equal(
    (await call(factories({ level: "normal", user: suspendedAdmin }).createApiRoute(config, ok), "POST")).status,
    503,
  );
});

test('通常の段: maintenance: "pass" と "always" を宣言したルートは通り、凍結しない', async () => {
  const f = factories({ level: "normal", user: member });
  let frozen: boolean | null = null;
  const pass = f.createApiRoute({ operation: "x", operationType: "write", access: "public", maintenance: "pass" }, async () => {
    frozen = isWriteFrozen();
    return { done: true };
  });
  assert.equal((await call(pass, "POST")).status, 200);
  assert.equal(frozen, false);
  const always = f.createApiRoute({ operation: "x", operationType: "write", access: "public", maintenance: "always" }, ok);
  assert.equal((await call(always, "POST")).status, 200);
});

test('厳しい段: "pass" のルートもバイパスできる管理者も 503、"always" だけ凍結の許しの中で通る', async () => {
  const f = factories({ level: "strict", user: admin });
  const plain = f.createApiRoute({ operation: "x", operationType: "write", access: "authenticated" }, ok);
  // 厳しい段ではバイパスを確かめない(管理者でも止まる)
  assert.equal((await call(plain, "POST")).status, 503);
  const pass = f.createApiRoute({ operation: "x", operationType: "write", access: "public", maintenance: "pass" }, ok);
  const res = await call(pass, "POST");
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, MAINTENANCE_CODE);
  let frozen: boolean | null = null;
  const always = f.createApiRoute({ operation: "x", operationType: "write", access: "public", maintenance: "always" }, async () => {
    frozen = isWriteFrozen();
    return { done: true };
  });
  assert.equal((await call(always, "POST")).status, 200);
  assert.equal(frozen, false);
});

test("厳しい段: 宣言の無い GET は通り、ハンドラは DB の凍結の中で走る。期間の外は書き込みも通る", async () => {
  let frozen: boolean | null = null;
  const read = factories({ level: "strict", user: member }).createApiRoute(
    { operation: "x", operationType: "read", access: "public", user: "skip" },
    async () => {
      frozen = isWriteFrozen();
      return { done: true };
    },
  );
  assert.equal((await call(read, "GET")).status, 200);
  assert.equal(frozen, true);
  const write = factories({ level: null, user: member }).createApiRoute({ operation: "x", operationType: "write", access: "public" }, ok);
  assert.equal((await call(write, "POST")).status, 200);
});

test('user: "skip" のルートはバイパスにも利用者を解かない(管理者の Cookie でも止まる)', async () => {
  const counter = { activeLevel: 0, resolveUser: 0 };
  const route = factories({ level: "normal", user: admin, counter }).createApiRoute(
    { operation: "x", operationType: "write", access: "public", user: "skip" },
    ok,
  );
  assert.equal((await call(route, "POST")).status, 503);
  assert.equal(counter.resolveUser, 0);
});

test("本人専用・汎用 CRUD・端末の Factory も同じ土台で止まる", async () => {
  const f = factories({ level: "normal", user: member });
  const me = f.createMeRoute({ operation: "me", operationType: "write" }, ok);
  assert.equal((await call(me, "POST")).status, 503);
  const domain = f.createDomainRoute({ operation: "d", operationType: "write", crudOp: "create" }, ok);
  assert.equal(
    (await domain(new NextRequest("http://localhost/api/x", { method: "POST" }), { params: Promise.resolve({ domain: "x" }) })).status,
    503,
  );
  const device = f.createDeviceRoute({ operation: "dev", operationType: "write" }, ok);
  assert.equal((await call(device, "POST")).status, 503);
});

test("口の無い束はメンテナンスで止めない(今の通り)", async () => {
  const f = createRouteFactories<Record<string, unknown>, any, any, any>({
    rateLimit: { checkRateLimit: async () => ({ allowed: true, resetAt: new Date() }) },
    user: {
      resolveUser: async () => member,
      resolveTokenSession: async () => null,
      evaluateAccess: () => "granted",
      availableStatuses: ["active"],
    },
    device: {
      authenticateRequestDevice: async () => null,
      syncPairedDeviceCookie: (response) => response,
      checkPairedDeviceRateLimit: async () => null,
      pairedDeviceErrorResponse: () => null,
    },
    domains: {},
  });
  const route = f.createApiRoute({ operation: "x", operationType: "write", access: "public" }, ok);
  assert.equal((await call(route, "POST")).status, 200);
});

test("GET で書く宣言 { write, display }: 通常の段は write で決まり、厳しい段はいつも止まる。display で見せ方が変わる", async () => {
  const page = { write: "pass", display: "page" } as const;
  const json = { write: "stop", display: "json" } as const;
  const normal = factories({ level: "normal", user: member });
  assert.equal((await call(normal.createApiRoute({ operation: "x", operationType: "write", access: "public", maintenance: page }, ok), "GET")).status, 200);
  assert.equal((await call(normal.createApiRoute({ operation: "x", operationType: "write", access: "public", maintenance: json }, ok), "GET")).status, 503);

  const strict = factories({ level: "strict", user: admin });
  const redirected = await call(strict.createApiRoute({ operation: "x", operationType: "write", access: "public", maintenance: page }, ok), "GET");
  assert.equal(redirected.status, 303);
  assert.equal(redirected.headers.get("location"), "http://localhost/maintenance");
  const stopped = await call(strict.createApiRoute({ operation: "x", operationType: "write", access: "public", maintenance: json }, ok), "GET");
  assert.equal(stopped.status, 503);
  assert.equal((await stopped.json()).code, MAINTENANCE_CODE);
});

test("住所ごとの設定(routeSetting): 通常の段の書く経路で、足した物は通り外した物は止まる。null は宣言のまま", async () => {
  const asked: string[] = [];
  const answer = (value: "pass" | "stop" | null) => (request: { method: string; pathname: string }) => {
    asked.push(`${request.method} ${request.pathname}`);
    return value;
  };
  const base = { operation: "x", operationType: "write", access: "public" } as const;
  const at = (level: Level, value: "pass" | "stop" | null, user: User = member) => factories({ level, user, routeSetting: answer(value) });

  assert.equal((await call(at("normal", "pass").createApiRoute(base, ok), "POST")).status, 200);
  assert.deepEqual(asked, ["POST /api/x"]);
  assert.equal((await call(at("normal", null).createApiRoute(base, ok), "POST")).status, 503);
  assert.equal((await call(at("normal", null).createApiRoute({ ...base, maintenance: "pass" }, ok), "POST")).status, 200);
  const removed = { ...base, maintenance: "pass" } as const;
  assert.equal((await call(at("normal", "stop").createApiRoute(removed, ok), "POST")).status, 503);
  assert.equal((await call(at("normal", "stop", admin).createApiRoute(removed, ok), "POST")).status, 200, "外した経路もバイパスできる利用者は通る");
  // GET で書く宣言: 外すと宣言の見せ方で止まり、足すと通る
  const page = { ...base, maintenance: { write: "pass", display: "page" } } as const;
  assert.equal((await call(at("normal", "stop").createApiRoute(page, ok), "GET")).status, 303);
  const stopGet = { ...base, maintenance: { write: "stop", display: "json" } } as const;
  assert.equal((await call(at("normal", "pass").createApiRoute(stopGet, ok), "GET")).status, 200);
  // 汎用 CRUD にも効く
  const domain = at("normal", "pass").createDomainRoute({ operation: "d", operationType: "write", crudOp: "create" }, ok);
  const res = await domain(new NextRequest("http://localhost/api/x", { method: "POST" }), { params: Promise.resolve({ domain: "x" }) });
  assert.equal(res.status, 200);
});

test('住所ごとの設定: "always" は外せない、厳しい段は足しても止まる、読むだけの GET は聞かない', async () => {
  let asked = 0;
  const answer = (value: "pass" | "stop") => () => {
    asked += 1;
    return value;
  };
  const base = { operation: "x", operationType: "write", access: "public" } as const;
  const always = { ...base, maintenance: "always" } as const;
  assert.equal((await call(factories({ level: "normal", user: member, routeSetting: answer("stop") }).createApiRoute(always, ok), "POST")).status, 200);
  assert.equal((await call(factories({ level: "strict", user: member, routeSetting: answer("stop") }).createApiRoute(always, ok), "POST")).status, 200);
  assert.equal((await call(factories({ level: "strict", user: admin, routeSetting: answer("pass") }).createApiRoute(base, ok), "POST")).status, 503);
  assert.equal((await call(factories({ level: "normal", user: member, routeSetting: answer("stop") }).createApiRoute(base, ok), "GET")).status, 200);
  assert.equal(asked, 0);
});

test("DB の層が断った誤り(WriteFrozenError)は止めた時と同じ見せ方(503)に写る", async () => {
  const refuse = async () => {
    throw new WriteFrozenError("insert");
  };
  const f = factories({ level: "strict", user: member });
  const read = await call(f.createApiRoute({ operation: "x", operationType: "read", access: "public", user: "skip" }, refuse), "GET");
  assert.equal(read.status, 503);
  assert.equal((await read.json()).code, MAINTENANCE_CODE);
  const always = await call(
    f.createApiRoute({ operation: "x", operationType: "write", access: "public", maintenance: "always" }, refuse),
    "POST",
  );
  assert.equal(always.status, 503);
});

test("厳しい段の失敗の記録は要求と同じ凍結の範囲の中で呼ばれ、送り先の runLossyWrite の書き込みは飛ぶ", async () => {
  const seen: Array<{ frozen: boolean; wrote: boolean }> = [];
  const onServerError = async () => {
    const wrote = (await runLossyWrite("server-error-report", async () => true)) ?? false;
    seen.push({ frozen: isWriteFrozen(), wrote });
  };
  const boom = async () => {
    throw new Error("boom");
  };
  const original = { warn: console.warn, error: console.error };
  console.warn = () => {};
  console.error = () => {};
  try {
    const strict = factories({ level: "strict", user: member, onServerError });
    assert.equal((await call(strict.createApiRoute({ operation: "x", operationType: "read", access: "public", user: "skip" }, boom), "GET")).status, 500);
    const normal = factories({ level: "normal", user: member, onServerError });
    assert.equal((await call(normal.createApiRoute({ operation: "x", operationType: "read", access: "public", user: "skip" }, boom), "GET")).status, 500);
  } finally {
    console.warn = original.warn;
    console.error = original.error;
  }
  assert.deepEqual(seen, [
    { frozen: true, wrote: false },
    { frozen: false, wrote: true },
  ]);
});
