// src/lib/domain/fields/fieldTypes.mjs
// entity.json の項目の型（fieldType）の意味を決める表。型の意味の持ち主はここ 1 か所で、
// 生成器（scripts/structure/domain。spec/fieldTypes.mjs は再 export）も実行時（フォームの初期値・checkbox の単複・編集時の日時変換）も
// fieldTypeSpec(type) とここの導出関数でこの表を引く。ここ以外に型名の集合や型名の比較を書かない。
// .mjs なのは、tsx を通さない生成器（node）からも TypeScript からも import できるようにするため（relationOptions.mjs と同じ）。
//
// 新しい型を足すときは FIELD_TYPES に 1 行足し（formDefault は必ず書く）、src/lib/domain/fields/fieldFormInputs.mjs に入力種別を足す。
// 型名の union（FieldTypeName・NeonFieldType・FirestoreFieldType）は fieldTypeNames.ts がこの表から導くので手で足さない。
// 表に無い型は「未知型」: 生成器は型名をそのまま列関数に出して警告、フォームの初期値は ""、日時変換も複数選択もしない。
// 型名は小文字化せずにそのまま引く（"timestamp with time zone" は未知型）。
//
// 生成器が読む属性:
//   column    drizzle-orm/pg-core の列関数（無ければ型名そのまま。配列・enum は生成器が別扱い）
//   columnOptions 列関数の第 2 引数（mode: "number" = 読み出しを number にする・DB の列型は変わらない | precision / scale = 桁数 |
//             withTimezone = タイムゾーン付き）。無ければ第 2 引数なし
//   zod       Zod の式（無ければ z.any()。datetime の型は datetime 属性で決まる）
//   ts        TS の型（無ければ any）
//   text      文字列系: Zod で .trim()、必須なら .min(1)、任意なら emptyToNull を通す
//   emailFormat メールアドレスの形: Zod で .email()、任意なら "" も通す
//   requiredByRefine Zod の式が値の無いこと（undefined）も通すので、必須は .refine で確かめる
//   hashOnWrite 保存前にハッシュする（Zod の transform で lib passwordHash の hashPasswordPreservingNullish）
//   enumValues 値は項目の options のどれか（Zod は z.enum、TS は値の union、列は生成器が別扱い）
//   numeric   数値系: 選択肢の値を数値で読む、デフォルト値を数値で読む
//   media     メディア列（storage binding の対象。1 列 = 1 ファイル。複数は mediaCollection）
//   array     配列列（text[]、必須は空配列既定）。フォームの checkbox はこの型だけ複数選択にする
//   presenter 表示フォーマッタの種類（無ければ formInput で決める）
//   noDefault entity.json の defaultValue を持てない（生成前の検査 checks/fields.mjs が止める）
//   collection 主の集まり（列を持たない。従属の登録の行の並びを lib の collections で読み書きする。項目の collection キーで宣言）
//   retired   廃止した型: 生成前の検査（checks/retiredFieldTypes.mjs）が移り先の案内文で止める。実行時は見ない
//   foreignKey 関連（belongsTo・belongsToMany）の外部キーに使える DB（"Neon" / "Firestore" の並び。生成前の検査 checks/relations.mjs）
//   idTypeOf  主キーの型 idType のこの値の外部キーはこの型（従属ドメインの belongsTo の列、render/collections/childDomainConfig.mjs）
// 意味の属性（生成器と実行時の両方が読む）:
//   datetime  日時の型: Zod は required で requiredDatetime / nullableDatetime、編集フォームでは値を Date にする
//   formDefault  フォームの初期値（entity.json の defaultValue が無いとき）。全行に書く（undefined も値）。配列は呼ぶたびに複製して返す
//   formDefaultWithChoices  選択肢のある項目（formInput "radio" か options あり）での初期値。無ければ formDefault
// 実行時だけが読む属性:
//   importValue  CSV 取り込み（src/lib/dataMigration/import）で文字列をどう読むか: "date" = 日付・日時（読めない値は null）、
//                "time" = 時刻（空欄だけ null、値はそのまま。不正な値は DB への書き込みで行のエラー）、"number" = 数値（読めない値は null）。
//                無ければそのまま（配列は array 属性で別に扱う）

