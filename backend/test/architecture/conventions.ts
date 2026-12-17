/**
 * The numbers and names of docs/kien-truc-backend.md, in one place. The three specs next to this
 * file check the code against them; change a value here only together with that document.
 */

/** Section 4: every file kind a module may contain, with its ceiling in lines. */
export const KIND_CEILINGS: Record<string, number> = {
  module: 100,
  api: 100,
  controller: 200,
  dto: 300,
  service: 400,
  queries: 400,
  rules: 400,
  access: 400,
  view: 300,
  entities: 400,
  job: 300,
  port: 150,
  adapter: 300,
  fake: 300,
  constants: 300,
  types: 300,
  util: 300,
  data: Number.POSITIVE_INFINITY,
  guard: 300,
  gateway: 300,
  tool: 300,
};

/** Section 4: kinds that exist for one module only. */
export const KIND_ONLY_IN: Record<string, string> = {
  guard: 'auth',
  gateway: 'realtime',
  tool: 'ai',
};

/** A file with no recognised kind (legacy names, core/, common/). */
export const DEFAULT_FILE_CEILING = 400;

/** Section 4: a function longer than this does more than one thing. */
export const FUNCTION_CEILING = 100;

/** Section 3: folders of a module that are not a business capability. */
export const RESERVED_FOLDERS = ['shared', 'adapters', 'test'];

/** Section 3: what may sit in adapters/. */
export const ADAPTER_KINDS = ['port', 'adapter', 'fake', 'constants', 'types'];

/** Section 3: what shared/ may not hold; these belong to a business folder. */
export const NOT_IN_SHARED = ['controller', 'job'];

/** The flat layout's entity folder; its files move to shared/<module>.entities.ts. */
export const LEGACY_FOLDERS = ['infrastructure'];

/** N12: a name must say which business it serves. */
export const FORBIDDEN_NAMES = ['utils', 'util', 'helpers', 'helper', 'misc', 'common', 'lib'];

/** Section 3: no folder holds more than this many files, or it is two capabilities. */
export const FOLDER_FILE_LIMIT = 12;

/**
 * Section 6.3: a module imports the api of a module on its own layer or below, never above.
 * Every folder of src/modules must be listed.
 */
export const LAYERS: Record<string, number> = {
  audit: 1,
  tenants: 1,
  users: 1,
  auth: 1,
  access: 1,
  agents: 1,
  products: 1,
  geo: 1,
  notifications: 1,
  realtime: 1,
  presence: 1,

  leads: 2,
  clients: 2,
  campaigns: 2,
  work: 2,
  assignments: 2,
  chat: 2,
  feedback: 2,
  notebook: 2,

  imports: 3,
  reports: 3,
  ai: 3,
  platform: 3,
};

/** Kinds that hold no I/O: no NestJS, no TypeORM, nothing from core/ (N3). */
export const PURE_KINDS = ['rules', 'view', 'constants', 'types', 'data'];

/**
 * Section 4, column "may import": the kinds a file of one kind must not import, wherever they
 * live. A missing key means no restriction of this sort.
 */
export const FORBIDDEN_KIND_IMPORTS: Record<string, string[]> = {
  rules: ['service', 'controller', 'module', 'queries', 'job', 'adapter', 'gateway', 'dto'],
  view: ['service', 'controller', 'module', 'queries', 'job', 'adapter', 'gateway'],
  constants: ['service', 'controller', 'module', 'queries', 'job', 'adapter', 'gateway', 'dto'],
  types: ['service', 'controller', 'module', 'queries', 'job', 'adapter', 'gateway'],
  data: ['service', 'controller', 'module', 'queries', 'job', 'adapter', 'gateway', 'dto'],
  util: ['service', 'controller', 'module', 'queries', 'job', 'gateway', 'dto'],
  entities: ['service', 'controller', 'module', 'queries', 'job', 'adapter', 'gateway', 'dto'],
  queries: ['service', 'controller', 'module', 'job', 'gateway'],
  dto: ['service', 'controller', 'module', 'queries', 'job', 'adapter', 'gateway'],
  controller: ['queries', 'entities', 'job', 'module', 'adapter'],
  access: ['controller', 'module', 'job'],
  port: ['adapter', 'service', 'controller', 'module', 'queries'],
  adapter: ['service', 'controller', 'module', 'queries'],
};
