// src/wiring/screen.tsx
// 画面の作り手の設定済み版: lib/screens の createScreenMaker に全部の画面の待つ間の表示(src/app/_layout/ScreenWait の 1 行スイッチ、fork は .replace で替える)を結ぶ。
// 画面(_screen/<Name>Screen.tsx・fork の _components/<X>Screen.tsx)はここの createScreen で書く。データに届かない。手順: src/lib/screens/README.md

import { createScreenMaker } from "@/lib/screens";
import { LeaveRemount } from "@/app/_layout/LeaveRemount";
import { ScreenWait } from "@/app/_layout/ScreenWait";

// 境界の外側の包み LeaveRemount = 離れた画面の中身を外し、戻った時に作り直す(D137・D151、上流の 2 か所の専用)
export const createScreen = createScreenMaker({ defaultFallback: <ScreenWait />, wrap: LeaveRemount });
