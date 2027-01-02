// src/domains/core/messaging/services/server/endpoints/endpointService.ts
//
// 端末の帳簿(message_endpoints: 利用者 × 送信チャンネル × 宛先)の本人の登録・削除・一覧と、退会の後片付け(D43・D45)。
// - 受け付ける送信チャンネル: 送信チャンネルの受け口に項目があり、enabled で、自前の宛先の引き方(resolveAddresses)を持たない送信チャンネル
//   (= 帳簿を読む送信チャンネル。上流の email・inApp・line・sms は自前の引き方なので受け付けない。push などは fork が足す)
// - 宛先の形: 送信チャンネルの項目の宣言(MessageChannel.endpoint)があればその address で検査し、無ければ汎用の形だけ。
//   種類ごとの宣言(endpoint.kinds)なら、届いた kind の形を使う(宣言に無い kind・kind なしは 400)
// - 購読の鍵: 宛先の形が keys を宣言した時だけ受け、その時は必須。値は誤りの文にも出さない
// - 登録: 本人の (channel, address) があれば更新する(入切は変えない = 本人が切にした端末は登録し直しても切のまま)。
//   他人の (channel, address) は、宛先の形が transfer を宣言し、行と届いた登録の kind と鍵が一致した時だけ付け替える。ほかは 409
// - 登録・登録し直し・付け替えのたびに registered_at が今になる
// - 返すのは安全な DTO(宛先は末尾 6 文字、metadata と購読の鍵は返さない)

import type { ChannelEndpointShape, MessageChannel } from "@/lib/messaging";
import { DomainError } from "@/lib/errors";

import type { MessageEndpoint } from "../../../entities/model";
import {
  RegisterMessageEndpointInputSchema,
  type MessageEndpointDto,
} from "./schema";
import type { MessageEndpointStore } from "./types";

export type EndpointServiceDeps = {
  store: MessageEndpointStore;
  channels: Readonly<Record<string, MessageChannel>>;
  now: () => Date;
};

const HINT_LENGTH = 6;
/** 読んでから書くまでに行が変わった時(同時の登録)に、読み直しを含めて通す回数 */
const REGISTER_ATTEMPTS = 2;

