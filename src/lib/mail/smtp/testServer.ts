// src/lib/mail/smtp/testServer.ts
//
// テストだけが読む手元の SMTP サーバー(587 の話し方: つないでから STARTTLS)。受けた命令とメールを残し、段ごとの応答・無応答・切断を台本で決める。
// 鍵と証明書は localhost 用の自己署名で、ここでしか使わない(どこにも信じられていない)

import net from "node:net";
import tls from "node:tls";

/** localhost 用の自己署名の証明書(アダプターには ca として渡す) */
export const TEST_CERT = `-----BEGIN CERTIFICATE-----
MIIBlTCCATugAwIBAgIUZXquwCDwi4v4UgpsayRuXTcKqZUwCgYIKoZIzj0EAwIw
FDESMBAGA1UEAwwJbG9jYWxob3N0MCAXDTI3MDEwMjA1NDIxMVoYDzIxMjYxMjA5
MDU0MjExWjAUMRIwEAYDVQQDDAlsb2NhbGhvc3QwWTATBgcqhkjOPQIBBggqhkjO
PQMBBwNCAATbo7BE56sgbe+fJfFEtGLrlK+1rOwqip6fM3nRy8YQkDTX6qPUDLXw
5D2fNx09pFPPDP4u9HTttQds4xYos+kHo2kwZzAdBgNVHQ4EFgQUajs3GATS/pNz
DISHAkJbiFTwHu0wHwYDVR0jBBgwFoAUajs3GATS/pNzDISHAkJbiFTwHu0wDwYD
VR0TAQH/BAUwAwEB/zAUBgNVHREEDTALgglsb2NhbGhvc3QwCgYIKoZIzj0EAwID
SAAwRQIgCiiL7FQ9IP9DRp2dYSueoKbUHxSZmbK7IytBcAFyP9gCIQDZ+WldPelG
+31Ya0vruo9uKiWvRvP/FyPTjO1MBjZ+fg==
-----END CERTIFICATE-----`;
const TEST_KEY = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgk1+pEFKJFfPzTDCH
1jyL+gYVk5DTJzspCzzXtjYnno+hRANCAATbo7BE56sgbe+fJfFEtGLrlK+1rOwq
ip6fM3nRy8YQkDTX6qPUDLXw5D2fNx09pFPPDP4u9HTttQds4xYos+kH
-----END PRIVATE KEY-----`;

/** 段の応答: 文字 = その行を返す / hang = 何も返さない / close = 何も返さずに切る */
export type Reply = string | "hang" | "close";

export type SmtpScript = {
  greeting?: Reply;
  /** STARTTLS への応答(220 で始まれば TLS へ上げる) */
  starttls?: Reply;
  auth?: Reply;
  mailFrom?: Reply;
  rcptTo?: Reply;
  /** 本文を受け終えた後の応答 */
  dataEnd?: Reply;
};

export type ReceivedMail = { from: string; to: string[]; data: string };

export type TestSmtpServer = {
  port: number;
  /** 受けた命令。secure = TLS の上で受けた */
  commands: { line: string; secure: boolean }[];
  mails: ReceivedMail[];
  /** 受けた接続の数 */
  connections: () => number;
  close: () => Promise<void>;
};

const SECURE = { key: TEST_KEY, cert: TEST_CERT };

export async function startTestSmtpServer(script: SmtpScript = {}): Promise<TestSmtpServer> {
  const commands: TestSmtpServer["commands"] = [];
  const mails: ReceivedMail[] = [];
  const sockets = new Set<net.Socket>();
  let connections = 0;

  /** 応答を返す。続けてよければ true */
  function reply(socket: net.Socket, text: Reply): boolean {
    if (text === "hang") return false;
    if (text === "close") {
      socket.destroy();
      return false;
    }
    socket.write(`${text}\r\n`);
    return true;
  }

  function serve(socket: net.Socket, secure: boolean, greet: boolean) {
    let buffer = "";
    let mail: ReceivedMail = { from: "", to: [], data: "" };
    let inData = false;
    socket.on("error", () => {});

    const onLine = (line: string) => {
      commands.push({ line, secure });
      const verb = line.split(" ")[0].toUpperCase();
      if (verb === "EHLO") {
        socket.write(secure ? "250-localhost\r\n250 AUTH PLAIN LOGIN\r\n" : "250-localhost\r\n250 STARTTLS\r\n");
      } else if (verb === "STARTTLS") {
        const text = script.starttls ?? "220 go ahead";
        if (!reply(socket, text) || !text.startsWith("220")) return;
        socket.removeListener("data", onData);
        const upgraded = new tls.TLSSocket(socket, { isServer: true, ...SECURE });
        sockets.add(upgraded);
        serve(upgraded, true, false);
      } else if (verb === "AUTH") {
        reply(socket, script.auth ?? "235 ok");
      } else if (verb === "MAIL") {
        mail = { from: line, to: [], data: "" };
        reply(socket, script.mailFrom ?? "250 ok");
      } else if (verb === "RCPT") {
        mail.to.push(line);
        reply(socket, script.rcptTo ?? "250 ok");
      } else if (verb === "DATA") {
        inData = true;
        socket.write("354 go\r\n");
      } else if (verb === "QUIT") {
        socket.end("221 bye\r\n");
      } else {
        socket.write("502 unknown\r\n");
      }
    };

    const onData = (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      for (;;) {
        if (inData) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end < 0) return;
          mail.data = buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          inData = false;
          mails.push(mail);
          reply(socket, script.dataEnd ?? "250 queued");
          continue;
        }
        const end = buffer.indexOf("\r\n");
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        onLine(line);
      }
    };
    socket.on("data", onData);
    if (greet) reply(socket, script.greeting ?? "220 localhost ESMTP");
  }

  const onConnection = (socket: net.Socket) => {
    connections += 1;
    sockets.add(socket);
    serve(socket, false, true);
  };
  const server = net.createServer(onConnection);
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));

  return {
    port: (server.address() as net.AddressInfo).port,
    commands,
    mails,
    connections: () => connections,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
