// scripts/operations/setup/lib.localUrl.mjs — 値が手元の URL(localhost など)を指すかの見分け(ここ 1 か所)
//
// 使う所: pnpm ops setup status(本番に手元の URL が入っていれば未設定)・pnpm ops setup env(本番のファイルに写さない)・
//   pnpm live(Vercel に送らない・公開 URL が決まっているかの判定)。値は出さない

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);

/** 手元の URL か(URL の形でなければ false) @param {string} value @returns {boolean} */
export const isLocalUrlValue = (value) => {
  try {
    const host = new URL(value.trim()).hostname;
    return LOCAL_HOSTS.has(host) || host.endsWith(".localhost");
  } catch {
    return false;
  }
};
