// src/domains/core/auth/scripts/tasks/lib.safeErrorCode.ts
// 提供元と DB を触るタスクが、誤りのコードだけを記録に出すための部品(SDK や DB の誤りの文は番号・メール・id・ハッシュを含みうるので出さない)

/** 出してよいコードの形: Firebase の名前・SQLSTATE・node の通信の誤り。ほかの形は出さない */
const SAFE_CODE = /^(?:(?:auth|app)\/[a-z-]{1,60}|[0-9A-Z]{5}|E[A-Z_]{2,30})$/;

/** 誤りのコードだけを取り出す(包まれた誤りは cause をたどる)。無い・形が違う = "unknown" */
export function errorCodeOf(error: unknown): string {
  let current = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const { code, errorInfo, cause } = current as { code?: unknown; errorInfo?: { code?: unknown }; cause?: unknown };
    for (const candidate of [code, errorInfo?.code]) {
      if (typeof candidate === "string" && SAFE_CODE.test(candidate)) return candidate;
    }
    current = cause;
  }
  return "unknown";
}
