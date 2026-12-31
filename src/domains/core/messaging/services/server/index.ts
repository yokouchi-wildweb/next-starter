// src/domains/core/messaging/services/server/index.ts

export { messagingService } from "./messagingService";
export type { MessagingService } from "./messagingService";

export { sendFreeMessage, sendMessage, sendMessageToMany } from "./sendMessage";
/** 管理者が自由連絡で送れる種別 */
export { adminSendableKinds, isAdminSendableKind, TEMPLATE_MESSAGE_KEY } from "./sendMessage";
export { continueSending, pruneMessagingRecords, runSendSweep } from "./sweep";
/** 購読(cron messaging-subscribers と運用の再処理) */
export { reprocessQuarantinedEvents, runMessageSubscribers } from "./subscribers";
export type { ReprocessResult, SubscriberRunResult } from "./subscribers";
export { deleteEndpointsOfUser, listEndpoints, registerEndpoint, removeEndpoint } from "./endpoints";
export type { MessageEndpointDto, RegisterMessageEndpointInput } from "./endpoints";
export { inboxUnreadCount, listInbox, markAllInboxRead, markInboxRead } from "./inbox";
export type {
  AdminOverrideField,
  AdminOverrideMessageDetail,
  AdminOverrideMessageSummary,
  SaveMessageOverrideInput,
} from "./overrides";
export { deletePreferencesOfUser, getMessagePreferences, setMessagePreference } from "./preferences";
export {
  closePromotionConsentOfUser,
  grantPromotionConsent,
  grantPromotionConsentFromComponent,
  promotionConsentViewOf,
  promotionConsentGrantedUserIds,
  promotionConsentStateOf,
  reopenPromotionConsentOfUser,
  withdrawPromotionConsent,
} from "./promotionConsent";
export type {
  GrantPromotionConsentInput,
  PromotionConsentResult,
  PromotionConsentView,
  WithdrawPromotionConsentInput,
} from "./promotionConsent";
export type {
  MessagePreferenceCategoryDto,
  MessagePreferenceCategoryStopDto,
  MessagePreferenceChannelDto,
  MessagePreferenceGroupDto,
  MessagePreferenceKindDto,
  MessagePreferenceKindFrameDto,
  MessagePreferencesDto,
  MessagePreferenceVia,
  MessagePreferenceWideVia,
  SetMessagePreferenceInput,
  SetMessagePreferenceOptions,
} from "./preferences";
/** storage の照合(cron storage-sweep)へ渡すお知らせの画像の紐付け先の有無 */
export { existingDispatchIds } from "./inbox/dispatchRecords";
export { INBOX_IMAGE_RECORD_TYPE } from "./inbox/imageBinding";
/** storage の照合へ渡すテンプレートの画像の紐付け先の有無 */
export { existingTemplateIds, TEMPLATE_IMAGE_RECORD_TYPE } from "./templates";
/** storage の照合へ渡すテキストの編集の画像の紐付け先の有無 */
export { existingOverrideIds, OVERRIDE_IMAGE_RECORD_TYPE } from "./overrides";
export type {
  AdminTemplateDetail,
  AdminTemplatePage,
  AdminTemplateSummary,
  AdminTemplateVersion,
  CreateMessageTemplateInput,
  ListMessageTemplatesQuery,
  UpdateMessageTemplateInput,
} from "./templates";
export type { InboxItemDetailDto, InboxItemDto, InboxPage, InboxViewer } from "./inbox";
export type { UserMessageHistoryItem, UserMessageHistoryPage, UserMessageHistoryQuery } from "./history";
export type { ContinueSendingResult, RetentionResult, SendSweepResult } from "./sweep";
export type {
  MessageTargetSpec,
  MessageDeliveryOutcome,
  MessageRecipient,
  SendMessageInput,
  SendMessageResult,
  SendMessageToManyInput,
} from "./sendMessage";
export type {
  AdminSendEstimateInput,
  AdminSendInput,
  AdminSendOptions,
  AdminSendPreviewInput,
  AdminSendResult,
  AdminSendTestInput,
} from "./admin";
export type { MessageFreeOrigin, MessagePreview, RecipientEstimate, SendFreeMessageInput } from "./sendMessage";
export type {
  AdminBulkDeleteResult,
  AdminDeleteResult,
  AdminDeleteSummary,
  AdminResendResult,
  AdminScheduledEditInput,
  DispatchOperationFlag,
  DispatchOperationFlags,
  DispatchOperationReason,
} from "./admin";
export type {
  AdminBulkSendCounts,
  AdminBulkSendInput,
  AdminBulkSendOptions,
  AdminBulkSendResult,
  AdminDefinitionEntry,
  AdminDefinitionOption,
  AdminDefinitionOptions,
  AdminDefinitionEstimateInput,
  AdminDefinitionOptionsQuery,
  AdminDefinitionPreviewInput,
  AdminDefinitionSendInput,
  AdminDefinitionSendResult,
  AdminDefinitionTestInput,
  AdminFreeTextCategoryOption,
  AdminDeliveryRow,
  AdminDispatchDetail,
  AdminDispatchSummary,
  AdminDispatchTarget,
  DispatchReader,
  DispatchReadersQuery,
  AdminMessageContent,
  AdminPage,
  AdminRecipientChannels,
  AdminSendResultFailure,
  AdminSendResults,
  ListDeliveriesQuery,
  ListDispatchesQuery,
  RecipientChannelReason,
  RecipientChannelsQuery,
  RecipientChannelState,
  SendResultsQuery,
} from "./admin";
