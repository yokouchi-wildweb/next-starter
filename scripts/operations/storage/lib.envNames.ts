// scripts/operations/storage/lib.envNames.ts
//
// pnpm ops storage setup が用意した保存先を env の名前 3 つへ届ける部品(純関数)。書くのは setup.ts(向き先のファイルの空の行だけ)、
// 本番のファイルには書かず、今ある本番の入口(pnpm ops vercel env-add / pnpm ops setup env-production)へ渡す形の行を作る。
// 説明: scripts/operations/storage/README.md「env の名前」

export const PUBLIC_BUCKET = "STORAGE_PUBLIC_BUCKET";
export const PRIVATE_BUCKET = "STORAGE_PRIVATE_BUCKET";
export const PUBLIC_PREFIX = "STORAGE_PUBLIC_PREFIX";
export const PUBLIC_BASE_URL = "NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL";

export type Buckets = { pub: string; priv: string };
export type EnvValues = Readonly<Record<string, string | undefined>>;

const valueOf = (values: EnvValues, name: string): string => (values[name] ?? "").trim();

/** 公開ファイルの配信元(オブジェクトキーの直前まで、末尾の / なし)。接頭辞の前後の / は落とす(lib storage の読み方と同じ場所を指す) */
export function publicBaseUrlOf(bucket: string, prefix = ""): string {
  const inner = prefix.trim().replace(/^\/+|\/+$/g, "");
  return `https://storage.googleapis.com/${bucket}${inner ? `/${inner}` : ""}`;
}

/** write = 空なので書く名前と値、notes = 書かない理由の行(食い違い) */
export type EnvPlan = { write: [name: string, value: string][]; notes: string[] };

/** 今の値と用意した保存先 → 書く物。値の入った名前は書かない。公開バケットが食い違う時は公開 URL も書かない(別のバケットを指してしまう) */
export function planStorageEnv(values: EnvValues, buckets: Buckets): EnvPlan {
  const write: [string, string][] = [];
  const notes: string[] = [];
  for (const [name, bucket] of [[PUBLIC_BUCKET, buckets.pub], [PRIVATE_BUCKET, buckets.priv]] as const) {
    const now = valueOf(values, name);
    if (now === "") write.push([name, bucket]);
    else if (now !== bucket) notes.push(`${name} は別のバケット（${now}）なので変えない`);
  }
  if (valueOf(values, PUBLIC_BASE_URL) !== "") return { write, notes };
  const current = valueOf(values, PUBLIC_BUCKET);
  if (current !== "" && current !== buckets.pub) notes.push(`${PUBLIC_BASE_URL} は書かない（公開バケットが食い違う）`);
  else write.push([PUBLIC_BASE_URL, publicBaseUrlOf(buckets.pub, valueOf(values, PUBLIC_PREFIX))]);
  return { write, notes };
}

/**
 * 本番の env に足りない名前を、今ある本番の入口へ 1 回で渡す形の行(足りない物が無ければ空)。書かない。
 * vercel = null(つないでいない)| 本番の名前 | 読めない理由。Vercel にある名前は出さず、値を読めないので、公開バケットか接頭辞が Vercel にだけある時は公開 URL も出さない
 */
export function productionLines(input: { values: EnvValues; buckets: Buckets; vercel: null | { names: ReadonlySet<string> } | { unread: string } }): string[] {
  const { values, buckets, vercel } = input;
  const plan = planStorageEnv(values, buckets);
  if (vercel && "unread" in vercel) {
    return plan.write.length > 0 ? [`本番: 足りない名前を決められない（Vercel の本番の名前を読めない: ${vercel.unread}）。読めるようにしてからもう一度実行する`] : [];
  }
  const names = vercel ? vercel.names : new Set<string>();
  const hidden = [PUBLIC_BUCKET, PUBLIC_PREFIX].filter((name) => names.has(name) && valueOf(values, name) === "");
  const notes = plan.notes.map((note) => `本番: ${note}`);
  const write = plan.write.filter(([name]) => {
    if (names.has(name)) return false;
    if (name !== PUBLIC_BASE_URL || hidden.length === 0) return true;
    notes.push(`本番: ${PUBLIC_BASE_URL} が無い。${hidden.join("・")} は Vercel にだけあり値を読めないので、そのバケットに合わせて人が決める`);
    return false;
  });
  if (write.length === 0) return notes;
  const list = write.map(([name]) => name).join(" ");
  const command = vercel ? `pnpm ops vercel env-add ${list} production` : `pnpm ops setup env-production ${list}`;
  return [
    ...notes,
    "本番の env に足りない名前（この命令は書かない。同じ保存先を本番でも使う時）:",
    ...write.map(([name, value]) => `  ${name}=${value}`),
    `  → ${write.length === 1 ? "値（= の後）だけ" : "上の行"}をファイルに置いて ${command} --value-file=<その道>（本番の許可 1 回）`,
  ];
}
