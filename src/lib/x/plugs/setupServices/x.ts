// src/lib/x/plugs/setupServices/x.ts
// 増設点 setupServices(lib setup)のセットアップ定義 x: X のログイン(OAuth 2.0)。スイッチは無く、値が揃えばログインに出る。出る条件は空(使うかは任意)。手順: docs/setup/services/x.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "X のログイン(OAuth 2.0)",
  label: "X",
  category: "login",
  need: {},
  after: ["appBaseUrl"],
  env: {
    X_OAUTH2_CLIENT_ID: { how: "console", secret: false },
    X_OAUTH2_CLIENT_SECRET: { how: "console", secret: true },
  },
  console: "https://developer.x.com/en/portal/dashboard",
  humanOnly: ["login", "identity"],
  guide: "docs/setup/services/x.md",
};
