// 生成物・編集不可: pnpm generate role が src/domains/core/userProfile/extensionPoints.ts から生成する
// src/domains/core/userProfile/extensions/profileConfigs.ts

import type { ProfileConfig } from "@/domains/core/userProfile/types";

export const profileConfigs: Record<string, ProfileConfig> = {
  contributor: {
    "roleId": "contributor",
    "fields": [
      {
        "name": "is_approved",
        "label": "承認状態",
        "fieldType": "boolean",
        "formInput": "switchInput"
      },
      {
        "name": "approved_at",
        "label": "承認日時",
        "fieldType": "timestamp With Time Zone",
        "formInput": "datetimeInput"
      },
      {
        "name": "approval_note",
        "label": "承認メモ",
        "fieldType": "string",
        "formInput": "textarea"
      }
    ],
    "tags": {
      "registration": [],
      "selfEdit": [],
      "adminEdit": [
        "is_approved",
        "approved_at",
        "approval_note"
      ]
    }
  } as ProfileConfig,
};