export const FIELD_TYPES = {
  string: { column: "text", zod: "z.string()", ts: "string", text: true, foreignKey: ["Neon", "Firestore"], idTypeOf: "string", formDefault: "" },
  email: { column: "text", zod: "z.string()", ts: "string", text: true, emailFormat: true, formDefault: "" },
  password: { column: "text", zod: "z.string()", ts: "string", text: true, hashOnWrite: true, formDefault: "" },
  uuid: { column: "uuid", zod: "z.string()", ts: "string", text: true, foreignKey: ["Neon"], idTypeOf: "uuid", formDefault: "" },
  mediaUploader: { column: "text", zod: "z.string()", ts: "string", text: true, media: true, noDefault: true, formDefault: "" },
  integer: { importValue: "number", column: "integer", zod: "z.coerce.number().int()", ts: "number", numeric: true, presenter: "number", foreignKey: ["Neon"], idTypeOf: "number", formDefault: undefined },
  number: { importValue: "number", zod: "z.coerce.number().int()", ts: "number", numeric: true, presenter: "number", foreignKey: ["Firestore"], formDefault: undefined },
  float: { importValue: "number", column: "doublePrecision", zod: "z.coerce.number()", ts: "number", numeric: true, presenter: "number", formDefault: undefined },
  bigint: { importValue: "number", column: "bigint", columnOptions: { mode: "number" }, zod: "z.coerce.number().int()", ts: "number", numeric: true, formDefault: undefined },
  "numeric(10,2)": { importValue: "number", column: "numeric", columnOptions: { precision: 10, scale: 2, mode: "number" }, zod: "z.coerce.number()", ts: "number", numeric: true, formDefault: undefined },
  boolean: { column: "boolean", zod: "z.coerce.boolean()", ts: "boolean", presenter: "boolean", formDefault: false, formDefaultWithChoices: undefined },
  date: { importValue: "date", column: "date", zod: "z.string()", ts: "string", text: true, formDefault: "" },
  time: { importValue: "time", column: "time", zod: "z.string()", ts: "string", text: true, formDefault: "" },
  timestamp: { importValue: "date", datetime: true, ts: "Date", noDefault: true, formDefault: undefined },
  "timestamp With Time Zone": { importValue: "date", column: "timestamp", columnOptions: { withTimezone: true }, datetime: true, ts: "Date", noDefault: true, formDefault: undefined },
  // jsonb / map は値なし。schema の .default() や DB の既定値に任せる（"" だと record / object の schema で落ちる）
  jsonb: { column: "jsonb", zod: "z.unknown()", ts: "any", requiredByRefine: true, noDefault: true, formDefault: undefined },
  array: { zod: "z.array(z.string())", ts: "string[]", array: true, presenter: "stringArray", noDefault: true, formDefault: [] },
  stringArray: { zod: "z.array(z.string())", ts: "string[]", array: true, presenter: "stringArray", noDefault: true, formDefault: [] },
  enum: { presenter: "enum", enumValues: true, formDefault: undefined },
  mediaCollection: { ts: "string[]", collection: true, noDefault: true, formDefault: [] },
  // 入力欄の候補（formInputs.mjs）にあり、生成器の属性を持たない型。生成器の答えは未知型と同じ（型名そのままの列関数・z.any()・any）
  Point: { formDefault: "" },
  map: { formDefault: undefined },
  geopoint: { formDefault: "" },
  reference: { foreignKey: ["Firestore"], formDefault: "" },
  null: { formDefault: "" },
  // 廃止。生成器は止める。まだ列を持つ fork のために実行時の初期値は残す
  mediaUploaderMulti: {
    formDefault: [],
    retired:
      '複数のメディアは mediaCollection（集まり）に移してください。手順: src/lib/crud/collections/Usage.md「既存の mediaUploaderMulti 列からの移行」',
  },
};

