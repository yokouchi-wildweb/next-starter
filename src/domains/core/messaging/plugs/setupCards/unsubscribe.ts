// src/domains/core/messaging/plugs/setupCards/unsubscribe.ts
// 増設点 setupCards(lib setup)の札 unsubscribe: 配信停止のリンクの署名の秘密。秘密は手元で作る(このドメインは常に開いている)。手順: docs/setup/services/unsubscribe.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "配信停止のリンクの署名の秘密",
  need: { always: true },
  env: {
    MESSAGING_UNSUBSCRIBE_SECRET: { how: "generated", secret: true },
  },
  humanOnly: [],
  guide: "docs/setup/services/unsubscribe.md",
};
