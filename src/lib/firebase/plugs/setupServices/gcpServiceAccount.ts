// src/lib/firebase/plugs/setupServices/gcpServiceAccount.ts
// 増設点 setupServices(lib setup)のセットアップ定義 gcpServiceAccount: GCP のサービスアカウントの鍵。鍵を読むのは lib/firebase だけ(src/config/lib/firebase.config.ts)。ストレージが常に開いているので常に出る。手順: docs/setup/services/gcpServiceAccount.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "GCP のサービスアカウントの鍵",
  label: "GCP サービスアカウント",
  category: "cloudKey",
  need: { always: true },
  env: {
    MY_SERVICE_ACCOUNT_KEY: { how: "console", secret: true },
  },
  console: "https://console.cloud.google.com/iam-admin/serviceaccounts",
  humanOnly: ["login", "payment"],
  guide: "docs/setup/services/gcpServiceAccount.md",
};
