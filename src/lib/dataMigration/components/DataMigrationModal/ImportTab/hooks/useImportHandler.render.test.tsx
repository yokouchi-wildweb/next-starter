// useImportHandler の失敗の文の検査(jsdom の上でフックを動かす。送信・アップロードは偽物):
// axios・JSZip・JSON・ブラウザの生の文は出さず、どのファイルが・なぜ、の日本語は残す。壊れた ZIP は 1 つも送らずに断る。
// 実行: pnpm test src/lib/dataMigration/components/DataMigrationModal/ImportTab/hooks/useImportHandler.render.test.tsx
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import)
import { after, afterEach, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, useEffect } from "react";
import axios, { AxiosError } from "axios";
import { JSDOM } from "jsdom";
import JSZip from "jszip";

import { createHttpError, normalizeHttpError } from "@/lib/errors";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.HTMLElement = dom.window.HTMLElement;
g.Node = dom.window.Node;
g.IS_REACT_ACT_ENVIRONMENT = true;

let uploadError: unknown;
mock.module("@/lib/storage", {
  namedExports: {
    storageClient: { discard: async () => {} },
    uploadToStorage: (_file: Blob, options: { onError: (e: unknown) => void }) => options.onError(uploadError),
  },
});
mock.module("@/lib/unsavedGuard", { namedExports: { useUnsavedGuard: () => {} } });

let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let useImportHandler: typeof import("./useImportHandler").useImportHandler;
before(async () => {
  ({ act } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ useImportHandler } = await import("./useImportHandler"));
});
after(() => dom.window.close());

let post: () => Promise<unknown> = async () => ({ data: {} });
let posts = 0;
const mocks: { mock: { restore(): void } }[] = [];
beforeEach(() => {
  posts = 0;
  mocks.push(mock.method(axios, "post", () => {
    posts += 1;
    return post();
  }));
  for (const level of ["log", "warn", "error"] as const) mocks.push(mock.method(console, level, () => {}));
});
afterEach(() => mocks.splice(0).forEach((m) => m.mock.restore()));

const MANIFEST = JSON.stringify({ version: "1.0", domain: "sample", chunkCount: 1 });
async function zipOf(files: Record<string, string>, compression: "STORE" | "DEFLATE" = "STORE"): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: "uint8array", compression });
}
const good = { "manifest.json": MANIFEST, "chunk_001/data.csv": "id,name\n,a\n" };

