// src/lib/drizzle/plugs/setupServices/neon.ts
// 増設点 setupServices(lib setup)のセットアップ定義 neon: Neon(PostgreSQL のデータベース)。DB の接続文字列。手順: docs/setup/services/neon.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Neon(PostgreSQL のデータベース)",
  need: { always: true },
  env: {
    DATABASE_URL: { how: "console", secret: true },
  },
  console: "https://console.neon.tech",
  humanOnly: ["login"],
  guide: "docs/setup/services/neon.md",
};
