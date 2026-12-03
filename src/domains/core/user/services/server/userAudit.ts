// src/domains/core/user/services/server/userAudit.ts
// users の土台(userBase、createCrudService)の監査の設定。監査の対象は wrapper が明示記録しない情報の変更だけに絞る:
// status / role は changeStatus / changeRole 等の wrapper が個別の action("user.status.changed" 等)で記録する。
// 1 件の論理削除・物理削除も wrapper(softDelete の user.soft_deleted・hardDelete の user.hard_deleted、理由つき)が書くので、
// crud には wrapperRecorded で同じ操作の user.deleted / user.hard_deleted を書かせない(1 操作 1 行)

import { auditLogger } from "@/domains/core/auditLog/services/server";
import type { AuditConfig } from "@/lib/crud/server";

export const USER_AUDIT: AuditConfig = {
  enabled: true,
  targetType: "user",
  actionPrefix: "user",
  trackedFields: ["email", "name", "phoneNumber", "adminMemo"],
  bulkMode: "detail",
  retentionDays: 730,
  wrapperRecorded: ["deleted", "hard_deleted"],
  recorder: auditLogger,
};
