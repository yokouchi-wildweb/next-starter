// src/lib/jwt/plugs/setupServices/jwt.ts
// 増設点 setupServices(lib setup)のセットアップ定義 jwt: JWT の署名の秘密(ログインの session)。署名の秘密は手元で作る。手順: docs/setup/services/jwt.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "JWT の署名の秘密(ログインの session)",
  label: "JWT 署名鍵",
  category: "secret",
  need: { always: true },
  env: {
    AUTH_JWT_SECRET: { how: "generated", secret: true },
  },
  humanOnly: [],
  guide: "docs/setup/services/jwt.md",
};
