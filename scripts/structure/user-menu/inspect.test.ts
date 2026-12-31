// scripts/structure/user-menu/inspect.test.ts
// メニューの行き先の点検: 項目の木の並べ方・ページの無い住所・見ない住所・直すファイルの名指し・実リポが通ること
// 実行: pnpm test scripts/structure/user-menu

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { readRoutePaths } from "../routes/pages";
import { isPublicFile, readMenuTargets } from "./collect";
import { checkUserMenu, targetsOf } from "./inspect";

const routes = ["/", "/mypage", "/users/[id]"];
const FILE = "src/config/layout/user.ui.config.ts";

test("ページの無い住所: 上の段・子・アクションのどれも、直すファイルと項目を名指しする", () => {
  const targets = targetsOf(FILE, "bottomMenu.guestMenuItems", [
    { key: "home", label: "ホーム", href: "/" },
    { key: "game", label: "ゲーム", href: "/game" },
    { key: "group", label: "まとめ", children: [{ key: "a", label: "A", href: "/services/a" }] },
    { key: "create", label: "作成", menu: [{ key: "post", label: "投稿", href: "/posts/new" }] },
  ]);
  assert.deepEqual(checkUserMenu(targets, routes), [
    `${FILE}: bottomMenu.guestMenuItems の game(ゲーム)の住所 /game のページが src/app/route-map.jsonl に無い`,
    `${FILE}: bottomMenu.guestMenuItems の group の a(A)の住所 /services/a のページが src/app/route-map.jsonl に無い`,
    `${FILE}: bottomMenu.guestMenuItems の create の post(投稿)の住所 /posts/new のページが src/app/route-map.jsonl に無い`,
  ]);
});

test("通す住所: 動的なページ・? と # の付いた住所・外部 URL・public のファイル", () => {
  const hrefs = ["/users/1", "/mypage?tab=a#top", "https://example.com/x", "//example.com/x", "mailto:a@example.com", "/guide.pdf"];
  const targets = hrefs.map((href) => ({ file: FILE, at: "footer.links", href }));
  assert.deepEqual(checkUserMenu(targets, routes, (path) => path === "/guide.pdf"), []);
  assert.equal(checkUserMenu(targets, routes).length, 1);
});

test("直すファイル: 設定の行き先は、上書きと既定のどちらも実在のファイルを名指しする", () => {
  const files = readMenuTargets().filter(({ at }) => /^(header|bottomMenu|footer)\./.test(at)).map(({ file }) => file);
  assert.ok(files.length > 0);
  for (const file of new Set(files)) {
    const named = file.match(/src\/[\w./()]*?\.ts/g) ?? [];
    assert.equal(named.length, 2, file);
    for (const path of named) assert.ok(existsSync(path), path);
  }
});

test("実リポ: 点検が通る(pnpm check user-menu と同じ)", () => {
  assert.deepEqual(checkUserMenu(readMenuTargets(), readRoutePaths(), isPublicFile), []);
});
