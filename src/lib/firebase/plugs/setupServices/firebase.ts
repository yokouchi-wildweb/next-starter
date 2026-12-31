// src/lib/firebase/plugs/setupServices/firebase.ts
// 増設点 setupServices(lib setup)のセットアップ定義 firebase: Firebase(認証のクライアント)。選択表の口 auth か phoneVerification で firebase を選んだ時に出る(どちらも server と画面の両方の実装)。請求先つきの GCP プロジェクトに足すと Blaze(従量)の確認が出る(人の手 payment)。手順: docs/setup/services/firebase.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Firebase(認証のクライアント)",
  label: "Firebase",
  category: "auth",
  need: { backend: ["auth.firebase", "phoneVerification.firebase"] },
  after: ["gcpServiceAccount"],
  env: {
    NEXT_PUBLIC_FIREBASE_API_KEY: { how: "console", secret: false },
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: { how: "console", secret: false },
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: { how: "console", secret: false },
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: { how: "console", secret: false },
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: { how: "console", secret: false },
    NEXT_PUBLIC_FIREBASE_APP_ID: { how: "console", secret: false },
  },
  console: "https://console.firebase.google.com",
  humanOnly: ["login", "consent", "payment"],
  guide: "docs/setup/services/firebase.md",
};