/** 取り込んだ後の、エラーの行の文・結果・一覧の読み直しを頼んだ回数 */
async function runImport(content: Uint8Array) {
  const latest = {} as { current: ReturnType<typeof useImportHandler> };
  let reloads = 0;
  const onImportSuccess = () => {
    reloads += 1;
  };
  const Probe = () => {
    const value = useImportHandler({ domain: "sample", imageFields: [], fields: [], onImportSuccess });
    useEffect(() => {
      latest.current = value;
    }, [value]);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
  await act(async () => latest.current.handleImport(new File([content as BlobPart], "a.zip")));
  return { line: latest.current.error, result: latest.current.result, reloads };
}

/** エラーの行の文と、止まった原因のチャンクの文 */
async function importText(content: Uint8Array): Promise<{ line: string | null; chunk: string | undefined }> {
  const { line, result } = await runImport(content);
  return { line, chunk: result?.stoppedAt?.error };
}

const MANIFEST3 = JSON.stringify({ version: "1.0", domain: "sample", chunkCount: 3 });
const rows = (n: number) => `id,name\n${Array.from({ length: 40 }, (_, i) => `id-${n}-${i},name ${n * i}`).join("\n")}\n`;
const three = {
  "manifest.json": MANIFEST3,
  "chunk_001/data.csv": rows(1),
  "chunk_002/data.csv": rows(2),
  "chunk_003/data.csv": rows(3),
};
const written = async () => ({ data: { chunkName: "chunk_001", recordCount: 40 } });
const DAMAGED = "ZIP ファイルを読めません（壊れているか、ZIP ではありません）";

test("ZIP・manifest の失敗はエラーの行に日本語で出る", async () => {
  const line = async (content: Uint8Array) => (await importText(content)).line;
  assert.equal(await line(new TextEncoder().encode("not a zip")), "ZIP ファイルを読めません（壊れているか、ZIP ではありません）");
  assert.equal(await line(await zipOf({ "a.txt": "a" })), "manifest.json が見つかりません");
  assert.equal(await line(await zipOf({ "manifest.json": "{" })), "manifest.json を読めません");
  assert.equal(await line(await zipOf({ "manifest.json": '{"version":"1.0","domain":"other"}' })), "ドメインが一致しません: other !== sample");
  assert.equal(await line(await zipOf({ "manifest.json": '{"version":"1.1","mainDomain":"other"}' })), "ドメインが一致しません: other !== sample");
  assert.equal(await line(await zipOf({ "manifest.json": "null" })), "インポートに失敗しました");
});

test("壊れた ZIP: 2 つ目のチャンクの傷も、途中で切れた物も、1 つも送らずに断る", async () => {
  post = written;
  for (const compression of ["STORE", "DEFLATE"] as const) {
    const whole = await zipOf(three, compression);
    assert.equal((await runImport(whole)).result?.successfulChunks, 3, `${compression}: 傷の無い物は通る`);
    posts = 0;
    const name = Buffer.from(whole).indexOf("chunk_002/data.csv");
    const hurt = Uint8Array.from(whole);
    hurt[name + "chunk_002/data.csv".length + 30] ^= 0x15;
    for (const content of [hurt, whole.slice(0, Math.floor(whole.length * 0.6))]) {
      const { line, result, reloads } = await runImport(content);
      assert.equal(line, DAMAGED, compression);
      assert.equal(result, null);
      assert.equal(reloads, 0);
    }
    assert.equal(posts, 0, `${compression}: 送らない`);
  }
});

test("data.csv が無い: どのファイルかが出て、前のチャンクも送らない", async () => {
  post = written;
  const rest: Record<string, string> = { ...three };
  delete rest["chunk_002/data.csv"];
  const { line, result } = await runImport(await zipOf(rest));
  assert.equal(line, "data.csv が見つかりません（chunk_002/data.csv）");
  assert.equal(result, null);
  assert.equal(posts, 0);
});

test("送り始めた後に読めなくなったファイル: そのチャンクの失敗で止まり、入ったチャンクが結果に残る", async () => {
  post = written;
  for (const path of ["chunk_002/data.csv", "chunk_002/assets/photo/a.png"]) {
    const zip = await JSZip.loadAsync(await zipOf({ ...three, "chunk_002/assets/photo/a.png": "x" }));
    const entry = zip.file(path)!;
    entry.async = async () => {
      throw new Error("Corrupted zip");
    };
    const load = mock.method(JSZip, "loadAsync", async () => zip);
    const { line, result, reloads } = await runImport(new Uint8Array());
    load.mock.restore();
    assert.equal(line, null);
    assert.equal(result?.stoppedAt?.error, `ZIP の中のファイルを読めません（壊れています）: ${path}`);
    assert.equal(result?.stoppedAt?.maybeWritten, undefined);
    assert.deepEqual(result?.chunkResults.map((c) => [c.chunkName, c.success]), [["chunk_001", true], ["chunk_002", false]]);
    assert.deepEqual(result?.notRunChunks?.map((c) => c.chunkName), ["chunk_003"]);
    assert.equal(reloads, 1, "一覧を読み直す");
  }
});

test("返事が届かなかったチャンクだけ maybeWritten が付き、一覧も読み直す", async () => {
  const zip = await zipOf(good);
  const run = async (status: number | null, data?: unknown) => {
    post = async () => {
      const response = status === null ? undefined : { status, data, statusText: "", headers: {}, config: {} as never };
      throw new AxiosError("raw", "ERR", undefined, undefined, response);
    };
    const { result, reloads } = await runImport(zip);
    return [result?.stoppedAt?.maybeWritten, reloads];
  };
  assert.deepEqual(await run(null), [true, 1], "切断・時間切れ");
  assert.deepEqual(await run(504, "<html>Gateway Timeout</html>"), [true, 1], "中継の時間切れ");
  assert.deepEqual(await run(500, { message: "必須の項目が空です" }), [undefined, 0], "サーバーが断った");
  assert.deepEqual(await run(413, "Request Entity Too Large"), [undefined, 0], "受け取る前に断った");
});

test("送信の失敗: サーバーの message、無ければ画面の文", async () => {
  const answer = (status: number, data: unknown) => async () => {
    throw new AxiosError(`Request failed with status code ${status}`, "ERR", undefined, undefined, {
      status,
      data,
      statusText: "",
      headers: {},
      config: {} as never,
    });
  };
  const zip = await zipOf(good);
  const chunk = async (fail: typeof post) => {
    post = fail;
    return (await importText(zip)).chunk;
  };
  const text = "必須の項目が空です（列: name）";
  assert.equal(await chunk(answer(500, { message: text, code: "IMPORT_ERROR" })), text);
  assert.equal(await chunk(answer(403, { message: "この操作を行う権限がありません。" })), "この操作を行う権限がありません。");
  assert.equal(await chunk(answer(413, "Request Entity Too Large")), "チャンクの送信に失敗しました");
  assert.equal(await chunk(async () => Promise.reject(new AxiosError("Network Error", "ERR_NETWORK"))), "チャンクの送信に失敗しました");
});

test("画像のアップロードの失敗: ファイルの場所は残り、理由は見せる文だけ", async () => {
  const zip = await zipOf({ ...good, "chunk_001/assets/photo/a.png": "x" });
  const chunk = async (error: unknown) => {
    uploadError = error;
    return (await importText(zip)).chunk;
  };
  const head = "画像のアップロードに失敗しました: photo/a.png";
  assert.equal(await chunk(createHttpError({ message: "ファイルのサイズが上限を超えています" })), `${head}（ファイルのサイズが上限を超えています）`);
  assert.equal(await chunk(normalizeHttpError(new Error("Network Error"), "ファイルの送信に失敗しました")), `${head}（ファイルの送信に失敗しました）`);
  assert.equal(await chunk(new Error("The source image could not be decoded.")), head);
});
