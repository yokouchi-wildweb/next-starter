// scripts/structure/domain/render/entities/profile/header.mjs
// プロフィールの登録の生成物の頭の 2 行(ドメインの生成物と同じ: 1 行目 = 道、2 行目 = 生成物の印)

import { GENERATED_MARK } from "../../output.mjs";
import { profileRegistrationOf } from "../../../../../../src/lib/domain/node.mjs";

/**
 * @param {string} roleId
 * @param {string} kind 登録のフォルダの中のファイル名(拡張子なし)
 */
export const profileFileHeader = (roleId, kind) => `// src/domains/core/userProfile/entities/${profileRegistrationOf(roleId)}/${kind}.ts\n// ${GENERATED_MARK}`;

/** userProfile のフォルダからの道(拡張子なし)の生成物の頭の 2 行 @param {string} rel */
export const profileFileHeaderAt = (rel) => `// src/domains/core/userProfile/${rel}.ts\n// ${GENERATED_MARK}`;
