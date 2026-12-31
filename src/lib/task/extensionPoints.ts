// src/lib/task/extensionPoints.ts
// src/lib/task の拡張点の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md

export const extensionPoints = {
  // 差替点: 1 行スイッチ backup(タスクのバックアップの段。上流の呼び手 = 移行 messaging:overrides-to-simple)。上流の既定 = pg_dump で名指した表を
  // 運用者が渡すパス(--backup-to)へ。Neon などの fork は隣に backup.replace.ts(ブランチの写しなど)を作りスイッチを向け替える
  taskBackup: {
    change: "replace",
    default: "src/lib/task/backup.default.ts",
    type: { from: "@/lib/task/points", name: "TaskBackup" },
    side: "server",
  },
} as const;
