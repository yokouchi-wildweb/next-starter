// src/lib/cron/plugs/setupCards/cron.ts
// 増設点 setupCards(lib setup)の札 cron: 定期処理の呼び出しの秘密(CRON_SECRET)。秘密は手元で作る。手順: docs/setup/services/cron.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "定期処理の呼び出しの秘密(CRON_SECRET)",
  need: { always: true },
  env: {
    CRON_SECRET: { how: "generated", secret: true },
  },
  humanOnly: [],
  guide: "docs/setup/services/cron.md",
};
