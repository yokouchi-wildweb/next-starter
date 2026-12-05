// src/lib/storage/plugs/setupServices/gcs.ts
// 増設点 setupServices(lib setup)のセットアップ定義 gcs: Google Cloud Storage(ファイルの置き場)。バケットの名前。手順: docs/setup/services/gcs.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Google Cloud Storage(ファイルの置き場)",
  need: { always: true },
  after: ["gcpServiceAccount"],
  env: {
    STORAGE_PUBLIC_BUCKET: { how: "console", secret: false },
    STORAGE_PRIVATE_BUCKET: { how: "console", secret: false },
  },
  console: "https://console.cloud.google.com/storage/browser",
  humanOnly: ["payment"],
  guide: "docs/setup/services/gcs.md",
};
