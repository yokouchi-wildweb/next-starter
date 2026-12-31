// useImportHandler の失敗の文の検査(jsdom の上でフックを動かす。送信・アップロードは偽物):
// axios・JSZip・JSON・ブラウザの生の文は出さず、どのファイルが・なぜ、の日本語は残す。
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
const mocks: { mock: { restore(): void } }[] = [];
beforeEach(() => {
  mocks.push(mock.method(axios, "post", () => post()));
  for (const level of ["log", "warn", "error"] as const) mocks.push(mock.method(console, level, () => {}));
});
afterEach(() => mocks.splice(0).forEach((m) => m.mock.restore()));

const MANIFEST = JSON.stringify({ version: "1.0", domain: "sample", chunkCount: 1 });
async function zipOf(files: Record<string, string>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: "uint8array" });
}
const good = { "manifest.json": MANIFEST, "chunk_001/data.csv": "id,name\n,a\n" };

/** 取り込んだ後の、エラーの行の文と、結果の一覧の 1 つ目の失敗の文 */
async function importText(content: Uint8Array): Promise<{ line: string | null; chunk: string | undefined }> {
  const latest = {} as { current: ReturnType<typeof useImportHandler> };
  const Probe = () => {
    const value = useImportHandler({ domain: "sample", imageFields: [], fields: [] });
    useEffect(() => {
      latest.current = value;
    }, [value]);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
  await act(async () => latest.current.handleImport(new File([content as BlobPart], "a.zip")));
  return { line: latest.current.error, chunk: latest.current.result?.stoppedAt?.error };
}

test("ZIP・manifest の失敗はエラーの行に日本語で出る", async () => {
  const line = async (content: Uint8Array) => (await importText(content)).line;
  assert.equal(await line(new TextEncoder().encode("not a zip")), "ZIP ファイルを読めません（壊れているか、ZIP ではありません）");
  assert.equal(await line(await zipOf({ "a.txt": "a" })), "manifest.json が見つかりません");
  assert.equal(await line(await zipOf({ "manifest.json": "{" })), "manifest.json を読めません");
  assert.equal(await line(await zipOf({ "manifest.json": '{"version":"1.0","domain":"other"}' })), "ドメインが一致しません: other !== sample");
  assert.equal(await line(await zipOf({ "manifest.json": '{"version":"1.1","mainDomain":"other"}' })), "ドメインが一致しません: other !== sample");
  assert.equal(await line(await zipOf({ "manifest.json": "null" })), "インポートに失敗しました");
});

test("data.csv が無い: どのファイルかが出る", async () => {
  assert.equal((await importText(await zipOf({ "manifest.json": MANIFEST }))).chunk, "data.csv が見つかりません（chunk_001/data.csv）");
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
