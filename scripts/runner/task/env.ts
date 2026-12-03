// scripts/runner/task/env.ts
// pnpm task の env ファイルを読む(prepare.ts の loadEnvFile)。run.ts の最初の import に置く: 後ろの静的 import(@/lib/cron など)が
// @/lib/drizzle を読むと、その時の DATABASE_URL で db が決まる(空なら未設定の db のまま)ため、どの import よりも先に読む。
import { loadEnvFile } from "./prepare";

loadEnvFile("pnpm task");
