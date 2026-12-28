// src/lib/url/plugs/setupServices/appBaseUrl.ts
// 増設点 setupServices(lib setup)のセットアップ定義 appBaseUrl: アプリの公開 URL(APP_BASE_URL)。開発の値は pnpm ops setup env が localhost を書く。
// 本番は無くてもよい(getAppBaseUrl が VERCEL_URL → 設定の baseUrl に落ちる)が、localhost を指すなら足りない。手順: docs/setup/services/appBaseUrl.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "アプリの公開 URL(APP_BASE_URL)",
  label: "アプリの公開 URL",
  category: "url",
  need: { always: true },
  env: {
    APP_BASE_URL: {
      how: "generated",
      secret: false,
      optionalIn: ["production"],
      publicUrlIn: ["production"],
      fallback: "無ければ VERCEL_URL(プレビュー)→ 設定の baseUrl(business.url)に落ちる。本番の公開 URL がそれで合うか確かめる",
    },
  },
  humanOnly: [],
  guide: "docs/setup/services/appBaseUrl.md",
};
