// src/lib/drizzle/plugs/setupCards/neon.ts
// 増設点 setupCards(lib setup)の札 neon: Neon(PostgreSQL のデータベース)。DB の接続文字列。手順: docs/setup/services/neon.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "Neon(PostgreSQL のデータベース)",
  need: { always: true },
  env: {
    DATABASE_URL: { how: "console", secret: true },
  },
  console: "https://console.neon.tech",
  humanOnly: ["login"],
  guide: "docs/setup/services/neon.md",
};
