// src/lib/firebase/plugs/setupCards/firebase.ts
// 増設点 setupCards(lib setup)の札 firebase: Firebase(認証のクライアント)。選択表で auth か authClient に firebase を選んだ時に出る。手順: docs/setup/services/firebase.md

import type { SetupCard } from "@/lib/setup/points";

export const card: SetupCard = {
  title: "Firebase(認証のクライアント)",
  need: { backend: ["auth.firebase", "authClient.firebase"] },
  after: ["gcpServiceAccount"],
  env: {
    NEXT_PUBLIC_FIREBASE_API_KEY: { how: "console", secret: false },
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: { how: "console", secret: false },
  },
  console: "https://console.firebase.google.com",
  humanOnly: ["login", "consent"],
  guide: "docs/setup/services/firebase.md",
};
