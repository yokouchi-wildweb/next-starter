// src/lib/storage/plugs/setupServices/gcs.ts
// 増設点 setupServices(lib setup)のセットアップ定義 gcs: Google Cloud Storage(ファイルの置き場)。バケットの名前と公開ファイルの配信元。run の命令が開発の env まで書く(本番は渡す形を出す)。
// バケットは run の命令がサービスアカウントの鍵で作る(人の手は無い: 請求先はプロジェクトの作成の時 = gcpServiceAccount)。確かめは同じ命令の --dry-run が全項目 変更なし。手順: docs/setup/services/gcs.md
import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Google Cloud Storage(ファイルの置き場)",
  label: "Google Cloud Storage",
  category: "storage",
  need: { always: true },
  after: ["gcpServiceAccount"],
  env: {
    STORAGE_PUBLIC_BUCKET: { how: "run", secret: false },
    STORAGE_PRIVATE_BUCKET: { how: "run", secret: false },
    NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL: { how: "run", secret: false },
  },
  run: "pnpm ops storage setup -- --pub <GCP のプロジェクト ID>-pub --priv <GCP のプロジェクト ID>-priv --origin <アプリの公開 URL> --origin http://localhost:3000",
  check: "pnpm ops storage setup -- --origin <アプリの公開 URL> --origin http://localhost:3000 --dry-run",
  console: "https://console.cloud.google.com/storage/browser",
  humanOnly: [],
  guide: "docs/setup/services/gcs.md",
};
