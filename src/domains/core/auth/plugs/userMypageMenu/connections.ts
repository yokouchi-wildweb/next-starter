// src/domains/core/auth/plugs/userMypageMenu/connections.ts
// マイページのメニューの項目(user の増設点 userMypageMenu): 連携サービス(/mypage/connections、auth.account)。
// 名前と説明は設定 authConfig.connectionsDisplay.texts の pageTitle / pageDescription(画面の見出しと同じ 1 か所、D143)
// 閉じた機能(規則 mypageConnections)のカードは棚の Link が描かない

import { LinkIcon } from "lucide-react";

import { authConfig } from "@/domains/core/auth/config";
import type { MypageMenuItem } from "@/domains/core/user/types";

export const item: MypageMenuItem = {
  key: "connections",
  order: 25,
  icon: LinkIcon,
  title: authConfig.connectionsDisplay.texts.pageTitle,
  description: authConfig.connectionsDisplay.texts.pageDescription,
  href: "/mypage/connections",
  showChevron: true,
};
