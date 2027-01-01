// scripts/operations/setup/passwordKeys.test.ts — pnpm test scripts/operations/setup/passwordKeys.test.ts
// pnpm ops setup firebase-password-keys の本体: 足す・置き換える・何もしない・断る。ほかの行は 1 バイトも変わらず、値は出ない(Firebase に接続しない。読み手と守りは代役)

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";

import { PASSWORD_KEY_NAMES, writePasswordKeys } from "./lib.passwordKeys";

const KEYS = { signerKey: "U0lHTkVS+/8x==", saltSeparator: "U0VQ", rounds: 8, memCost: 14 };
const RIGHT = [
  "FIREBASE_PASSWORD_HASH_SIGNER_KEY=U0lHTkVS+/8x==",
  "FIREBASE_PASSWORD_HASH_SALT_SEPARATOR=U0VQ",
  "FIREBASE_PASSWORD_HASH_ROUNDS=8",
  "FIREBASE_PASSWORD_HASH_MEM_COST=14",
];

/** 一時のフォルダの env のファイルに流す。calls = 読み手と守りの呼ばれた順 */
async function run(t: TestContext, text: string, { stage = "development", local, confirm = () => {} }: { stage?: string; local?: string; confirm?: () => void } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "password-keys-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const envFile = `.env.${stage}`;
  const file = path.join(root, envFile);
  writeFileSync(file, text);
  utimesSync(file, 1_000, 1_000);
  if (local !== undefined) writeFileSync(`${file}.local`, local);
  const calls: string[] = [];
  const done = writePasswordKeys({
    root,
    envFile,
    stage,
    readKeys: async () => {
      calls.push("read");
      return KEYS;
    },
    confirmWrite: () => {
      calls.push("confirm");
      assert.equal(readFileSync(file, "utf8"), text, "守りの前には書かない");
      confirm();
    },
  });
  const result = await done.catch((error: unknown) => error as Error);
  const output = result instanceof Error ? result.message : result.lines.join("\n");
  for (const secret of [KEYS.signerKey, KEYS.saltSeparator, "OTHER_SECRET", "OLD_SECRET"]) assert.ok(!output.includes(secret), `値が出ている: ${output}`);
  return { result, output, calls, text: readFileSync(file, "utf8"), touched: statSync(file).mtimeMs !== 1_000_000 };
}

test("行が無い: 末尾に足す。ほかの行は字面のまま", async (t) => {
  const before = "# c  \r\nAPP_ENV=development\nA='OTHER_SECRET' # x\n\n  B = 1\n";
  const r = await run(t, before);
  assert.equal(r.text, `${before}${RIGHT.join("\n")}\n`);
  assert.deepEqual(r.calls, ["read", "confirm"]);
  assert.equal(r.output.match(/に書きました/g)?.length, 4);
  assert.match(r.output, /立て直すまで[\s\S]*本番の env は別です。.*--env production/);
});

test("空の行・古い値: その場で置き換え、合っている行は触らない", async (t) => {
  const r = await run(t, `APP_ENV=development\nFIREBASE_PASSWORD_HASH_SIGNER_KEY=OLD_SECRET\nA=OTHER_SECRET\n${RIGHT[1]}\nexport FIREBASE_PASSWORD_HASH_ROUNDS=\n# ${RIGHT[3]}\nZ=1\n`);
  assert.equal(r.text, `APP_ENV=development\n${RIGHT[0]}\nA=OTHER_SECRET\n${RIGHT[1]}\n${RIGHT[2]}\n# ${RIGHT[3]}\nZ=1\n${RIGHT[3]}\n`);
  assert.match(r.output, /SALT_SEPARATOR は \.env\.development のまま/);
  assert.equal(r.output.match(/に書きました/g)?.length, 3);
});

test("もう合っている: 書かず、本番でも守りを呼ばない(許可を使わない)", async (t) => {
  const r = await run(t, `APP_ENV=production\n${RIGHT.join("\n")}`, { stage: "production" });
  assert.equal(r.touched, false);
  assert.deepEqual(r.calls, ["read"]);
  assert.equal(r.output.match(/のまま/g)?.length, 4);
  assert.match(r.output, /立て直すまで[\s\S]*Vercel には pnpm live/);
});

test("守りが止めた: 何も書かない", async (t) => {
  const r = await run(t, "APP_ENV=production\n", {
    stage: "production",
    confirm: () => {
      throw new Error("止めた");
    },
  });
  assert.ok(r.result instanceof Error);
  assert.deepEqual([r.touched, r.calls], [false, ["read", "confirm"]]);
});

test("断る: 段階の印が無い・違う、同じ名の行が 2 つ。Firebase も読まない", async (t) => {
  for (const text of ["A=1\n", "APP_ENV=production\n", `APP_ENV=development\n${RIGHT[0]}\n${RIGHT[0]}\n`]) {
    const r = await run(t, text);
    assert.ok(!(r.result instanceof Error) && r.result.code === 1, text);
    assert.match(r.output, /何も書いていません/);
    assert.doesNotMatch(r.output, /次に/);
    assert.deepEqual([r.touched, r.calls], [false, []]);
  }
});

test(".local にも同じ名がある: 名前だけを知らせ、.local は触らない", async (t) => {
  const r = await run(t, "APP_ENV=development\n", { local: "FIREBASE_PASSWORD_HASH_ROUNDS=OLD_SECRET\n" });
  assert.match(r.output, /注意: \.env\.development\.local にも FIREBASE_PASSWORD_HASH_ROUNDS があり/);
});

test("書く名前は .env.example にある", () => {
  const example = readFileSync(path.resolve(import.meta.dirname, "../../../.env.example"), "utf8");
  for (const name of Object.values(PASSWORD_KEY_NAMES)) assert.match(example, new RegExp(`^${name}=$`, "m"));
});
