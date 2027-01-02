// src/lib/clarity/plugs/setupServices/clarity.ts
// 増設点 setupServices(lib setup)のセットアップ定義 clarity: Microsoft Clarity(画面の録画)。
// need が空 = 任意(ID を入れたリポでだけ使うと数える)。ID を入れただけでは録画しない。手順: docs/setup/services/clarity.md

import type { SetupService } from "@/lib/setup/points";

export const service: SetupService = {
  title: "Microsoft Clarity(画面の録画)",
  label: "Clarity",
  category: "tracking",
  need: {},
  env: {
    NEXT_PUBLIC_MICROSOFT_CLARITY_ID: { how: "console", secret: false },
  },
  console: "https://clarity.microsoft.com/",
  humanOnly: ["login", "consent"],
  guide: "docs/setup/services/clarity.md",
};
