// src/lib/line/plugs/setupCards/line.ts
// 増設点 setupCards(lib setup)の札 line: LINE のログイン。スイッチは無く、値が揃えばログインに出る。出る条件は空(使うかは任意)。手順: docs/setup/services/line.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "LINE のログイン",
  need: {},
  after: ["appBaseUrl"],
  env: {
    LINE_LOGIN_CHANNEL_ID: { how: "console", secret: false },
    LINE_LOGIN_CHANNEL_SECRET: { how: "console", secret: true },
    LINE_PROVIDER_ID: { how: "console", secret: false },
  },
  console: "https://developers.line.biz/console/",
  humanOnly: ["login", "identity"],
  guide: "docs/setup/services/line.md",
};
