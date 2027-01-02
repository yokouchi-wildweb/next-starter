// src/domains/core/messaging/services/server/preferences/preferenceService.ts
//
// 利用者の好み(配信停止、D35・D45・D71)の読み書き。/api/me/messaging/preferences と、サーバーの呼び手(会員登録など)が呼ぶ。
// - 止め方は 6 つ: 1 マス(カテゴリー × 送信チャンネル)・カテゴリーまるごと(送信チャンネル '*')・グループまるごと(category 'group:<鍵>' × 送信チャンネルか '*'、D123)・
//   種別まるごと(kind X、'*' '*')・送信チャンネルまるごと(カテゴリー '*')・全部('*' '*')。グループの行は読む時のカテゴリーの group で当たる(後から入ったカテゴリーも止まる、groupRows.ts)
// - 表に出すカテゴリー = 利用者が止められる種別(性質 userStoppable)のカテゴリーだけ。形は送信チャンネル > 種別の枠 > グループ > カテゴリー(dto.ts)
// - マスの止まり方は送る側(stops.ts checkStops = store.findOptOuts)と同じ: 当たる行が 1 つでもあれば止まる(和、許可の行は無い)。
//   kind null の行(表の '*'。store が読み替える、'*' のままでも同じに読む)は今までどおり、kind のある行はカテゴリーの種別が同じ時だけ当たる。via はどの行で止まっているか。
//   本人の状態(ownOptedOut = マスの行)と効いている広い停止(lockedBy = マスの行を除く via)も返す(D254: 画面は本人の状態のまま押せなくする)
// - 宛先の状態(address): ready = 届く宛先がある(送信チャンネルの自前の引き方 resolveAddresses か、無ければ端末の帳簿の有効な行。送る側の展開と同じ)/
//   unreachable = 届く宛先は無いが送信チャンネルの unreachable が本人を挙げる(例 LINE の友だちでない・ブロック、案内先 reachHref)/ missing = どちらでもない(案内先 connectHref)
// - 変える: 行を足す(source = 呼び手の値、既定 "user")/ 消す(その行だけ)。知らないカテゴリー・有効でない送信チャンネル・止められない種別は 400
// - 広い行の下のマスの再開もそのマスの行を消すだけ(広い行は残り、マスは止まったまま。広い行を外すと本人のマスの状態がそのまま生きる、D254)
// - カテゴリーとグループの受け口は初めて使う時に validateMessageCategories で確かめる(誤りは投げる = 生成と同じ検査を実行時にも)

import {
  kindTraits,
  MESSAGE_KINDS,
  validateMessageCategories,
  type ChannelAddress,
  type MessageCategory,
  type MessageCategoryGroup,
  type MessageChannel,
  type MessageKind,
} from "@/lib/messaging";
import { DomainError } from "@/lib/errors";

import { MESSAGE_ALL } from "../../../constants/domain";
import { activeChannel } from "../sendMessage/expand";
import { groupRowCategory } from "./groupRows";
import type {
  MessagePreferenceAddress,
  MessagePreferenceChannelDto,
  MessagePreferenceGroupDto,
  MessagePreferenceGroupStopDto,
  MessagePreferencesDto,
  MessagePreferenceVia,
  MessagePreferenceWideVia,
  SetMessagePreferenceOptions,
} from "./dto";
import { MessagePreferenceSourceSchema, SetMessagePreferenceInputSchema } from "./schema";
import type { MessagePreferenceRow, MessagePreferenceStore } from "./types";

/** 好みの画面で止めた行の source(setPreference の既定) */
export const PREFERENCE_USER_SOURCE = "user";

export type PreferenceServiceDeps = {
  store: MessagePreferenceStore;
  categories: Readonly<Record<string, MessageCategory>>;
  /** 見出しのグループの受け口(categoryGroups。省略 = 無し) */
  groups?: Readonly<Record<string, MessageCategoryGroup>>;
  channels: Readonly<Record<string, MessageChannel>>;
  /** 端末の帳簿の有効な宛先(resolveAddresses を持たない送信チャンネル) */
  findLedgerEndpoints: (channel: string, userIds: readonly string[]) => Promise<ChannelAddress[]>;
  /** 案内先が開いているか(門で閉じた住所の connectHref は出さない) */
  isHrefOpen: (href: string) => boolean;
};

