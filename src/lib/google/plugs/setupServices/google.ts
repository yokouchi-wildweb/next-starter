// src/lib/google/plugs/setupServices/google.ts
// 増設点 setupServices(lib setup)のセットアップ定義 google: Google のログイン(OAuth)。出る条件 = 提供元 google の用途が 1 つでも開いている(auth の設定 connections と用途のドメインの開閉、D49)。手順: docs/setup/services/google.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Google のログイン(OAuth)",
  label: "Google",
  category: "login",
  need: { connection: ["google"] },
  after: ["appBaseUrl"],
  env: {
    GOOGLE_OAUTH_CLIENT_ID: { how: "console", secret: false },
    GOOGLE_OAUTH_CLIENT_SECRET: { how: "console", secret: true },
  },
  console: "https://console.cloud.google.com/apis/credentials",
  humanOnly: ["login"],
  guide: "docs/setup/services/google.md",
};
