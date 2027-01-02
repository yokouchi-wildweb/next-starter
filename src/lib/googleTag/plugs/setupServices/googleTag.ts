// src/lib/googleTag/plugs/setupServices/googleTag.ts
// 増設点 setupServices(lib setup)のセットアップ定義 googleTag: アクセス解析(GA4)と Google 広告の成果。
// need が空 = 任意(測定 ID を入れたリポでだけ使うと数える)。ID を入れただけでは送らない。手順: docs/setup/services/googleTag.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Google タグ(アクセス解析 GA4 と Google 広告の成果)",
  label: "Google タグ",
  category: "tracking",
  need: {},
  env: {
    NEXT_PUBLIC_GOOGLE_TAG_ID: { how: "console", secret: false },
    NEXT_PUBLIC_GOOGLE_ADS_ID: {
      how: "console",
      secret: false,
      optionalIn: ["development", "production"],
      fallback: "Google 広告を使わないなら空のまま(広告へは送らない)",
    },
    NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_SIGNUP: {
      how: "console",
      secret: false,
      optionalIn: ["development", "production"],
      fallback: "会員登録の成果を送らない",
    },
    NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_COIN_PURCHASE: {
      how: "console",
      secret: false,
      optionalIn: ["development", "production"],
      fallback: "コイン購入の成果を送らない",
    },
  },
  console: "https://analytics.google.com/",
  humanOnly: ["login", "consent"],
  guide: "docs/setup/services/googleTag.md",
};
