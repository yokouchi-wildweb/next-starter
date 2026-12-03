// src/domains/core/user/seed.ts — user のシード(pnpm ops db seed、書き方: src/lib/seed/README.md)
// デモの利用者 1 人。入れるのは userService.seedCreate(デモの利用者だけを作る入口)。何度打っても同じ(メールで探す、1 メール 1 アカウント)。
import "server-only";

import { defineSeed } from "@/lib/seed";

export const seed = defineSeed({
  tables: {
    users: [
      {
        $key: "demoUser",
        $unique: ["email"],
        email: "demo@example.com",
        name: "デモユーザー",
        role: "user",
      },
    ],
  },
});
