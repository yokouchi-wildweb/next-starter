// src/lib/storage/plugs/setupCards/gcs.ts
// 増設点 setupCards(lib setup)の札 gcs: Google Cloud Storage(ファイルの置き場)。バケットの名前。手順: docs/setup/services/gcs.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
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
