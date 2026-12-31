// src/lib/phoneVerificationBackend/errorName.ts
// ログに書ける誤りの名前だけを取り出す(誤りの文や中身には番号・コード・id が入りうる)

export function errorName(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string") return code;
  return error instanceof Error ? error.name : "unknown";
}
