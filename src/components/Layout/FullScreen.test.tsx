// src/components/Layout/FullScreen.test.tsx
// 背景の層だけが押す操作を受けないこと(画面全体を覆うので、受けると下のリンクが押せなくなる)。

import assert from "node:assert/strict";
import { test } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { PAGE_LAYER_NAMES } from "@/lib/zLayer";

import { FullScreen, type FullScreenLayer } from "./FullScreen";

function classesOf(layer?: FullScreenLayer, className?: string): string[] {
  const html = renderToStaticMarkup(
    <FullScreen layer={layer} className={className}>
      x
    </FullScreen>,
  );
  return (/class="([^"]*)"/.exec(html)?.[1] ?? "").split(" ");
}

test("background の層は押す操作を受けない", () => {
  assert.ok(classesOf("background").includes("pointer-events-none"));
});

test("ほかの層と既定は押す操作を受ける", () => {
  for (const layer of [undefined, ...PAGE_LAYER_NAMES.filter((name) => name !== "background")]) {
    assert.ok(!classesOf(layer).includes("pointer-events-none"), String(layer));
  }
});

test("background でも className の pointer-events-auto が勝つ", () => {
  const classes = classesOf("background", "pointer-events-auto");
  assert.ok(classes.includes("pointer-events-auto"));
  assert.ok(!classes.includes("pointer-events-none"));
});
