// src/lib/google/plugs/setupCards/google.ts
// 増設点 setupCards(lib setup)の札 google: Google のログイン(OAuth)。スイッチは無く、値が揃えばログインに出る。出る条件は空(使うかは任意)。手順: docs/setup/services/google.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "Google のログイン(OAuth)",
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
