// src/lib/x/plugs/setupServices/x.ts
// 増設点 setupServices(lib setup)のセットアップ定義 x: X のログイン(OAuth 2.0)。出る条件 = 提供元 x の用途が 1 つでも開いている(auth の設定 connections と用途のドメインの開閉、D49)。手順: docs/setup/services/x.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "X のログイン(OAuth 2.0)",
  label: "X",
  category: "login",
  need: { connection: ["x"] },
  after: ["appBaseUrl"],
  env: {
    X_OAUTH2_CLIENT_ID: { how: "console", secret: false },
    X_OAUTH2_CLIENT_SECRET: { how: "console", secret: true },
  },
  console: "https://developer.x.com/en/portal/dashboard",
  humanOnly: ["login", "identity"],
  guide: "docs/setup/services/x.md",
};
