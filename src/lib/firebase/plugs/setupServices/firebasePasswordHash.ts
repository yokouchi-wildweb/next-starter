// src/lib/firebase/plugs/setupServices/firebasePasswordHash.ts
// 増設点 setupServices(lib setup)のセットアップ定義 firebasePasswordHash: Firebase から持ち込んだパスワードを自前のログインで照らす鍵 4 つ。
// 持ち込んだ人の居るリポだけの任意の定義(need が空): どれも無ければ「使わない」、一部だけなら足りない名前が出る。手順: docs/setup/services/firebasePasswordHash.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Firebase から持ち込んだパスワードの鍵",
  label: "Firebase のパスワードの鍵",
  category: "login",
  need: {},
  env: {
    FIREBASE_PASSWORD_HASH_SIGNER_KEY: { how: "console", secret: true },
    FIREBASE_PASSWORD_HASH_SALT_SEPARATOR: { how: "console", secret: true },
    FIREBASE_PASSWORD_HASH_ROUNDS: { how: "console", secret: false },
    FIREBASE_PASSWORD_HASH_MEM_COST: { how: "console", secret: false },
  },
  console: "https://console.firebase.google.com",
  humanOnly: ["login"],
  guide: "docs/setup/services/firebasePasswordHash.md",
};
