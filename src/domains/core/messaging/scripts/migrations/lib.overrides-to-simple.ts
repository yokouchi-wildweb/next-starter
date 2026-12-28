// src/domains/core/messaging/scripts/migrations/lib.overrides-to-simple.ts
// 移行 messaging:overrides-to-simple の変換(純関数、DB を読まない)。
// 上流の連絡 14 本は形 link・alert・welcome・statement・notice からシンプル(D241)へ移った(指令 23)。管理画面で直した文言の行
// (message_overrides、旧い欄の鍵)を、指令 23 と同じ順で新しい欄(見出し・本文・表・ボタン)の行にする。
// - 旧い既定の文(コードの値)はここに凍結した(移った後のコードには無い)。書き換えの無い欄は旧い既定の文で本文を組む
// - 本文の行は本文に入る欄のどれかを直した時だけ作る。見出し・件名・表・ボタンは同じ鍵の行を今の版で書き直す
// - 消えた欄(プリヘッダー・札・URL の案内・短い本文・決まり文句の末尾)の書き換えは移さず dropped に出す。決まり文句と違う末尾の書き換えは本文の末尾へ
// - 今の版の行(移行の前に新しい画面で直した行)はそのまま。同じ欄の行が在れば作らず conflicts に出す

/** 今のシンプルの版(simple/layout.ts の version) */
export const SIMPLE_VERSION = 2;

/** 新しい欄の鍵 */
const NEW_FIELDS = new Set(["subject", "image", "heading", "body", "details", "button"]);

type Row = { key: string; value: string };
type Button = { label: string; url: string };
type Kind = "link" | "alert" | "welcome" | "statement" | "notice";

type Recipe = {
  kind: Kind;
  /** 旧い既定の値(指令 23 の前のコードの値) */
  old: Record<string, unknown>;
  /** 本文に今の順で連ねる旧い欄 */
  bodyParts: string[];
  /** 末尾の注意書きが連絡だけの文(本文へ)か、メール全体の決まり文句(消す)か */
  footer: "body" | "common" | "none";
  /** お問い合わせ先の行を表へ移した連絡(D129) */
  contactRow?: boolean;
};

const CONTACT_LINE = "お問い合わせ先: {{contactEmail}}";
const NOT_YOU = `お心当たりがない場合:\n第三者による不正な操作のおそれがあります。お手数ですが、下記のお問い合わせ先までご連絡ください。\n${CONTACT_LINE}`;
const AUTO = "このメールは自動送信されています。返信は受け付けておりません。";
const ASK = "ご不明な点がございましたら、\nお気軽にお問い合わせください。";
const LINK_GUIDE = "ボタンがクリックできない場合は、以下のURLをブラウザに貼り付けてください。";

