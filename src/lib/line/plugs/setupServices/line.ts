// src/lib/line/plugs/setupServices/line.ts
// 増設点 setupServices(lib setup)のセットアップ定義 line: LINE のログイン。出る条件 = 提供元 line の用途が 1 つでも開いている(auth の設定 connections と用途のドメインの開閉、D49)。人の手: ログイン・開発者の登録・LINE Developers Agreement とメール権限の申請の同意。手順: docs/setup/services/line.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "LINE のログイン",
  label: "LINE",
  category: "login",
  need: { connection: ["line"] },
  after: ["appBaseUrl"],
  env: {
    LINE_LOGIN_CHANNEL_ID: { how: "console", secret: false },
    LINE_LOGIN_CHANNEL_SECRET: { how: "console", secret: true },
    LINE_PROVIDER_ID: { how: "console", secret: false },
  },
  console: "https://developers.line.biz/console/",
  humanOnly: ["login", "identity", "consent"],
  guide: "docs/setup/services/line.md",
};
