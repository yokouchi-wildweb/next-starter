// src/domains/core/auth/plugs/connectionUses/login.ts
// 用途 login(auth): 外部の提供元の身元でログインする。証しの無い提供元は並べられない(lib authBackend の結び目が止める)。
// 求める情報: 名前とメール(利用者の作成の元)。鍵は持たない。許可の行(auth_use_grants)は auth のつなぐ道が書く(T60)ので、
// granted / removed は今は何もしない

import type { ConnectionUseItem } from "@/domains/core/auth/types";

export const use: ConnectionUseItem = {
  name: "login",
  label: "ログイン",
  infoAsked: ["name", "email"],
  keyStorage: "none",
  async granted() {},
  async removed() {},
};
