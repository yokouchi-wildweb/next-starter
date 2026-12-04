// src/domains/core/user/mypageMenu/upstreamMenu.test.ts
// 上流のマイページのメニュー(点 userMypageMenu の生成の一覧)を組み立て器に通した形の回帰: 6 枚のカードの並び・文言・住所・見た目
// 実行: pnpm test src/domains/core/user

import assert from "node:assert/strict";
import { test } from "node:test";

import { BellIcon, EllipsisIcon, GiftIcon, LinkIcon, LogOutIcon, UserCircleIcon } from "lucide-react";

import { userMypageMenu } from "@/domains/core/user/extensions/userMypageMenu";
import { readForkIdentity } from "@/lib/forkOwnership/node.mjs";

import { buildMypageMenu } from "./buildMypageMenu";

// このファイルは上流のメニューの中身そのものの回帰 = Tier1 だけ。fork の生成の一覧には fork の項目・override が入る
// (組み立ての仕組みは buildMypageMenu.test.ts が作り物でどの段でも確かめる)
const isTier1 = readForkIdentity(process.cwd()).isTier1 === true;
const upstreamTest = (name: string, fn: () => void) =>
  test(name, (t) => {
    if (!isTier1) {
      t.skip("上流のマイページのメニューの中身の検査（Tier1 だけ。fork の一覧は fork の項目・override を含む）");
      return;
    }
    fn();
  });

const view = (pending: boolean) =>
  buildMypageMenu({ items: userMypageMenu.map((entry) => entry.plug), actions: { logout: { run: () => {}, pending } } }).rows.map((row) => ({
    key: row.key,
    kind: row.kind,
    icon: row.icon,
    title: row.title,
    description: row.description,
    variant: row.variant,
    href: row.kind === "link" ? row.href : undefined,
    showChevron: row.kind === "link" ? row.showChevron : undefined,
    disabled: row.kind === "action" ? row.disabled : undefined,
  }));

upstreamTest("上流の 6 枚: 招待・アカウント・つないでいるアカウント・通知の設定・ログアウト・その他の順と文言", () => {
  assert.deepEqual(view(false), [
    { key: "invite", kind: "link", icon: GiftIcon, title: "招待コードを取得", description: "お友だちを招待して特典を獲得", variant: undefined, href: "/mypage/invite", showChevron: true, disabled: undefined },
    { key: "account", kind: "link", icon: UserCircleIcon, title: "アカウント基本情報", description: "ユーザー名、メールアドレスを確認・編集", variant: undefined, href: "/mypage/account", showChevron: true, disabled: undefined },
    { key: "connections", kind: "link", icon: LinkIcon, title: "つないでいるアカウント", description: "LINE・Google などの外部のアカウントを確認・追加", variant: undefined, href: "/mypage/connections", showChevron: true, disabled: undefined },
    { key: "notifications", kind: "link", icon: BellIcon, title: "通知の設定", description: "受け取るお知らせ・メールを選ぶ", variant: undefined, href: "/mypage/account/notifications", showChevron: true, disabled: undefined },
    { key: "logout", kind: "action", icon: LogOutIcon, title: "ログアウト", description: "このアカウントからログアウト", variant: undefined, href: undefined, showChevron: undefined, disabled: false },
    { key: "other", kind: "link", icon: EllipsisIcon, title: "その他の操作", description: "アカウントに関するその他の操作", variant: "muted", href: "/mypage/other", showChevron: true, disabled: undefined },
  ]);
});

upstreamTest("ログアウト中: 題名が「ログアウト中...」になり押せない", () => {
  const row = view(true).find((r) => r.key === "logout");
  assert.equal(row?.title, "ログアウト中...");
  assert.equal(row?.disabled, true);
});
