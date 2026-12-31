// scripts/structure/routes/pages.ts
// ルート地図(src/app/route-map.jsonl)のページの住所を読み、住所にページがあるかを答える。
// メニューの行き先を確かめる検査が使う(../admin-menu・../user-menu)。地図を作るのは ./map.mjs

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const ROUTE_MAP = "src/app/route-map.jsonl";

/** 照合に使う住所(? と # の後ろを外す) */
export const pathOf = (href: string): string => href.replace(/[?#].*$/, "") || "/";

/** ルート地図のページの住所(1 行 1 JSON の path) */
export function readRoutePaths(repoRoot = resolve(process.cwd())): string[] {
  return readFileSync(join(repoRoot, ROUTE_MAP), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => (JSON.parse(line) as { path: string }).path);
}

/** ルート地図の住所(動的セグメント [x]・[...x]・[[...x]] を含む)に当たるか */
export function routeExists(href: string, routePaths: readonly string[]): boolean {
  const segments = pathOf(href).split("/").filter(Boolean);
  return routePaths.some((route) => {
    const parts = route.split("/").filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (/^\[\[\.\.\..+\]\]$/.test(part)) return true;
      if (/^\[\.\.\..+\]$/.test(part)) return segments.length > i;
      if (i >= segments.length) return false;
      if (!/^\[.+\]$/.test(part) && part !== segments[i]) return false;
    }
    return parts.length === segments.length;
  });
}
