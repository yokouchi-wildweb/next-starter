// 1 行スイッチ: お知らせの SMS の送り手。上流の既定 = ./smsSender.default(Twilio)。fork の別の業者 = ./smsSender.replace(この行をそちらへ向ける)
export { smsSender } from "./smsSender.default";
