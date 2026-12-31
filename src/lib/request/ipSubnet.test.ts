// subnetOf の検査: IPv4 /24、IPv6 /64(省略の有る無し・大文字・ゾーン)、IPv4 を写した IPv6、IP でない値
// 実行: pnpm test src/lib/request/ipSubnet.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

import { subnetOf } from "./ipSubnet";

const cases: Array<[name: string, ip: string, subnet: string]> = [
  ["IPv4", "203.0.113.45", "203.0.113.0/24"],
  ["IPv6 の全部の組", "2001:0db8:0001:0002:0003:0004:0005:0006", "2001:db8:1:2::/64"],
  ["IPv6 の大文字", "2001:DB8:1:2:FFFF::9", "2001:db8:1:2::/64"],
  ["IPv6 の省略(前の 4 組の中)", "2001:db8::1", "2001:db8:0:0::/64"],
  ["IPv6 の省略(先頭)", "::1", "0:0:0:0::/64"],
  ["IPv6 のゾーン", "fe80::1%eth0", "fe80:0:0:0::/64"],
  ["IPv4 を写した IPv6(点)", "::ffff:203.0.113.45", "203.0.113.0/24"],
  ["IPv4 を写した IPv6(16 進)", "::FFFF:cb00:712d", "203.0.113.0/24"],
  ["IP でない語", "unknown", "unknown"],
  ["範囲の外の IPv4", "203.0.113.256", "203.0.113.256"],
  ["組の足りない IPv4", "203.0.113", "203.0.113"],
  ["末尾の点", "203.0.113.4.", "203.0.113.4."],
  ["壊れた IPv6", "2001:db8:::1", "2001:db8:::1"],
];

for (const [name, ip, subnet] of cases) {
  test(`${name}: ${ip} → ${subnet}`, () => assert.equal(subnetOf(ip), subnet));
}
