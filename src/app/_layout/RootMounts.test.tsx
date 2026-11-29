// 根の常駐の部品(点 rootMounts、D362): 生成された一覧を門番で絞って描く(閉じたドメインの部品は描かない、開いたドメインの部品は描く)。
// 実行: pnpm test src/app/_layout/RootMounts.test.tsx(tsx + node:test のモジュールモック + react-dom/server の静的描画)
// (package.json に type: module が無いので tsx は CJS として読む = top-level await 不可 → before() で import、__dirname で解決)
import { before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createElement, type ReactNode } from "react";

const here = (path: string) => pathToFileURL(join(__dirname, path)).href;
const marker = (name: string) => {
  const Marker = () => createElement(`x-${name}`);
  Marker.displayName = `Marker(${name})`;
  return Marker;
};

/** 開いているドメイン(門番の client の口の代わり: plugs は閉じたドメインの項目を外す) */
const open = new Set(["openDomain"]);
mock.module("@/featureGate/client", {
  namedExports: {
    useGate: () => ({
      plugs: <T extends { domain: string | null }>(items: readonly T[]) => items.filter((item) => item.domain === null || open.has(item.domain)),
    }),
  },
});
mock.module(here("./extensions/rootMounts.ts"), {
  namedExports: {
    rootMounts: [
      { domain: "openDomain", name: "shown", requires: [], plug: marker("shown") },
      { domain: "closedDomain", name: "hidden", requires: [], plug: marker("hidden") },
    ],
  },
});

let renderToStaticMarkup: typeof import("react-dom/server").renderToStaticMarkup;
let RootMounts: typeof import("./RootMounts").RootMounts;
before(async () => {
  ({ renderToStaticMarkup } = await import("react-dom/server"));
  ({ RootMounts } = await import("./RootMounts"));
});
const render = (node: ReactNode) => renderToStaticMarkup(node);

test("rootMounts: 開いたドメインの部品は描き、閉じたドメインの部品は門番が外す(enabled は持たない)", () => {
  const html = render(createElement(RootMounts));
  assert.match(html, /<x-shown><\/x-shown>/);
  assert.doesNotMatch(html, /x-hidden/);
});
