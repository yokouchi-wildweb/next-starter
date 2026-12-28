// src/lib/cron/plugs/setupServices/cron.ts
// 増設点 setupServices(lib setup)のセットアップ定義 cron: 定期処理の呼び出しの秘密(CRON_SECRET)。秘密は手元で作る。手順: docs/setup/services/cron.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "定期処理の呼び出しの秘密(CRON_SECRET)",
  label: "定期処理キー",
  category: "secret",
  need: { always: true },
  env: {
    CRON_SECRET: { how: "generated", secret: true },
  },
  humanOnly: [],
  guide: "docs/setup/services/cron.md",
};
