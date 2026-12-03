// scripts/operations/db/lib.hints.ts
//
// pnpm db:push の --hints / --hints-file: drizzle-kit の「作成か改名か」の問いに前もって渡す答え(D504)。
// 形は drizzle-kit 1.0 の hints と同じ: { type: "rename", kind, from, to } / { type: "create", kind, entity }。
// entity の組も 1.0 と同じ(schema・role = [name]、table・view・enum・sequence = [schema, name]、column・policy = [schema, table, name])。
// データ消失の確認(confirm_data_loss)は受けない: 今どおり --force(lib.push.ts)。
// drizzle-kit 0.31.8 の patch(patches/drizzle-kit@0.31.8.patch)は pushSchema の 6 つ目の引数 wrapResolver(kind, resolver) を
// 各 resolver に掛けるだけで、答えの突き合わせはここにだけある。答えの無い問いは元の resolver(端末の問い)のまま =
// TTY の無い実行では今どおり lib.promptStop.ts が止める。

export type HintKind = "schema" | "role" | "table" | "view" | "enum" | "sequence" | "column" | "policy";
export type Hint =
  | { type: "rename"; kind: HintKind; from: string[]; to: string[] }
  | { type: "create"; kind: HintKind; entity: string[] };

/** kind ごとの entity の組の長さ(1.0 と同じ) */
const ARITY: Record<HintKind, number> = { schema: 1, role: 1, table: 2, view: 2, enum: 2, sequence: 2, column: 3, policy: 3 };

const isTuple = (v: unknown, n: number): v is string[] =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === "string" && x.length > 0);

/**
 * --hints の JSON(文字列)を読む。崩れは理由の 1 行で throw(DB に触る前)
 * @param source 何から読んだか(エラーの文に出す: inline / ファイルの path)
 */
export function parseHints(text: string, source: string): Hint[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`--hints(${source}): JSON として読めません`);
  }
  if (!Array.isArray(data)) throw new Error(`--hints(${source}): 答えの配列で書く([{ "type": "create", ... }])`);
  return data.map((item, i) => {
    const at = `--hints(${source})の ${i + 1} 番目`;
    if (!item || typeof item !== "object") throw new Error(`${at}: object で書く`);
    const { type, kind } = item as Record<string, unknown>;
    if (type === "confirm_data_loss") throw new Error(`${at}: confirm_data_loss は受けません。データ消失を伴う文は --force で打ち直す`);
    if (typeof kind !== "string" || !(kind in ARITY)) {
      throw new Error(`${at}: kind は ${Object.keys(ARITY).join(" / ")} のどれか(今は ${JSON.stringify(kind)})`);
    }
    const n = ARITY[kind as HintKind];
    if (type === "create") {
      const { entity } = item as Record<string, unknown>;
      if (!isTuple(entity, n)) throw new Error(`${at}: create の entity は長さ ${n} の名前の配列`);
      return { type, kind: kind as HintKind, entity };
    }
    if (type === "rename") {
      const { from, to } = item as Record<string, unknown>;
      if (!isTuple(from, n) || !isTuple(to, n)) throw new Error(`${at}: rename の from と to は長さ ${n} の名前の配列`);
      return { type, kind: kind as HintKind, from, to };
    }
    throw new Error(`${at}: type は create か rename(今は ${JSON.stringify(type)})`);
  });
}

type Named = { name: string; schema?: string; [k: string]: unknown };
type ResolverInput = { created: Named[]; deleted: Named[]; tableName?: string; schema?: string };
type ResolverOutput = {
  created: Named[];
  deleted: Named[];
  renamed: { from: Named; to: Named }[];
  moved?: { name: string; schemaFrom: string; schemaTo: string }[];
  [k: string]: unknown;
};
export type Resolver = (input: ResolverInput) => Promise<ResolverOutput>;

