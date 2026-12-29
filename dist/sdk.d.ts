// Ambient declarations for the Telegram Serverless (tgcloud) runtime SDK.
// Docs: https://core.telegram.org/bots/serverless (section "The SDK").
// The library only relies on the subset below; bot code can use it too.

declare module 'sdk' {
  export class InputFile {
    constructor(bytes: Uint8Array, filename: string, options?: { type?: string });
  }

  export class BotApiError extends Error {
    code: number;
    description: string;
    method?: string;
    parameters?: Record<string, unknown>;
  }

  export class EndpointError extends Error {
    description: string;
    parameters?: Record<string, unknown>;
    constructor(description: string, parameters?: Record<string, unknown>);
  }

  export class TaskError extends Error {
    type: string;
    description: string;
    parameters?: Record<string, unknown>;
  }

  export class CacheError extends Error {
    type: string;
    parameters?: Record<string, unknown>;
  }

  export class KvError extends Error {
    type: string;
    parameters?: Record<string, unknown>;
  }

  export const api: import('./telegram/methods.generated.js').BotApi;
  export const db: any;
  export const fetch: import('./runtime.js').FetchLike;
  export const cache: import('./runtime.js').KeyValueStore;
  export const kv: import('./runtime.js').KeyValueStore;
  export const tasks: import('./runtime.js').TasksClient;
  export const FormData: any;
}

declare module 'sdk/api' {
  export const api: import('./telegram/methods.generated.js').BotApi;
  export const BotApiError: typeof import('sdk').BotApiError;
}

declare module 'sdk/fetch' {
  export const fetch: import('./runtime.js').FetchLike;
}

declare module 'sdk/tasks' {
  export const tasks: import('./runtime.js').TasksClient;
  export const TaskError: typeof import('sdk').TaskError;
}

declare module 'sdk/db' {
  export const table: any;
  export const integer: any;
  export const text: any;
  export const real: any;
  export const float: any;
  export const numeric: any;
  export const blob: any;
  export const boolean: any;
  export const json: any;
  export const index: any;
  export const unique: any;
  export const uniqueIndex: any;
  export const check: any;
  export const sql: any;
  export const eq: any;
  export const ne: any;
  export const gt: any;
  export const gte: any;
  export const lt: any;
  export const lte: any;
  export const like: any;
  export const notLike: any;
  export const isNull: any;
  export const isNotNull: any;
  export const and: any;
  export const or: any;
  export const not: any;
  export const between: any;
  export const notBetween: any;
  export const inArray: any;
  export const notInArray: any;
  export const count: any;
  export const sum: any;
  export const avg: any;
  export const min: any;
  export const max: any;
  export const asc: any;
  export const desc: any;
}
