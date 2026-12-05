// src/lib/url/plugs/setupServices/appBaseUrl.ts
// 増設点 setupServices(lib setup)のセットアップ定義 appBaseUrl: アプリの公開 URL(APP_BASE_URL)。開発の値は pnpm ops setup env が localhost を書く。本番の値は手順の文書。手順: docs/setup/services/appBaseUrl.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "アプリの公開 URL(APP_BASE_URL)",
  need: { always: true },
  env: {
    APP_BASE_URL: { how: "generated", secret: false },
  },
  humanOnly: [],
  guide: "docs/setup/services/appBaseUrl.md",
};
