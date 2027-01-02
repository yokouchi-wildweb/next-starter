// src/lib/mail/smtp/createSmtpAdapter.ts
// メールの口の実装 smtp の本体: 外の SMTP サーバー(業者・レンタルサーバー)へ、暗号化した接続で 1 通ずつ送る。
// - 段を自分で分ける(つなぐ → ログイン → 送る)ために、nodemailer の Transporter でなく SMTPConnection を直に使う:
//   送っている途中の時間切れ・切断は、つなぐ時の失敗と同じ印(command "CONN")で出るので、誤りだけからは「もう受け付けられたか」を見分けられない
// - 1 通 = 1 接続(使い回さない): 使い回しの接続は関数が止まっている間に死に、次の送信が受付不明になって送り直せない
// - 暗号化は必須: 465 は最初から TLS、ほかの port は STARTTLS(サーバーが断れば資格も本文も送らずに止める)。証明書は必ず確かめる

import { render } from "@react-email/render";
import MailComposer from "nodemailer/lib/mail-composer";
import SMTPConnection from "nodemailer/lib/smtp-connection";

import type { MailAdapter, ProviderSendParams, SendMailResult } from "../adapter";
import { MailSendError, type MailSendErrorKind } from "../errors";
import { MailNotConfiguredError } from "../selectionErrors";

/** 送信の入口(submission)の port。env SMTP_PORT が無い時に使う */
const DEFAULT_PORT = 587;
/** 最初から TLS で話す port */
const IMPLICIT_TLS_PORT = 465;

/**
 * 待つ時間の上限(ミリ秒)。nodemailer の既定(120 秒・30 秒・600 秒)は関数の時間に収まらない
 * - connectMs: 名前を引き始めてから STARTTLS が済むまでの全体
 * - greetingMs: サーバーの最初の挨拶・STARTTLS の 1 段
 * - idleMs: ログインと送信の間の無応答
 */
const DEFAULT_TIMEOUTS = { connectMs: 10_000, greetingMs: 10_000, idleMs: 30_000 };

type Env = Readonly<Record<string, string | undefined>>;
type SmtpSettings = { host: string; port: number; user: string; password: string };

export type SmtpAdapterOptions = {
  /** env の読み手(送る時と isConfigured の時に読む) */
  env: () => Env;
  timeouts?: Partial<typeof DEFAULT_TIMEOUTS>;
  /** 信じる認証局を足す(テストの自己署名の証明書)。確かめを切る口は持たない */
  ca?: string;
};

/** 送信の段。send に入る前の失敗は、まだ何も渡していない */
type Stage = "connect" | "login" | "send";

/** nodemailer の誤りのうち分類に使う欄 */
type SmtpError = Error & { code?: unknown; command?: unknown; responseCode?: unknown };

/** env を読む。足りない名前(SMTP_PORT は番号でない時だけ)を missing に全部挙げる。値は載せない */
function readSettings(env: Env): { settings: SmtpSettings } | { missing: string[] } {
  const host = env.SMTP_HOST?.trim() ?? "";
  const user = env.SMTP_USER?.trim() ?? "";
  const password = env.SMTP_PASSWORD ?? "";
  const rawPort = env.SMTP_PORT?.trim() ?? "";
  const port = rawPort === "" ? DEFAULT_PORT : /^\d{1,5}$/.test(rawPort) ? Number(rawPort) : 0;
  const missing = [
    ...(host ? [] : ["SMTP_HOST"]),
    ...(port >= 1 && port <= 65535 ? [] : ["SMTP_PORT"]),
    ...(user ? [] : ["SMTP_USER"]),
    ...(password ? [] : ["SMTP_PASSWORD"]),
  ];
  return missing.length > 0 ? { missing } : { settings: { host, port, user, password } };
}

/**
 * 失敗の分類。
 * - 応答がある: 4xx = transient / 5xx = permanent(相手が断ったので受け付けていない)
 * - 応答が無い: 送る段の前 = transient / 送る前に手元で止まった = 中身の誤りは permanent・接続が無いのは transient /
 *   送る段に入ってからの時間切れ・切断 = unknown(受け付けた後かもしれないので自動で送り直さない)
 */
function classifySmtpError(error: SmtpError, stage: Stage): MailSendErrorKind {
  const response = typeof error.responseCode === "number" ? error.responseCode : 0;
  if (response >= 500 && response < 600) return "permanent";
  if (response >= 400 && response < 500) return "transient";
  if (stage !== "send") return "transient";
  // 応答の無い EENVELOPE・EMESSAGE = 宛先の形・大きさの上限などを nodemailer が送る前に断った
  if (error.code === "EENVELOPE" || error.code === "EMESSAGE") return "permanent";
  // API = 送る命令を始める前(ログインの後に接続が閉じていた)
  if (error.command === "API") return "transient";
  return "unknown";
}

/** 段ごとの誤り → MailSendError。status は HTTP の状態の欄なので null(応答の番号は文に入る) */
function toMailSendError(error: SmtpError, stage: Stage): MailSendError {
  const kind = classifySmtpError(error, stage);
  if (stage === "login") {
    // 受け取った命令(= 資格)を応答に写して返すサーバーがあるので、ログインの応答の文と元の誤りは載せない
    const response = typeof error.responseCode === "number" ? `応答 ${error.responseCode}` : "応答なし";
    return new MailSendError({ message: `メール送信に失敗しました（SMTP）: ログインできません(${response})`, kind, provider: "smtp", status: null });
  }
  return new MailSendError({ message: `メール送信に失敗しました（SMTP）: ${error.message}`, kind, provider: "smtp", status: null, cause: error });
}

