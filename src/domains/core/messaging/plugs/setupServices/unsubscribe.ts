// src/domains/core/messaging/plugs/setupServices/unsubscribe.ts
// 増設点 setupServices(lib setup)のセットアップ定義 unsubscribe: 配信停止のリンクの署名の秘密。秘密は手元で作る(このドメインは常に開いている)。手順: docs/setup/services/unsubscribe.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "配信停止のリンクの署名の秘密",
  label: "配信停止の署名鍵",
  category: "secret",
  need: { always: true },
  env: {
    MESSAGING_UNSUBSCRIBE_SECRET: { how: "generated", secret: true },
  },
  humanOnly: [],
  guide: "docs/setup/services/unsubscribe.md",
};