/**
 * 行の集まりからマスの止まり方を決める(送る側の findOptOuts + checkStops と同じ判定)。
 * kind = カテゴリーの種別(kind のある行はこれと同じ時だけ当たる)。group = カテゴリーが入っている見出しのグループの鍵(無ければ null)。
 * 順は cell > category > group > kind > channel > all
 */
export function preferenceVia(
  rows: readonly MessagePreferenceRow[],
  category: string,
  channel: string,
  kind: string | null = null,
  group: string | null = null,
): MessagePreferenceVia | null {
  const plain = (c: string, ch: string) => rows.some((row) => noKind(row) && row.category === c && row.channel === ch);
  if (plain(category, channel)) return "cell";
  if (plain(category, MESSAGE_ALL)) return "category";
  if (group !== null && (plain(groupRowCategory(group), channel) || plain(groupRowCategory(group), MESSAGE_ALL))) return "group";
  if (
    kind !== null &&
    rows.some(
      (row) =>
        row.kind === kind &&
        (row.category === category || row.category === MESSAGE_ALL) &&
        (row.channel === channel || row.channel === MESSAGE_ALL),
    )
  ) {
    return "kind";
  }
  if (plain(MESSAGE_ALL, channel)) return "channel";
  if (plain(MESSAGE_ALL, MESSAGE_ALL)) return "all";
  return null;
}

/** 効いている広い停止(preferenceVia からマスの行を除いた物。順は同じ)。null = 広い停止は無い */
export function preferenceLockedBy(
  rows: readonly MessagePreferenceRow[],
  category: string,
  channel: string,
  kind: string | null = null,
  group: string | null = null,
): MessagePreferenceWideVia | null {
  const wide = rows.filter((row) => !(noKind(row) && row.category === category && row.channel === channel));
  return preferenceVia(wide, category, channel, kind, group) as MessagePreferenceWideVia | null;
}

/** 種別まるごとではない行(null か表の '*') */
const noKind = (row: MessagePreferenceRow) => row.kind === null || row.kind === undefined || row.kind === MESSAGE_ALL;

const isKindRow = (row: MessagePreferenceRow, kind: string) =>
  row.kind === kind && row.category === MESSAGE_ALL && row.channel === MESSAGE_ALL;