/** 連絡の鍵 → 変換の材料(14 本) */
export const RECIPES: Readonly<Record<string, Recipe>> = {
  "auth.verification": {
    kind: "link",
    footer: "body",
    bodyParts: ["received", "buttonGuide"],
    old: {
      subject: "メールアドレスの確認",
      preheader: "メールアドレスの確認",
      heading: "メールアドレスの確認",
      received: "{{email}} 宛に登録のリクエストを受け付けました。",
      buttonGuide: "以下のボタンをクリックして、メールアドレスの確認を完了してください。",
      button: { label: "メールアドレスを確認する", url: "{{verificationUrl}}" },
      urlGuide: LINK_GUIDE,
      footer: "このメールに心当たりがない場合は、無視してください。",
    },
  },
  "auth.earlyRegistration": {
    kind: "link",
    footer: "body",
    bodyParts: ["received", "buttonGuide"],
    old: {
      subject: "【{{serviceNameShort}}】事前登録のメールアドレス確認",
      preheader: "【{{serviceNameShort}}】事前登録のメールアドレス確認",
      heading: "事前登録のメールアドレス確認",
      received: "{{email}} 宛に事前登録のリクエストを受け付けました。",
      buttonGuide: "以下のボタンをクリックして、メールアドレスの確認を完了してください。",
      button: { label: "メールアドレスを確認する", url: "{{verificationUrl}}" },
      urlGuide: LINK_GUIDE,
      footer: "このメールに心当たりがない場合は、無視してください。",
    },
  },
  "auth.emailChange": {
    kind: "link",
    footer: "body",
    bodyParts: ["received", "buttonGuide"],
    old: {
      subject: "メールアドレス変更の確認",
      preheader: "メールアドレス変更の確認",
      heading: "メールアドレス変更の確認",
      received: "メールアドレスを {{newEmail}} に変更するリクエストを受け付けました。",
      buttonGuide: "以下のボタンをクリックして、メールアドレスの変更を完了してください。",
      button: { label: "メールアドレスを変更する", url: "{{verificationUrl}}" },
      urlGuide: LINK_GUIDE,
      footer: "このメールに心当たりがない場合は、無視してください。\nメールアドレスは変更されません。",
    },
  },
  "auth.passwordReset": {
    kind: "link",
    footer: "body",
    bodyParts: ["received", "buttonGuide"],
    old: {
      subject: "パスワードのリセット",
      preheader: "パスワードのリセット",
      heading: "パスワードのリセット",
      received: "パスワードリセットのリクエストを受け付けました。",
      buttonGuide: "以下のボタンをクリックして、新しいパスワードを設定してください。",
      button: { label: "パスワードをリセットする", url: "{{resetUrl}}" },
      urlGuide: LINK_GUIDE,
      footer: "このメールに心当たりがない場合は、無視してください。\nパスワードは変更されません。",
    },
  },
  "auth.accountLocked": {
    kind: "alert",
    footer: "common",
    bodyParts: ["explanation", "notYou", "ifYou"],
    old: {
      subject: "【重要】アカウントがセキュリティロックされました",
      preheader: "アカウントがセキュリティロックされました",
      heading: "アカウントがセキュリティロックされました",
      explanation: "ご利用のアカウントで連続したログイン失敗が検知されたため、安全のためアカウントを一時的にロックしました。",
      details: [{ key: "発生時刻", value: "{{occurredAt}}" }],
      notYou: "お心当たりがない場合:\n第三者によるログイン試行の可能性があります。サポートまでご連絡のうえ、パスワード変更をご検討ください。",
      footer: AUTO,
    },
  },
  "auth.emailChanged": {
    kind: "alert",
    footer: "common",
    contactRow: true,
    bodyParts: ["explanation", "notYou", "ifYou"],
    old: {
      subject: "【重要】メールアドレスが変更されました",
      preheader: "メールアドレスが変更されました",
      heading: "メールアドレスが変更されました",
      explanation: "ご利用のアカウントのメールアドレスが変更されました。今後のお知らせは新しいメールアドレスへ届きます。",
      details: [{ key: "変更時刻", value: "{{occurredAt}}" }],
      notYou: NOT_YOU,
      footer: AUTO,
    },
  },
  "auth.passwordChanged": {
    kind: "alert",
    footer: "common",
    contactRow: true,
    bodyParts: ["explanation", "notYou", "ifYou"],
    old: {
      subject: "【重要】パスワードが変更されました",
      preheader: "パスワードが変更されました",
      heading: "パスワードが変更されました",
      explanation: "パスワードが変更されました。ほかの端末のログインは解除されています。",
      details: [{ key: "変更時刻", value: "{{occurredAt}}" }],
      notYou: NOT_YOU,
      footer: AUTO,
    },
  },
  "auth.loginAdded": {
    kind: "alert",
    footer: "common",
    contactRow: true,
    bodyParts: ["explanation", "notYou", "ifYou"],
    old: {
      subject: "【重要】ログインの方法が追加されました",
      preheader: "ログインの方法が追加されました",
      heading: "ログインの方法が追加されました",
      explanation: "ご利用のアカウントに、{{provider}} のアカウントでログインする方法が追加されました。",
      details: [
        { key: "提供元", value: "{{provider}}" },
        { key: "追加時刻", value: "{{occurredAt}}" },
      ],
      notYou: NOT_YOU,
      footer: AUTO,
    },
  },
  "user.registrationComplete": {
    kind: "welcome",
    footer: "common",
    bodyParts: ["thanks", "guide"],
    old: {
      subject: "【{{serviceNameShort}}】会員登録が完了しました",
      preheader: "【{{serviceNameShort}}】会員登録が完了しました",
      badge: "登録完了",
      heading: "会員登録が完了しました",
      thanks: "{{displayName}} 様\n\nこの度は、{{serviceNameShort}}に\nご登録いただき、\n誠にありがとうございます。",
      guide: "早速サービスをご利用ください。",
      button: { label: "トップページへ", url: "{{siteUrl}}" },
      footer: ASK,
    },
  },
  "user.earlyRegistrationComplete": {
    kind: "welcome",
    footer: "common",
    bodyParts: ["thanks", "guide"],
    old: {
      subject: "【{{serviceNameShort}}】事前登録が完了しました",
      preheader: "【{{serviceNameShort}}】事前登録が完了しました",
      badge: "事前登録完了",
      heading: "事前登録が完了しました",
      thanks: "{{displayName}} 様\n\nこの度は、{{serviceNameShort}}の\n事前登録にお申し込みいただき、\n誠にありがとうございます。",
      guide: "サービス開始時に改めてご案内いたします。\n今しばらくお待ちください。",
      footer: ASK,
    },
  },
  "wallet.expiringNotice": {
    kind: "statement",
    footer: "common",
    bodyParts: ["addressee", "body"],
    old: {
      subject: "{{currencyLabel}}の有効期限が近づいています",
      preheader: "【{{serviceNameShort}}】{{currencyLabel}}の有効期限が近づいています",
      badge: "{{serviceNameShort}} からのお知らせ",
      addressee: "{{displayName}} 様",
      body: "{{amount}} が {{expiresOn}} に有効期限を迎えます。\n期限を過ぎた分は失効しますので、お早めにご利用ください。",
      footer: ASK,
      shortBody: "{{amount}} が {{expiresOn}} に失効します。",
    },
  },
  "wallet.expiredNotice": {
    kind: "statement",
    footer: "common",
    bodyParts: ["addressee", "body"],
    old: {
      subject: "{{currencyLabel}}が失効しました",
      preheader: "【{{serviceNameShort}}】{{currencyLabel}}が失効しました",
      badge: "{{serviceNameShort}} からのお知らせ",
      addressee: "{{displayName}} 様",
      body: "有効期限切れにより {{amount}} が失効しました。\n失効後の残高: {{balanceAfter}}",
      footer: ASK,
      shortBody: "有効期限切れにより {{amount}} が失効しました。（残高: {{balanceAfter}}）",
    },
  },
  "bankTransferReview.transferCheck": {
    kind: "statement",
    footer: "common",
    bodyParts: ["addressee", "body", "shortBody"],
    old: {
      subject: "お振込に関するお知らせ",
      preheader: "お振込のご確認に関するお知らせです",
      badge: "{{serviceNameShort}} からのお知らせ",
      addressee: "{{displayName}} 様",
      body: "{{submittedDates}} にお申し出いただいたお振込({{paymentAmounts}})について、ご連絡いたします。",
      footer: ASK,
      shortBody: "お振込のご確認に関する重要なお知らせをメールにて送付しております。お手数をおかけいたしますが、ご確認のほどお願いいたします。",
    },
  },
  "wallet.adjustmentNotice": {
    kind: "notice",
    footer: "none",
    bodyParts: ["blocks"],
    old: {
      subject: "{{currencyLabel}}残高が変更されました",
      blocks: [{ type: "paragraph", text: "操作: {{methodLabel}}\n金額: {{delta}}\n残高: {{balance}}{{reasonLine}}" }],
    },
  },
};

