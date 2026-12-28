// src/lib/crypto/plugs/setupServices/encryption.ts
// 増設点 setupServices(lib setup)のセットアップ定義 encryption: 暗号化の鍵(連携の鍵などを DB に暗号化して保存)。鍵は手元で作る。手順: docs/setup/services/encryption.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "暗号化の鍵(連携の鍵などを DB に暗号化して保存)",
  label: "暗号化キー",
  category: "secret",
  need: { always: true },
  env: {
    ENCRYPTION_KEY: { how: "generated", secret: true },
  },
  humanOnly: [],
  guide: "docs/setup/services/encryption.md",
};
