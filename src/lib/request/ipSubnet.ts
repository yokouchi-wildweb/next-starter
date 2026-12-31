// src/lib/request/ipSubnet.ts
// IP アドレス → サブネット(回数の制限などで、近い IP をまとめて数える鍵)。IPv4 は /24、IPv6 は /64(1 つの契約に配られる単位)

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/;

const subnetOfV4 = (ip: string) => `${ip.split(".").slice(0, 3).join(".")}.0/24`;

/** IPv6 の 8 つの組(16 進、先頭の 0 なし)。IPv6 でなければ null */
function groupsOfV6(ip: string): string[] | null {
  if (!ip.includes(":")) return null;
  let host: string;
  try {
    // URL の読み手が省略・大文字・末尾の IPv4 の書き方を 1 つの形に揃える
    host = new URL(`http://[${ip.replace(/%.*$/, "")}]`).hostname.slice(1, -1);
  } catch {
    return null;
  }
  const [head, tail] = host.split("::").map((part) => (part ? part.split(":") : []));
  return tail ? [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail] : head;
}

/**
 * IP のサブネット。IPv4 = "a.b.c.0/24"、IPv6 = "a:b:c:d::/64"、IPv4 を写した IPv6(::ffff:a.b.c.d)= その IPv4 の物。
 * IP でない値("unknown" など)はそのまま返す
 */
export function subnetOf(ip: string): string {
  if (IPV4.test(ip)) return subnetOfV4(ip);
  const groups = groupsOfV6(ip);
  if (!groups) return ip;
  if (groups.slice(0, 5).every((group) => group === "0") && groups[5] === "ffff") {
    const bytes = groups.slice(6).flatMap((group) => [parseInt(group, 16) >> 8, parseInt(group, 16) & 255]);
    return subnetOfV4(bytes.join("."));
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}