/** 封筒に 1 件の宛先として書けるか(空白・カンマ・山括弧・制御文字を含む字は、複数の宛先や命令に読まれうる) */
function isSingleAddress(address: string): boolean {
  return /^[^\s,;<>@\p{Cc}]+@[^\s,;<>@\p{Cc}]+$/u.test(address);
}

/** 本文を組む。題名・名前・ヘッダの改行は組み立て(nodemailer)が空白に直す */
async function composeMessage(params: ProviderSendParams): Promise<{ raw: Buffer; messageId: string }> {
  const { to, subject, body, fromAddress, fromName, replyTo, headers } = params;
  // 描き終えた html があればそのまま送る(もう一度描かない)
  const html = "react" in body ? await render(body.react) : body.html;
  const text = "react" in body ? undefined : body.text;
  const message = new MailComposer({
    from: { name: fromName ?? "", address: fromAddress },
    to: { name: "", address: to },
    ...(replyTo ? { replyTo: { name: "", address: replyTo } } : {}),
    subject,
    html,
    ...(text !== undefined ? { text } : {}),
    ...(headers ? { headers } : {}),
    // 本文は字だけ。ファイルや URL を読みに行く道を閉じる
    disableFileAccess: true,
    disableUrlAccess: true,
  }).compile();
  const raw = await message.build();
  return { raw, messageId: message.messageId() };
}

/** 接続 1 本で 1 通を送る。失敗は MailSendError */
async function sendOverConnection(
  settings: SmtpSettings,
  options: SmtpAdapterOptions,
  envelope: { from: string; to: string },
  raw: Buffer,
): Promise<{ serverMessageId: string | null }> {
  const timeouts = { ...DEFAULT_TIMEOUTS, ...options.timeouts };
  const secure = settings.port === IMPLICIT_TLS_PORT;
  const connection = new SMTPConnection({
    host: settings.host,
    port: settings.port,
    secure,
    requireTLS: !secure,
    connectionTimeout: timeouts.connectMs,
    greetingTimeout: timeouts.greetingMs,
    socketTimeout: timeouts.idleMs,
    tls: { rejectUnauthorized: true, minVersion: "TLSv1.2", ...(options.ca ? { ca: options.ca } : {}) },
  });

  // 接続そのものの失敗は 'error'、断られて閉じた時は 'end' だけで来る段がある(段の callback は呼ばれない)。
  // 'error' の聞き手は終わりまで外さない(QUIT の後の切断で、聞き手の無い 'error' がプロセスを落とさないように)
  const broken = new Promise<never>((_, reject) => {
    connection.on("error", reject);
    // 閉じた直後に理由つきの callback が続く事があるので、そちらを先に通す
    connection.once("end", () => setImmediate(() => reject(new Error("サーバーが接続を閉じました"))));
  });
  broken.catch(() => {});

  let stage: Stage = "connect";
  try {
    await Promise.race([
      broken,
      new Promise<void>((resolve, reject) => connection.connect((error) => (error ? reject(error) : resolve()))),
    ]);
    stage = "login";
    await Promise.race([
      broken,
      new Promise<void>((resolve, reject) =>
        connection.login({ user: settings.user, pass: settings.password }, (error) => (error ? reject(error) : resolve())),
      ),
    ]);
    stage = "send";
    const info = await Promise.race([
      broken,
      new Promise<{ serverMessageId?: string }>((resolve, reject) =>
        connection.send({ from: envelope.from, to: [envelope.to], size: raw.length }, raw, (error, result) =>
          error ? reject(error) : resolve(result ?? {}),
        ),
      ),
    ]);
    // 受け付けられた。別れの挨拶の結果は待たない
    connection.quit();
    return { serverMessageId: info.serverMessageId ?? null };
  } catch (error) {
    connection.close();
    throw toMailSendError(error instanceof Error ? error : new Error(String(error)), stage);
  }
}

/** メールの口の実装 smtp を作る */
export function createSmtpAdapter(options: SmtpAdapterOptions): MailAdapter {
  return {
    isConfigured() {
      const read = readSettings(options.env());
      return "missing" in read ? { configured: false, missing: read.missing } : { configured: true };
    },
    // 冪等の鍵とタグは SMTP に無いので捨てる(二重の送信は、受付不明を送り直さない事で防ぐ)
    async send(params): Promise<SendMailResult> {
      const read = readSettings(options.env());
      if ("missing" in read) throw new MailNotConfiguredError("smtp", read.missing);
      for (const [label, address] of [["宛先", params.to], ["送信元", params.fromAddress]] as const) {
        if (!isSingleAddress(address)) {
          throw new MailSendError({
            message: `メール送信に失敗しました（SMTP）: ${label}のアドレスの形が正しくありません`,
            kind: "permanent",
            provider: "smtp",
            status: null,
          });
        }
      }
      const { raw, messageId } = await composeMessage(params);
      const { serverMessageId } = await sendOverConnection(read.settings, options, { from: params.fromAddress, to: params.to }, raw);
      return { provider: "smtp", providerMessageId: serverMessageId ?? messageId };
    },
  };
}