/** 移行が読む書き換えの行 */
export type OverrideRow = {
  messageKey: string;
  fieldPath: string;
  layoutVersion: number | null;
  value: unknown;
};

/** 移行が書く行(今の版のシンプルの欄) */
export type NewOverrideRow = { messageKey: string; fieldPath: string; layoutVersion: number; value: unknown; codeValue: unknown };

export type ConversionResult = {
  /** 消す旧い行 */
  remove: { messageKey: string; fieldPath: string }[];
  /** 書く新しい行 */
  insert: NewOverrideRow[];
  /** 移さなかった書き換え(消えた欄・段落でないブロック) */
  dropped: { messageKey: string; fieldPath: string; reason: string }[];
  /** 同じ欄の今の版の行が在るので作らなかった行 */
  conflicts: { messageKey: string; fieldPath: string }[];
};

/** 旧い行か(今の版でない、または新しい欄に無い鍵) */
function isOldRow(row: OverrideRow): boolean {
  return row.layoutVersion !== SIMPLE_VERSION || !NEW_FIELDS.has(row.fieldPath);
}

function blocksText(value: unknown): { text: string; skipped: boolean } {
  const blocks = Array.isArray(value) ? (value as { type?: string; text?: unknown }[]) : [];
  const paragraphs = blocks.filter((block) => block.type === "paragraph" && typeof block.text === "string");
  return { text: paragraphs.map((block) => block.text as string).join("\n\n"), skipped: paragraphs.length !== blocks.length };
}

function stripContactLine(text: string): string {
  const suffix = `\n${CONTACT_LINE}`;
  return text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;
}

