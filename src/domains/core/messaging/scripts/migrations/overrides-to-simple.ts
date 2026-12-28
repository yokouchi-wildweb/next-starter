// src/domains/core/messaging/scripts/migrations/overrides-to-simple.ts
// 移行(1 回きり、notice 20261228-182410-mail-common-shape): 上流の連絡 14 本の、管理画面で直した文言の行(message_overrides の旧い欄の鍵)を
// シンプルの欄(D241、指令 23)の行にする。変換は ./lib.overrides-to-simple.ts(純関数)。
// - 流す時: 新しいコードを出荷した直後(今動いている旧い版は旧い欄を読むので、先に流すと直した文言が効かなくなる)
// - 引数: --dry-run(書かずに移す・消す・捨てる行を出す)/ --backup-to=<パス>(本実行で必須。書く前に message_overrides を taskBackup で写す)
// - 本実行: 1 つの取引で 旧い行を消す → 新しい行を書く。止める鍵 migration:<notice>:messaging:overrides-to-simple
import { TaskNotStartedError, type OneShotTask } from "@/lib/task";

export const task: OneShotTask = {
  name: "messaging:overrides-to-simple",
  notice: "20261228-182410-mail-common-shape",
  dryRun: true,
  run: async () => {
    const args = process.argv.slice(3);
    const dryRun = args.includes("--dry-run");
    const { and, eq } = await import("drizzle-orm");
    const { db } = await import("@/lib/drizzle");
    const { MessageOverrideTable } = await import("@/domains/core/messaging/entities/drizzle");
    const { convertOverrides } = await import("./lib.overrides-to-simple");

    const backupInput = { label: "messaging:overrides-to-simple", tables: ["message_overrides"], args };
    if (!dryRun) {
      const { taskBackup } = await import("@/lib/task/node");
      await taskBackup.check(backupInput);
    }

    const rows = await db
      .select({
        messageKey: MessageOverrideTable.message_key,
        fieldPath: MessageOverrideTable.field_path,
        layoutVersion: MessageOverrideTable.layout_version,
        value: MessageOverrideTable.value,
      })
      .from(MessageOverrideTable);
    const result = convertOverrides(rows);
    const summary = {
      dryRun,
      read: rows.length,
      remove: result.remove,
      insert: result.insert.map(({ messageKey, fieldPath, value }) => ({ messageKey, fieldPath, value })),
      dropped: result.dropped,
      conflicts: result.conflicts,
    };
    if (dryRun) return summary;
    if (result.remove.length === 0) throw new TaskNotStartedError("移す行がありません(旧い欄の書き換えの行が無い)");

    const { taskBackup } = await import("@/lib/task/node");
    const backup = await taskBackup.run(backupInput);
    await db.transaction(async (tx) => {
      for (const { messageKey, fieldPath } of result.remove) {
        await tx
          .delete(MessageOverrideTable)
          .where(and(eq(MessageOverrideTable.message_key, messageKey), eq(MessageOverrideTable.field_path, fieldPath)));
      }
      for (const row of result.insert) {
        await tx.insert(MessageOverrideTable).values({
          message_key: row.messageKey,
          field_path: row.fieldPath,
          layout_version: row.layoutVersion,
          value: row.value,
          code_value: row.codeValue,
          updated_by: null,
        });
      }
    });
    return { ...summary, backup };
  },
};
