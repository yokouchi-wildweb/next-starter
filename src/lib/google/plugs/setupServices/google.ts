// src/lib/google/plugs/setupServices/google.ts
// 増設点 setupServices(lib setup)のセットアップ定義 google: Google のログイン(OAuth)。スイッチは無く、値が揃えばログインに出る。出る条件は空(使うかは任意)。手順: docs/setup/services/google.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Google のログイン(OAuth)",
  label: "Google",
  category: "login",
  need: {},
  after: ["appBaseUrl"],
  env: {
    GOOGLE_OAUTH_CLIENT_ID: { how: "console", secret: false },
    GOOGLE_OAUTH_CLIENT_SECRET: { how: "console", secret: true },
  },
  console: "https://console.cloud.google.com/apis/credentials",
  humanOnly: ["login"],
  guide: "docs/setup/services/google.md",
};
