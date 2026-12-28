// src/featureGate/rules/demoDeviceFingerprint.ts
// デモ × 端末の指紋: 指紋のデモ画面(親 demoPages × 子 deviceFingerprintPageIngest の小さな機能、D34 K3。画面が収集の口へ送るので口の機能に依る)。
// 住所は親の住所の下にあるが、子の機能は親に依存しないので、両方に依存するこの機能が住所を持つ。
// enabled は書かない(入切の既定は開、両方が開のとき開)

import type { FeatureGateRule } from "@/featureGate";

export const rule: FeatureGateRule = {
  label: "デモ: 端末識別",
  dependsOn: ["demoPages", "deviceFingerprintPageIngest"],
  pathPatterns: [
    "/demo/fingerprint",
  ],
  defaultEnabled: true,
};
