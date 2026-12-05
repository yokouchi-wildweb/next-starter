// src/lib/url/plugs/setupCards/appBaseUrl.ts
// 増設点 setupCards(lib setup)の札 appBaseUrl: アプリの公開 URL(APP_BASE_URL)。開発の値は pnpm ops setup env が localhost を書く。本番の値は手順の文書。手順: docs/setup/services/appBaseUrl.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "アプリの公開 URL(APP_BASE_URL)",
  need: { always: true },
  env: {
    APP_BASE_URL: { how: "generated", secret: false },
  },
  humanOnly: [],
  guide: "docs/setup/services/appBaseUrl.md",
};