/** resolver が渡す 1 つの物の entity の組(1.0 と同じ並び) */
function entityOf(kind: HintKind, item: Named, input: ResolverInput): string[] {
  switch (kind) {
    case "schema":
    case "role":
      return [item.name];
    case "column":
    case "policy":
      return [input.schema || "public", input.tableName ?? "", item.name];
    default:
      return [item.schema || "public", item.name];
  }
}

const keyOf = (kind: string, entity: string[]) => `${kind}\u0000${entity.join("\u0000")}`;

/** 名前空間を持つ物(table・view・enum・sequence)は改名と移動を drizzle-kit と同じに分ける */
const MOVES: ReadonlySet<HintKind> = new Set(["table", "view", "enum", "sequence"]);

/**
 * 答えの表から pushSchema に渡す wrapResolver を作る。答えのある物はここで決め、残りだけ元の resolver(問い)へ渡す
 * @returns wrap = pushSchema の 6 つ目の引数 / unused = どの問いにも当たらなかった答え(終わった後に知らせる)
 */
export function hintResolvers(hints: Hint[], log: (line: string) => void = console.log) {
  const creates = new Map<string, Hint>();
  const renames = new Map<string, Extract<Hint, { type: "rename" }>>();
  for (const h of hints) {
    if (h.type === "create") creates.set(keyOf(h.kind, h.entity), h);
    else renames.set(keyOf(h.kind, h.to), h);
  }
  const used = new Set<Hint>();

  const wrap = (kind: string, resolver: Resolver): Resolver => {
    if (!(kind in ARITY)) return resolver;
    const k = kind as HintKind;
    return async (input) => {
      const created: Named[] = [];
      const renamed: { from: Named; to: Named }[] = [];
      const moved: { name: string; schemaFrom: string; schemaTo: string }[] = [];
      let deleted = [...input.deleted];
      const rest: Named[] = [];
      for (const item of input.created) {
        const entity = entityOf(k, item, input);
        const key = keyOf(k, entity);
        const c = creates.get(key);
        if (c) {
          used.add(c);
          created.push(item);
          log(`+ ${entity.join(".")} ${k} will be created (--hints)`);
          continue;
        }
        const r = renames.get(key);
        if (r) {
          const from = deleted.find((d) => keyOf(k, entityOf(k, d, input)) === keyOf(k, r.from));
          if (!from) {
            throw new Error(`--hints: ${k} ${entity.join(".")} の改名元 ${r.from.join(".")} は DB から消える側にありません(名前を確かめる)`);
          }
          used.add(r);
          deleted = deleted.filter((d) => d !== from);
          if (from.name !== item.name) renamed.push({ from, to: item });
          if (MOVES.has(k) && (from.schema || "public") !== (item.schema || "public")) {
            moved.push({ name: from.name, schemaFrom: from.schema || "public", schemaTo: item.schema || "public" });
          }
          log(`~ ${r.from.join(".")} › ${entity.join(".")} ${k} will be renamed (--hints)`);
          continue;
        }
        rest.push(item);
      }
      const out = await resolver({ ...input, created: rest, deleted });
      return {
        ...out,
        created: [...created, ...out.created],
        renamed: [...renamed, ...out.renamed],
        ...(MOVES.has(k) ? { moved: [...moved, ...(out.moved ?? [])] } : {}),
      };
    };
  };

  return { wrap, unused: () => hints.filter((h) => !used.has(h)) };
}

/** 止まった時の案内の 1 行: その問いの対象で作った create と rename の答えの例 */
export function hintExample(kind: HintKind, entity: string[], renameFrom?: string[]): string {
  const create = JSON.stringify({ type: "create", kind, entity });
  const rename = renameFrom ? JSON.stringify({ type: "rename", kind, from: renameFrom, to: entity }) : undefined;
  return `答えを前もって渡す: pnpm db:push -- --hints '[${create}]'${rename ? `(改名なら '[${rename}]')` : ""}(多ければ --hints-file <file>)`;
}
