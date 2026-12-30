export type { CrmConnector } from './contract/connector.js';
export { CredentialsError } from './contract/credentials-error.js';
export type { JsonObject, JsonValue } from './contract/json.js';
export type { LogFields, Logger } from './contract/services.js';
export type * from './contract/storage.js';
export type * from './contract/transport.js';
export { UsageError } from './contract/usage-error.js';
export * from './model/activities.js';
export * from './model/deals.js';
export { CrmError, ErrorCode, Issue } from './model/errors.js';
export * from './model/fields.js';
export {
  Capabilities,
  DeletedRecord,
  FieldCapability,
  ListQuery,
  ObjectCapabilities,
  ObjectType,
  Operation,
  SearchField,
  SearchQuery,
} from './model/operations.js';
export type { Page } from './model/operations.js';
export * from './model/people.js';
export * from './model/primitives.js';
export type { Result } from './model/result.js';
export { InputField } from './model/input.js';
export {
  Address,
  DeleteOptions,
  EmailAddress,
  EmailAddresses,
  PhoneNumber,
  PhoneNumbers,
  RecordRef,
  UpdateOptions,
} from './model/shared.js';
export type { ApiOf, Crm, DeletedInput, FieldsApi, Input, LeadApi, ObjectApi } from './runtime/api.js';
export { createCore } from './core/create-core.js';
export type * from './core/api.js';
export type { ConnectionStatus } from './core/contents.js';
