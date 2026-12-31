// src/domains/core/setting/plugs/settingFields/maintenance.ts
// メンテナンスの入切と期間(1 つのキー: 片方だけ変えると意味が壊れる値は部分を持つ 1 つのキーにする)。
// 判定は ../utils/maintenanceWindow.ts の activeMaintenanceLevel(期間の中なら段、外なら null)。読み手は settingService と /maintenance の loader。
// 段 level: normal(通常: 今までのメンテ) | strict(厳しい: 書き込みは maintenance: "always" の route だけ、cron も "always" だけ。画面は同じ)。
// level は設定画面に出さない(ui の parts に無い): strict では管理者の保存も 503 になり画面から戻せなくなるため。
// 立てて戻すのは codeValues・終了日時(endAt)だけ(src/domains/core/setting/README.md「メンテナンスの段」)

import { z } from "zod";

import type { SettingFieldDefinition } from "@/domains/core/setting/types/definition";

export const field = {
  schema: z
    .object({
      enabled: z.coerce.boolean().default(false),
      startAt: z.coerce.date().nullable().default(null),
      endAt: z.coerce.date().nullable().default(null),
      level: z.enum(["normal", "strict"]).default("normal"),
    })
    .default({}),
  ui: {
    section: "maintenance",
    order: 10,
    parts: {
      enabled: { order: 10, field: { label: "メンテナンスモード", formInput: "switchInput" } },
      startAt: { order: 20, field: { label: "開始日時", formInput: "datetimeInput", placeholder: "未指定なら有効化直後から" } },
      endAt: { order: 30, field: { label: "終了日時", formInput: "datetimeInput", placeholder: "未指定なら自動解除しない" } },
    },
  },
} satisfies SettingFieldDefinition;