export function toEndpointDto(row: MessageEndpoint): MessageEndpointDto {
  return {
    id: row.id,
    channel: row.channel,
    kind: row.kind,
    addressHint: row.address.slice(-HINT_LENGTH),
    isActive: row.is_active,
    lastUsedAt: row.last_used_at ? row.last_used_at.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** 帳簿を読む送信チャンネルか(項目があり enabled で、自前の宛先の引き方を持たない) */
export function isLedgerChannel(channels: Readonly<Record<string, MessageChannel>>, key: string): boolean {
  const channel = channels[key];
  return Boolean(channel && channel.enabled !== false && !channel.resolveAddresses);
}

/**
 * 届いた登録に使う宛先の形。宣言が無ければ null(汎用の形だけを見る)。
 * @throws DomainError(400) 種類ごとの宣言に無い kind・kind なし
 */
function shapeFor(channel: MessageChannel, kind: string | undefined): ChannelEndpointShape | null {
  const declared = channel.endpoint;
  if (!declared) return null;
  if (!("kinds" in declared)) return declared;
  if (kind === undefined || !Object.hasOwn(declared.kinds, kind)) {
    throw new DomainError(`送信方法 ${channel.key} の宛先の種類(kind)は ${Object.keys(declared.kinds).join("・")} のどれかです`, { status: 400 });
  }
  return declared.kinds[kind];
}

/**
 * 宣言された宛先の形で検査する。宣言が無ければ汎用の形を通った値のまま。
 * @throws DomainError(400) 宣言の形に合わない
 */
function parseAddress(channelKey: string, shape: ChannelEndpointShape | null, address: string): string {
  if (!shape) return address;
  const parsed = shape.address.safeParse(address);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message;
    throw new DomainError(`送信方法 ${channelKey} の宛先の形が正しくありません${issue ? `(${issue})` : ""}`, { status: 400 });
  }
  return parsed.data;
}

/**
 * 宣言された購読の鍵の形で検査する。宣言が無ければ null。
 * 誤りの文に zod の文を載せない(届いた値を含みうる)
 * @throws DomainError(400) 宣言が無いのに鍵がある・宣言があるのに鍵が無い・形に合わない
 */
function parseKeys(
  channelKey: string,
  shape: ChannelEndpointShape | null,
  keys: Record<string, string> | undefined,
): Record<string, string> | null {
  if (!shape?.keys) {
    if (keys) throw new DomainError(`送信方法 ${channelKey} のこの宛先は購読の鍵を受け付けません`, { status: 400 });
    return null;
  }
  if (!keys) throw new DomainError(`送信方法 ${channelKey} のこの宛先の登録には購読の鍵が要ります`, { status: 400 });
  const parsed = shape.keys.safeParse(keys);
  if (!parsed.success) throw new DomainError(`送信方法 ${channelKey} の購読の鍵の形が正しくありません`, { status: 400 });
  return { ...parsed.data };
}

/** 購読の鍵が名前も値も全部一致するか(どちらも鍵なしなら一致、片方だけなら不一致) */
function sameKeys(stored: Record<string, string> | null, given: Record<string, string> | null): boolean {
  if (!stored || !given) return !stored && !given;
  const names = Object.keys(given);
  return names.length === Object.keys(stored).length && names.every((name) => stored[name] === given[name]);
}

/**
 * 他人の行を、届いた登録で付け替えてよいか。
 * 種類も見る: 鍵の無い種類を名乗って、鍵の要る種類の行を付け替えられないように
 */
function canTransfer(
  shape: ChannelEndpointShape | null,
  row: MessageEndpoint,
  given: { kind: string | null; keys: Record<string, string> | null },
): boolean {
  return Boolean(shape?.transfer) && row.kind === given.kind && sameKeys(row.subscription_keys, given.keys);
}

export function createEndpointService(deps: EndpointServiceDeps) {
  return {
    /**
     * 本人の宛先を登録する(同じ宛先の本人の行は更新し、入切は変えない。他人の行は送信チャンネルの宣言があれば付け替える)。
     * @throws DomainError(400) 入力の誤り・帳簿を読まない送信チャンネル / DomainError(409) 付け替えられない他人の宛先
     */
    async registerEndpoint(userId: string, input: unknown): Promise<MessageEndpointDto> {
      const parsed = RegisterMessageEndpointInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new DomainError("端末の登録の入力が正しくありません", { status: 400 });
      }
      const { kind, metadata } = parsed.data;
      if (!isLedgerChannel(deps.channels, parsed.data.channel)) {
        throw new DomainError(`送信方法 ${parsed.data.channel} は端末の登録を受け付けません(帳簿を読む送信方法だけ)`, { status: 400 });
      }
      const channel = deps.channels[parsed.data.channel];
      const shape = shapeFor(channel, kind);
      const address = parseAddress(channel.key, shape, parsed.data.address);
      const keys = parseKeys(channel.key, shape, parsed.data.keys);

      for (let attempt = 0; attempt < REGISTER_ATTEMPTS; attempt += 1) {
        const now = deps.now();
        /** 新しい登録の中身(付け替えた行に前の人の物を残さないため、行を入れる時と同じ物で全部書き替える) */
        const fresh = {
          user_id: userId,
          kind: kind ?? null,
          metadata: metadata ?? null,
          subscription_keys: keys,
          is_active: true,
          last_used_at: null,
          registered_at: now,
          createdAt: now,
          updatedAt: now,
        };
        const existing = await deps.store.findByChannelAddress(channel.key, address);
        let row: MessageEndpoint | null;
        if (!existing) {
          row = await deps.store.insert({ ...fresh, channel: channel.key, address });
        } else if (existing.user_id === userId) {
          row = await deps.store.updateOwned(existing.id, userId, {
            // 種類ごとの宣言では kind は必ず届いた値(鍵と同じ種類の物)。省けるのは種類を分けない送信チャンネルだけ
            kind: kind ?? existing.kind,
            metadata: metadata ?? existing.metadata,
            subscription_keys: keys,
            registered_at: now,
            updatedAt: now,
          });
        } else if (canTransfer(shape, existing, { kind: fresh.kind, keys })) {
          row = await deps.store.updateOwned(existing.id, existing.user_id, fresh);
        } else {
          // 宣言の無い・種類か鍵の合わない他人の宛先は付け替えない(乗っ取りを防ぐ)
          throw new DomainError("この宛先は別の利用者が登録しています", { status: 409 });
        }
        if (row) return toEndpointDto(row);
      }
      throw new DomainError("同じ宛先の登録が重なりました。もう一度お試しください", { status: 409 });
    },

    /**
     * 本人の宛先を消す。
     * @throws DomainError(404) 本人の行が無い(他人の id も同じく 404)
     */
    async removeEndpoint(userId: string, id: string): Promise<void> {
      const deleted = await deps.store.deleteOwn(userId, id);
      if (!deleted) throw new DomainError("端末の登録が見つかりません", { status: 404 });
    },

    /** 本人の宛先の一覧 */
    async listEndpoints(userId: string): Promise<MessageEndpointDto[]> {
      return (await deps.store.listOwn(userId)).map(toEndpointDto);
    },
  };
}

export type EndpointService = ReturnType<typeof createEndpointService>;