/**
 * 型の行 1 つの形(属性の意味は上の頭のコメント)
 * @typedef {{
 *   column?: string,
 *   columnOptions?: Record<string, string | number | boolean>,
 *   zod?: string,
 *   ts?: string,
 *   text?: boolean,
 *   emailFormat?: boolean,
 *   requiredByRefine?: boolean,
 *   hashOnWrite?: boolean,
 *   enumValues?: boolean,
 *   numeric?: boolean,
 *   media?: boolean,
 *   array?: boolean,
 *   presenter?: string,
 *   noDefault?: boolean,
 *   collection?: boolean,
 *   retired?: string,
 *   foreignKey?: readonly ("Neon" | "Firestore")[],
 *   idTypeOf?: "uuid" | "string" | "number",
 *   datetime?: boolean,
 *   formDefault?: unknown,
 *   formDefaultWithChoices?: unknown,
 *   importValue?: "date" | "time" | "number",
 * }} FieldTypeSpec
 */

/** @type {FieldTypeSpec} */
const UNKNOWN_SPEC = Object.freeze({});
const UNKNOWN_FORM_DEFAULT = "";

/**
 * 型の行（表に無い型・undefined は空の行）
 * @param {string | undefined} fieldType
 * @returns {FieldTypeSpec}
 */
export function fieldTypeSpec(fieldType) {
  if (fieldType === undefined || !Object.hasOwn(FIELD_TYPES, fieldType)) return UNKNOWN_SPEC;
  return /** @type {FieldTypeSpec} */ (FIELD_TYPES[/** @type {keyof typeof FIELD_TYPES} */ (fieldType)]);
}

const spec = fieldTypeSpec;

/**
 * drizzle-orm/pg-core の列関数名（未知の型は型名そのまま）
 * @param {string} fieldType
 * @returns {string}
 */
export function columnFunction(fieldType) {
  return spec(fieldType).column ?? fieldType;
}

/**
 * 列関数の第 2 引数の式（例: `{ precision: 10, scale: 2, mode: "number" }`。無ければ undefined）
 * @param {string | undefined} fieldType
 * @returns {string | undefined}
 */
export function columnOptionsLiteral(fieldType) {
  const options = spec(fieldType).columnOptions;
  if (!options) return undefined;
  const entries = Object.entries(options).map(([key, value]) => `${key}: ${typeof value === "string" ? `"${value}"` : value}`);
  return `{ ${entries.join(", ")} }`;
}

/**
 * Zod の式。datetime は required で分ける（未知の型は z.any()）
 * @param {string | undefined} fieldType
 * @returns {string}
 */
export function zodType(fieldType, required = false) {
  if (spec(fieldType).datetime) return required ? "requiredDatetime" : "nullableDatetime";
  return spec(fieldType).zod ?? "z.any()";
}

/**
 * TS の型（未知の型は any）
 * @param {string | undefined} fieldType
 * @returns {string}
 */
export function tsType(fieldType) {
  return spec(fieldType).ts ?? "any";
}

/** @param {string | undefined} fieldType */
export const isTextFieldType = (fieldType) => Boolean(spec(fieldType).text);
/** @param {string | undefined} fieldType */
export const isEnumFieldType = (fieldType) => Boolean(spec(fieldType).enumValues);
/** @param {string | undefined} fieldType */
export const isEmailFieldType = (fieldType) => Boolean(spec(fieldType).emailFormat);
/** 必須を .refine で確かめる型（Zod の式が undefined も通す） @param {string | undefined} fieldType */
export const isRequiredByRefineFieldType = (fieldType) => Boolean(spec(fieldType).requiredByRefine);
/** 保存前にハッシュする型 @param {string | undefined} fieldType */
export const isHashOnWriteFieldType = (fieldType) => Boolean(spec(fieldType).hashOnWrite);
/** @param {string | undefined} fieldType */
export const isNumericFieldType = (fieldType) => Boolean(spec(fieldType).numeric);
/** @param {string | undefined} fieldType */
export const isArrayFieldType = (fieldType) => Boolean(spec(fieldType).array);
/** 日時の型（編集フォームで値を Date にする） @param {string | undefined} fieldType */
export const isTimestampFieldType = (fieldType) => Boolean(spec(fieldType).datetime);
/** @param {string | undefined} fieldType */
export const isMediaFieldType = (fieldType) => Boolean(spec(fieldType).media);
/** @param {string | undefined} fieldType */
export const isCollectionFieldType = (fieldType) => Boolean(spec(fieldType).collection);
/** @param {string | undefined} fieldType */
export const allowsDefaultValue = (fieldType) => !spec(fieldType).noDefault;
/** @param {string | undefined} fieldType */
export const presenterKind = (fieldType) => spec(fieldType).presenter;