export function createPreferenceService(deps: PreferenceServiceDeps) {
  const groups = deps.groups ?? {};
  let checked = false;
  /** カテゴリーとグループの受け口の検査(初めの 1 回) */
  function assertCategories(): void {
    if (checked) return;
    const problems = validateMessageCategories(deps.categories, groups);
    if (problems.length > 0) {
      throw new Error(`連絡のカテゴリーの受け口に誤りがあります: ${problems.map((problem) => problem.message).join(" / ")}`);
    }
    checked = true;
  }

  const enabledChannels = () =>
    Object.keys(deps.channels).flatMap((key) => {
      const channel = activeChannel(deps.channels, key);
      return channel ? [channel] : [];
    });
  // 表に出すカテゴリー = 利用者が止められる種別(性質 userStoppable: activity・promotion)のカテゴリーだけ
  const listedCategories = () => Object.values(deps.categories).filter((category) => kindTraits(category.kind)?.userStoppable);
  /** カテゴリーのある利用者が止められる種別(MESSAGE_KINDS の順) */
  const listedKinds = (): MessageKind[] => {
    const present = new Set(listedCategories().map((category) => category.kind));
    return MESSAGE_KINDS.filter((kind) => present.has(kind));
  };

  /** カテゴリーが入っている見出しのグループの鍵(受け口に無いグループは null) */
  const groupOf = (category: MessageCategory): string | null =>
    category.group !== undefined && groups[category.group] ? category.group : null;
  /** 利用者が止められるカテゴリーを持つ見出しのグループ(order・鍵の順)と、そのカテゴリーの種別(D82: グループは同じ種別のカテゴリーだけ) */
  const listedGroups = (): { key: string; group: MessageCategoryGroup; kind: MessageKind }[] => {
    const kindOf = new Map<string, MessageKind>();
    for (const category of listedCategories()) {
      const key = groupOf(category);
      if (key !== null && !kindOf.has(key)) kindOf.set(key, category.kind);
    }
    return [...kindOf.keys()]
      .sort((a, b) => groups[a].order - groups[b].order || a.localeCompare(b))
      .map((key) => ({ key, group: groups[key], kind: kindOf.get(key)! }));
  };

  async function addressOf(channel: MessageChannel, userId: string): Promise<MessagePreferenceAddress> {
    const found = channel.resolveAddresses
      ? await channel.resolveAddresses([userId])
      : await deps.findLedgerEndpoints(channel.key, [userId]);
    if (found.some((entry) => entry.userId === userId && Boolean(entry.address))) return "ready";
    if (channel.unreachable && (await channel.unreachable.findUserIds([userId])).includes(userId)) return "unreachable";
    return "missing";
  }

  /** 案内先(サイト内の住所は門で閉じていれば null) */
  const openHref = (href: string | undefined): string | null => (href && deps.isHrefOpen(href) ? href : null);

  /** 種別の枠の中のグループ(グループの無いカテゴリーが先、見出しのグループは order・鍵の順) */
  function groupsOf(categories: readonly MessageCategory[], rows: readonly MessagePreferenceRow[], channel: string): MessagePreferenceGroupDto[] {
    const buckets = new Map<string | null, MessageCategory[]>();
    for (const category of categories) {
      const key = groupOf(category);
      buckets.set(key, [...(buckets.get(key) ?? []), category]);
    }
    const keys = [...buckets.keys()].sort((a, b) => {
      if (a === null) return -1;
      if (b === null) return 1;
      return groups[a].order - groups[b].order || a.localeCompare(b);
    });
    return keys.map((key) => ({
      key,
      label: key === null ? null : groups[key].label,
      optedOut: key !== null && rows.some((row) => noKind(row) && row.category === groupRowCategory(key) && row.channel === channel),
      categories: (buckets.get(key) ?? []).map((category) => {
        const group = groupOf(category);
        const via = preferenceVia(rows, category.key, channel, category.kind, group);
        return {
          key: category.key,
          label: category.label,
          description: category.description ?? null,
          optedOut: via !== null,
          via,
          ownOptedOut: via === "cell",
          lockedBy: preferenceLockedBy(rows, category.key, channel, category.kind, group),
        };
      }),
    }));
  }

  async function getPreferences(userId: string): Promise<MessagePreferencesDto> {
    assertCategories();
    const channels = enabledChannels();
    const rows = await deps.store.listOwn(userId);
    const kinds = listedKinds();
    const categories = listedCategories();
    const channelDtos: MessagePreferenceChannelDto[] = [];
    for (const channel of channels) {
      // 列は開いている送信チャンネル ∩ カテゴリーの送信チャンネル(D86 の D59 の直し)
      const onChannel = categories.filter((category) => category.channels.includes(channel.key));
      channelDtos.push({
        key: channel.key,
        label: channel.label,
        address: await addressOf(channel, userId),
        connectHref: openHref(channel.connectHref),
        ...(channel.connectTexts ? { connectTexts: channel.connectTexts } : {}),
        reachHref: openHref(channel.unreachable?.href),
        optedOut: rows.some((row) => noKind(row) && row.category === MESSAGE_ALL && row.channel === channel.key),
        kinds: kinds.flatMap((kind) => {
          const ofKind = onChannel.filter((category) => category.kind === kind);
          return ofKind.length > 0 ? [{ kind, groups: groupsOf(ofKind, rows, channel.key) }] : [];
        }),
      });
    }
    return {
      allOptedOut: rows.some((row) => noKind(row) && row.category === MESSAGE_ALL && row.channel === MESSAGE_ALL),
      // カテゴリーまるごと(カテゴリー, '*')の状態はカテゴリーごとに 1 つ(送信チャンネルごとに繰り返さない)
      categories: categories.map((category) => ({
        key: category.key,
        optedOut: rows.some((row) => noKind(row) && row.category === category.key && row.channel === MESSAGE_ALL),
      })),
      kinds: kinds.map((kind) => ({ kind, optedOut: rows.some((row) => isKindRow(row, kind)) })),
      // グループまるごと(グループ, '*')の状態はグループごとに 1 つ(送信チャンネルごとの状態は channels[].kinds[].groups[].optedOut)
      groups: listedGroups().map(
        ({ key, group, kind }): MessagePreferenceGroupStopDto => ({
          key,
          label: group.label,
          kind,
          optedOut: rows.some((row) => noKind(row) && row.category === groupRowCategory(key) && row.channel === MESSAGE_ALL),
        }),
      ),
      channels: channelDtos,
    };
  }

  /**
   * 1 マス・カテゴリーまるごと(channel '*')・送信チャンネルまるごと(category '*')・全体・種別まるごと・グループまるごとを止める / 再開する。変えた後の表を返す。
   * 再開はどれもその行だけを消す(広い行の下のマスの再開も書き分けない、D254)
   * options.source = 書いた入口(既定 user。HTTP の本文からは受けない)
   * @throws DomainError(400) 入力の誤り・知らないカテゴリー・知らないグループ・有効でない送信チャンネル・利用者が止められない種別
   */
  async function setPreference(
    userId: string,
    input: unknown,
    options: SetMessagePreferenceOptions = {},
  ): Promise<MessagePreferencesDto> {
    assertCategories();
    const parsed = SetMessagePreferenceInputSchema.safeParse(input);
    const sourceParsed = MessagePreferenceSourceSchema.safeParse(options.source ?? PREFERENCE_USER_SOURCE);
    if (!parsed.success || !sourceParsed.success) {
      throw new DomainError("通知設定の入力が正しくありません", { status: 400 });
    }
    const source = sourceParsed.data;
    const value = parsed.data;

    if ("kind" in value) {
      if (!kindTraits(value.kind)?.userStoppable) {
        throw new DomainError("この種別の通知は受け取りを止められません", { status: 400 });
      }
      const row = { category: MESSAGE_ALL, channel: MESSAGE_ALL, kind: value.kind };
      await deps.store.write(userId, value.optedOut ? { add: [{ ...row, source }] } : { remove: [row] });
      return getPreferences(userId);
    }

    if ("group" in value) {
      // 利用者が止められるカテゴリーを持つ見出しのグループだけ(止められない種別のカテゴリーだけのグループは表に出ない)
      if (!listedGroups().some((item) => item.key === value.group)) {
        throw new DomainError("選んだ通知のグループが見つかりません", { status: 400 });
      }
      const channel = value.channel ?? MESSAGE_ALL;
      if (channel !== MESSAGE_ALL && !activeChannel(deps.channels, channel)) {
        throw new DomainError("選んだ通知方法が見つかりません", { status: 400 });
      }
      // 再開はその行だけを消す(広い行の再開と同じ。グループの中のカテゴリーの行は残る)
      const row = { category: groupRowCategory(value.group), channel };
      await deps.store.write(userId, value.optedOut ? { add: [{ ...row, source }] } : { remove: [row] });
      return getPreferences(userId);
    }

    const { category, channel, optedOut } = value;
    if (category !== MESSAGE_ALL && !listedCategories().some((item) => item.key === category)) {
      throw new DomainError("選んだ通知のカテゴリーが見つかりません", { status: 400 });
    }
    if (channel !== MESSAGE_ALL && !activeChannel(deps.channels, channel)) {
      throw new DomainError("選んだ通知方法が見つかりません", { status: 400 });
    }
    // 止める = 行を足す / 再開する = その行だけを消す(1 マスも広い行も同じ。広い行の下のマスは止まったまま)
    await deps.store.write(userId, optedOut ? { add: [{ category, channel, source }] } : { remove: [{ category, channel }] });
    return getPreferences(userId);
  }

  return { getPreferences, setPreference };
}

export type PreferenceService = ReturnType<typeof createPreferenceService>;
