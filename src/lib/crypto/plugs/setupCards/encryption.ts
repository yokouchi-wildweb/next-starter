// src/lib/crypto/plugs/setupCards/encryption.ts
// 増設点 setupCards(lib setup)の札 encryption: 暗号化の鍵(連携の鍵などを DB に暗号化して保存)。鍵は手元で作る。手順: docs/setup/services/encryption.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "暗号化の鍵(連携の鍵などを DB に暗号化して保存)",
  need: { always: true },
  env: {
    ENCRYPTION_KEY: { how: "generated", secret: true },
  },
  humanOnly: [],
  guide: "docs/setup/services/encryption.md",
};
