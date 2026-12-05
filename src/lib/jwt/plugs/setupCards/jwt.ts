// src/lib/jwt/plugs/setupCards/jwt.ts
// 増設点 setupCards(lib setup)の札 jwt: JWT の署名の秘密(ログインの session)。署名の秘密は手元で作る。手順: docs/setup/services/jwt.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "JWT の署名の秘密(ログインの session)",
  need: { always: true },
  env: {
    AUTH_JWT_SECRET: { how: "generated", secret: true },
  },
  humanOnly: [],
  guide: "docs/setup/services/jwt.md",
};
