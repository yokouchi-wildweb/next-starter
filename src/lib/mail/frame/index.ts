// src/lib/mail/frame/index.ts

export { MAIL_FONT_FAMILY, MailFrame, type MailFrameProps } from "./MailFrame";
export type { MailFrameFooter, MailFrameHeader } from "./frameParts";
export {
  MAIL_BUTTON_URL_GUIDE,
  MailButton,
  MailDivider,
  MailFooter,
  MailHeader,
  MailHeading,
  MailImage,
  MailInfoBox,
  MailList,
  MailNote,
  MailParagraph,
  MailUrl,
  type MailAlign,
  type MailInfoRow,
} from "./parts";
export { createMailParts, type MailParts } from "./createMailParts";
export type { MailTheme } from "./theme";
