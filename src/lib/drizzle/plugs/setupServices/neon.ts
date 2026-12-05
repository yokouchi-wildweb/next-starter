// src/lib/drizzle/plugs/setupServices/neon.ts
// 増設点 setupServices(lib setup)のセットアップ定義 neon: Neon(PostgreSQL のデータベース)。DB の接続文字列。確かめ: 表の一覧が出る(接続できなければ失敗)。手順: docs/setup/services/neon.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Neon(PostgreSQL のデータベース)",
  need: { always: true },
  env: {
    DATABASE_URL: { how: "console", secret: true },
  },
  check: "pnpm ops db inspect tables",
  console: "https://console.neon.tech",
  humanOnly: ["login"],
  guide: "docs/setup/services/neon.md",
};