/** CSV 取り込みの値の形（"date" | "time" | "number" | undefined = そのまま） @param {string | undefined} fieldType */
export const importValueShape = (fieldType) => spec(fieldType).importValue;

/** formInput "checkbox" を複数選択（CheckGroupInput）にする型 = 値が文字列の配列の型（array 属性） @param {string | undefined} fieldType */
export const isCheckGroupFieldType = (fieldType) => isArrayFieldType(fieldType);

/**
 * 廃止した型なら移り先の案内文
 * @param {string | undefined} fieldType
 * @returns {string | undefined}
 */
export function retiredFieldTypeMessage(fieldType) {
  const retired = spec(fieldType).retired;
  return typeof retired === "string" ? retired : undefined;
}

/**
 * フォームの初期値（entity.json の defaultValue が無いときの値）。未知の型は ""
 * @param {{ fieldType?: string, formInput?: string, options?: unknown }} field
 * @returns {unknown}
 */
export function formDefaultFor(field) {
  const row = spec(field.fieldType);
  const hasChoices = field.formInput === "radio" || (Array.isArray(field.options) && field.options.length > 0);
  /** @type {unknown} */
  let value = UNKNOWN_FORM_DEFAULT;
  if (hasChoices && Object.hasOwn(row, "formDefaultWithChoices")) value = row.formDefaultWithChoices;
  else if (Object.hasOwn(row, "formDefault")) value = row.formDefault;
  // 表の配列を共有すると別のフォーム同士で値が混ざるので、呼ぶたびに新しい配列にする
  return Array.isArray(value) ? [...value] : value;
}

/**
 * 関連の外部キーに使える型（foreignKey 属性）
 * @param {string} dbEngine "Neon" | "Firestore"
 * @returns {Set<string>}
 */
export function foreignKeyFieldTypes(dbEngine) {
  return new Set(Object.keys(FIELD_TYPES).filter((t) => (fieldTypeSpec(t).foreignKey ?? []).some((engine) => engine === dbEngine)));
}

/**
 * 主キーの型 idType の値を外部キーに持つ時の型（idTypeOf 属性）。知らない idType は undefined
 * @param {string | undefined} idType
 * @returns {string | undefined}
 */
export function foreignKeyFieldTypeOfIdType(idType) {
  return Object.keys(FIELD_TYPES).find((t) => idType !== undefined && fieldTypeSpec(t).idTypeOf === idType);
}

/** メディア列（ファイル台帳との連動 = createCrudService の storage binding を持つ列。binding は Drizzle 専用） */
export const MEDIA_FIELD_TYPES = new Set(Object.keys(FIELD_TYPES).filter((t) => fieldTypeSpec(t).media));

/**
 * メディア列を { name } で返す
 * @param {{ fields?: Array<{ name: string, fieldType: string }> } | null | undefined} config
 */
export function collectMediaFields(config) {
  if (!Array.isArray(config?.fields)) return [];
  return config.fields.filter((f) => MEDIA_FIELD_TYPES.has(f.fieldType)).map((f) => ({ name: f.name }));
}

/**
 * 選択肢（options）を持つ項目。constants/<登録名>Field.ts と types/<登録名>Field.ts の生成対象
 * @template {{ options?: unknown }} F
 * @param {{ fields?: F[] } | null | undefined} config
 * @returns {F[]}
 */
export function collectOptionFields(config) {
  return (config?.fields || []).filter((field) => Array.isArray(field.options) && field.options.length > 0);
}

/** @param {{ fields?: Array<{ options?: unknown }> } | null | undefined} config */
export function hasOptionFields(config) {
  return collectOptionFields(config).length > 0;
}