function withContactRow(rows: Row[]): Row[] {
  return rows.some((row) => row.key === "お問い合わせ先") ? rows : [...rows, { key: "お問い合わせ先", value: "{{contactEmail}}" }];
}

/** 1 本の連絡の値(書き換えを重ねた旧い値)から新しい欄の値を組む */
function composeNew(recipe: Recipe, values: Record<string, unknown>, footerOverridden: boolean): Record<string, unknown> {
  const parts: string[] = [];
  for (const name of recipe.bodyParts) {
    const raw = values[name];
    if (name === "blocks") {
      parts.push(blocksText(raw).text);
      continue;
    }
    if (typeof raw !== "string") continue;
    parts.push(recipe.contactRow && name === "notYou" ? stripContactLine(raw) : raw);
  }
  const footer = typeof values.footer === "string" ? values.footer : "";
  if (recipe.footer === "body" || (recipe.footer === "common" && footerOverridden && footer.trim() !== (recipe.old.footer as string).trim())) {
    parts.push(footer);
  }
  const out: Record<string, unknown> = { subject: values.subject, body: parts.filter((part) => part.trim() !== "").join("\n\n") };
  if (typeof values.heading === "string") out.heading = values.heading;
  if (Array.isArray(values.details)) out.details = recipe.contactRow ? withContactRow(values.details as Row[]) : values.details;
  if (values.button) out.button = values.button as Button;
  return out;
}

/** 書き換えの無い時の新しい値(= 指令 23 の後のコードの値。試しで連絡の定義と突き合わせる) */
export function newCodeValues(messageKey: string): Record<string, unknown> {
  const recipe = RECIPES[messageKey];
  if (!recipe) throw new Error(`知らない連絡の鍵: ${messageKey}`);
  return composeNew(recipe, recipe.old, false);
}

/** 書き換えの行の全部 → 移行の結果。14 本以外の連絡の行は触らない */
export function convertOverrides(rows: readonly OverrideRow[]): ConversionResult {
  const result: ConversionResult = { remove: [], insert: [], dropped: [], conflicts: [] };
  const byMessage = new Map<string, OverrideRow[]>();
  for (const row of rows) {
    if (!RECIPES[row.messageKey]) continue;
    byMessage.set(row.messageKey, [...(byMessage.get(row.messageKey) ?? []), row]);
  }
  for (const [messageKey, messageRows] of byMessage) {
    const recipe = RECIPES[messageKey]!;
    const oldRows = messageRows.filter(isOldRow);
    if (oldRows.length === 0) continue;
    const current = new Set(messageRows.filter((row) => !isOldRow(row)).map((row) => row.fieldPath));
    const overridden = new Map(oldRows.map((row) => [row.fieldPath, row.value]));
    const merged = { ...recipe.old, ...Object.fromEntries(overridden) };
    const composed = composeNew(recipe, merged, overridden.has("footer"));
    const code = newCodeValues(messageKey);
    // 書く欄: 同じ鍵の欄 + 本文(本文に入る欄・残す末尾のどれかを直した時)
    const touchesBody =
      recipe.bodyParts.some((name) => overridden.has(name)) ||
      (overridden.has("footer") && (recipe.footer === "body" || composed.body !== code.body));
    const targets = new Set<string>();
    for (const fieldPath of overridden.keys()) {
      if (fieldPath === "subject" || fieldPath === "heading" || fieldPath === "button" || fieldPath === "details") targets.add(fieldPath);
    }
    if (touchesBody) targets.add("body");
    for (const fieldPath of targets) {
      if (current.has(fieldPath)) {
        result.conflicts.push({ messageKey, fieldPath });
        continue;
      }
      result.insert.push({ messageKey, fieldPath, layoutVersion: SIMPLE_VERSION, value: composed[fieldPath], codeValue: code[fieldPath] ?? null });
    }
    for (const row of oldRows) {
      result.remove.push({ messageKey, fieldPath: row.fieldPath });
      const kept = targets.has(row.fieldPath) || recipe.bodyParts.includes(row.fieldPath) || (row.fieldPath === "footer" && touchesBody);
      if (!kept) result.dropped.push({ messageKey, fieldPath: row.fieldPath, reason: "欄が無くなった(D236・D238・D241)" });
      if (row.fieldPath === "blocks" && blocksText(row.value).skipped) {
        result.dropped.push({ messageKey, fieldPath: "blocks", reason: "段落でないブロックは本文に移せない" });
      }
    }
  }
  return result;
}
