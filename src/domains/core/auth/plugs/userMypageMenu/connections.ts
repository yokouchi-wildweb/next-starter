// src/domains/core/auth/plugs/userMypageMenu/connections.ts
// マイページのメニューの項目(user の増設点 userMypageMenu): つないでいる外部のアカウント(/mypage/connections、auth.account)。
// 閉じた機能(規則 mypageConnections)のカードは棚の Link が描かない

import { LinkIcon } from "lucide-react";

import type { MypageMenuItem } from "@/domains/core/user/types";

export const item: MypageMenuItem = {
  key: "connections",
  order: 25,
  icon: LinkIcon,
  title: "つないでいるアカウント",
  description: "LINE・Google などの外部のアカウントを確認・追加",
  href: "/mypage/connections",
  showChevron: true,
};
