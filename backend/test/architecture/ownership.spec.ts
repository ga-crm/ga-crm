import { CROSS_READERS, PUBLISHED_COLUMNS, TABLE_OWNERS, ownersOf } from './ownership.js';
import { codeFiles, liveTables } from './source.js';
import type { File } from './source.js';

/**
 * docs/kien-truc-backend.md sections 5 (N4), 6.3 and 11: one module owns each table, and SQL
 * lives in .queries.ts. Any violation fails; the only cross reads allowed are CROSS_READERS
 * (section 6.3 rule 3) and the published columns.
 *
 * The check reads the text of string and template literals, so it sees SQL that names a table
 * outright; a table name put together at run time escapes it.
 *
 * Published columns (section 6.3 rule 3, PUBLISHED_COLUMNS): another module's table may be read
 * when it is published, every mention of it in the literal carries an alias (`FROM users u`,
 * `JOIN users AS u`), and every `<alias>.<column>` of the literal is a published column. A misused
 * column is reported as `<file> -> <table>.<column>`, an unaliased mention as `<file> -> <table>`.
 * Limits of this reading:
 * - a column named without its alias (`SELECT name FROM users u`) is not seen;
 * - a literal holding only a fragment (`u.name AS sender_name`, no FROM or JOIN) is checked against
 *   the aliases the other literals of the same file give to published tables;
 * - an alias given both to a published table and to another table in one literal is not checked;
 * - a table reached through a query builder (`.from('users', 'u')`) is not seen at all.
 */
const WRITES = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:ONLY\s+)?([a-z_]+)\b/g;
// A table mention and the alias after it, if any: `FROM users u`, `JOIN users AS u`
const ALIASED = /\b(FROM|JOIN)\s+(?:ONLY\s+)?([a-z_]+)\b(?:\s+(?:AS\s+)?([a-z_][a-z0-9_]*)\b)?/g;
const SQL = /\bSELECT\b[\s\S]*\bFROM\b|\bINSERT\s+INTO\b|\bUPDATE\s+[a-z_]+\s+SET\b|\bDELETE\s+FROM\b/;
const REPOSITORY_CALLS = ['getRepository', 'createQueryBuilder'];
// Lower-case words that follow a table name without being its alias
const NOT_ALIASES = new Set([
  'where', 'on', 'using', 'join', 'left', 'right', 'inner', 'outer', 'full', 'cross', 'natural',
  'order', 'group', 'limit', 'offset', 'having', 'union', 'except', 'intersect', 'window', 'for',
  'returning', 'set', 'and', 'or', 'lateral', 'tablesample',
]);

/** A read of a table in one literal; `column` set when it is a published column misused. */
export interface Read {
  table: string;
  column?: string;
}

/** `alias -> tables` given in one literal; an alias may be reused for several tables. */
function aliasesOf(literal: string): Map<string, Set<string>> {
  const aliases = new Map<string, Set<string>>();
  for (const match of literal.matchAll(ALIASED)) {
    const alias = match[3];
    if (!alias || NOT_ALIASES.has(alias)) continue;
    if (!aliases.has(alias)) aliases.set(alias, new Set());
    aliases.get(alias)!.add(match[2]);
  }
  return aliases;
}

function columnsOf(literal: string, alias: string): string[] {
  const pattern = new RegExp(`(?<![a-z0-9_."])${alias}\\.([a-z_][a-z0-9_]*|\\*)`, 'g');
  return [...literal.matchAll(pattern)].map((match) => match[1]);
}

/**
 * The reads of `literal` that break section 6.3 for a file of `module`. `fileAliases` are the
 * aliases the file's other literals give to published tables, for literals that are fragments.
 */
export function foreignReads(
  literal: string,
  module: string,
  fileAliases: Map<string, Set<string>> = new Map(),
): Read[] {
  const foreign = (table: string) =>
    table in TABLE_OWNERS && !ownersOf(table).includes(module);
  const reads: Read[] = [];
  const add = (read: Read) => {
    if (!reads.some((seen) => seen.table === read.table && seen.column === read.column))
      reads.push(read);
  };
  const aliases = aliasesOf(literal);

  for (const match of literal.matchAll(ALIASED)) {
    // DELETE FROM x is a write, counted elsewhere
    if (match[1] === 'FROM' && /DELETE\s+$/.test(literal.slice(0, match.index))) continue;
    const table = match[2];
    if (!foreign(table)) continue;
    const alias = match[3] && !NOT_ALIASES.has(match[3]) ? match[3] : undefined;
    // Not published, or a simple look-up with no alias: through the owner's api
    if (!PUBLISHED_COLUMNS[table] || !alias) add({ table });
  }

  const check = (alias: string, tables: Set<string>) => {
    const published = [...tables].filter((table) => foreign(table) && PUBLISHED_COLUMNS[table]);
    // Also given to a table that is not published: the column may be that table's
    if (published.length === 0 || published.length !== tables.size) return;
    for (const column of columnsOf(literal, alias))
      if (!published.some((table) => PUBLISHED_COLUMNS[table].includes(column)))
        add({ table: published[0], column });
  };
  const fragment = !/\b(?:FROM|JOIN)\s/.test(literal);
  for (const [alias, tables] of fragment ? fileAliases : aliases) check(alias, tables);
  return reads;
}

interface Use {
  path: string;
  module: string;
  table: string;
  write: boolean;
  /** A published column read the way section 6.3 does not allow. */
  column?: string;
}

function tableUses(): Use[] {
  const uses: Use[] = [];
  for (const file of codeFiles()) {
    if (!file.module) continue;
    const seen = new Set<string>();
    const add = (table: string, write: boolean, column?: string) => {
      const key = `${table}:${column ?? ''}:${write}`;
      if (!(table in TABLE_OWNERS) || seen.has(key)) return;
      seen.add(key);
      uses.push({ path: file.path, module: file.module!, table, write, column });
    };
    const fileAliases = new Map<string, Set<string>>();
    for (const literal of file.literals)
      for (const [alias, tables] of aliasesOf(literal))
        for (const table of tables)
          if (PUBLISHED_COLUMNS[table]) {
            if (!fileAliases.has(alias)) fileAliases.set(alias, new Set());
            fileAliases.get(alias)!.add(table);
          }
    for (const literal of file.literals) {
      for (const match of literal.matchAll(WRITES)) add(match[1], true);
      for (const read of foreignReads(literal, file.module, fileAliases))
        add(read.table, false, read.column);
    }
  }
  return uses;
}

describe('Table ownership (docs/kien-truc-backend.md, section 11)', () => {
  it('every table has an owner', () => {
    expect(Object.keys(TABLE_OWNERS).sort()).toEqual(liveTables());
  });

  it('every published table has an owner', () => {
    for (const table of Object.keys(PUBLISHED_COLUMNS)) expect(TABLE_OWNERS).toHaveProperty(table);
  });

  it('only the owner writes a table', () => {
    const found = tableUses()
      .filter((use) => use.write && !ownersOf(use.table).includes(use.module))
      .map((use) => `${use.path} -> ${use.table}`);
    expect(found, 'foreign-write: Ask the owning module to do it, through a function of its api. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('another module reads a table through its owner, or its published columns', () => {
    const found = tableUses()
      .filter((use) => !use.write && !ownersOf(use.table).includes(use.module))
      .filter((use) => !CROSS_READERS.some((prefix) => use.path.startsWith(prefix)))
      .map((use) =>
        use.column
          ? `${use.path} -> ${use.table}.${use.column}`
          : `${use.path} -> ${use.table}`,
      );
    expect(found, 'foreign-read: Call a query the owning module exports, or read only its published columns through an alias (PUBLISHED_COLUMNS); only reports and ai/crm-context read across. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('SQL and repository calls live in .queries.ts (N4)', () => {
    const found = codeFiles()
      .filter((file) => file.module && file.kind !== 'queries')
      .filter(
        (file) =>
          file.literals.some((literal) => SQL.test(literal)) ||
          REPOSITORY_CALLS.some((name) => file.propertyNames.has(name)),
      )
      .map((file) => file.path);
    expect(found, 'data-access-outside-queries: Move the statement to <name>.queries.ts and call it from the service. See docs/kien-truc-backend.md.').toEqual([]);
  });
});

/**
 * Section 6.3, rule 1 through a repository: `db.getRepository(Lead).update(...)` writes `leads`
 * without a word of SQL, so the checks above cannot see it. An entity class is what makes that
 * possible, so it stays with the module that owns its table: declared there, never imported by
 * another module as a value, never passed on by an api file. A type-only import (`import type
 * { Lead }`) cannot reach the database and is allowed. Tables with several owners (question C2:
 * `interactions`, `comments`) may be passed to and used by each owner.
 */
interface EntityInfo {
  module: string;
  name: string;
  table: string;
  path: string;
}

/** Every entity class of src/modules, by `<module>:<Class>`. */
function entityClasses(): Map<string, EntityInfo> {
  const found = new Map<string, EntityInfo>();
  for (const file of codeFiles())
    if (file.module)
      for (const entity of file.entities)
        found.set(`${file.module}:${entity.name}`, {
          module: file.module,
          name: entity.name,
          table: entity.table,
          path: file.path,
        });
  return found;
}

const moduleOfPath = (path: string) =>
  path.startsWith('modules/') ? path.split('/')[1] : undefined;

/** The entity classes a file takes from (or passes on of) another module, as values. */
function valueEntities(file: File, entities: Map<string, EntityInfo>) {
  const found: { entity: EntityInfo; via: string }[] = [];
  for (const { target, typeOnly, names } of file.imports) {
    const other = target && moduleOfPath(target);
    if (!other || typeOnly) continue;
    for (const { name, typeOnly: typeName } of names) {
      const entity = entities.get(`${other}:${name}`);
      if (entity && !typeName) found.push({ entity, via: target });
    }
  }
  return found;
}

describe('Entity classes stay with their table (section 6.3, rule 1)', () => {
  it('an entity is declared in the module that owns its table', () => {
    const found = [...entityClasses().values()]
      .filter((entity) => !ownersOf(entity.table).includes(entity.module))
      .map((entity) => `${entity.path} -> ${entity.name} (${entity.table})`);
    expect(found, 'entity-owner: Move the class to shared/<name>.entities.ts of the module that owns the table (section 11). See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('a module uses only the entity classes of tables it owns', () => {
    const entities = entityClasses();
    const found: string[] = [];
    for (const file of codeFiles()) {
      if (!file.module) continue;
      for (const { entity } of valueEntities(file, entities))
        if (entity.module !== file.module && !ownersOf(entity.table).includes(file.module))
          found.push(`${file.path} -> ${entity.module}.${entity.name}`);
    }
    expect(found, 'entity-import: Ask the owning module through a function of its api; import the class as a type only if the code needs its shape. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('an api file passes on entity classes only of tables with several owners', () => {
    const entities = entityClasses();
    const found: string[] = [];
    for (const file of codeFiles()) {
      if (file.kind !== 'api') continue;
      for (const { entity } of valueEntities(file, entities))
        if (ownersOf(entity.table).length < 2) found.push(`${file.path} -> ${entity.name}`);
    }
    expect(found, 'entity-export: Export a function that reads or writes the table, or `export type` for its shape. See docs/kien-truc-backend.md.').toEqual([]);
  });
});

describe('Reading published columns (section 6.3, rule 3)', () => {
  const reads = (sql: string, module = 'chat', fileAliases?: Map<string, Set<string>>) =>
    foreignReads(sql, module, fileAliases).map((read) =>
      read.column ? `${read.table}.${read.column}` : read.table,
    );

  it('allows published columns through an alias', () => {
    expect(
      reads(`SELECT m.id, u.name FROM messages m LEFT JOIN users u ON u.id = m.sender_id`),
    ).toEqual([]);
    expect(reads(`SELECT 1 FROM leads l JOIN users AS u ON u.tenant_id = l.tenant_id`, 'leads')).toEqual(
      [],
    );
  });

  it('refuses a simple look-up without an alias', () => {
    expect(reads(`SELECT id, name FROM users WHERE tenant_id = $1`)).toEqual(['users']);
  });

  it('refuses a column that is not published', () => {
    expect(
      reads(`SELECT u.email FROM conversation_members cm JOIN users u ON u.id = cm.user_id`),
    ).toEqual(['users.email']);
    expect(reads(`SELECT u.* FROM conversation_members cm JOIN users u ON u.id = cm.user_id`)).toEqual(
      ['users.*'],
    );
  });

  it('refuses a table that is not published, alias or not', () => {
    expect(reads(`SELECT s.id FROM sessions s`)).toEqual(['sessions']);
  });

  it('lets the owner read anything of its table', () => {
    expect(reads(`SELECT u.password_hash FROM users u`, 'users')).toEqual([]);
  });

  it('checks a fragment against the aliases of its file', () => {
    const aliases = new Map([['u', new Set(['users'])]]);
    expect(reads(`u.name AS sender_name, u.member_no`, 'chat', aliases)).toEqual([
      'users.member_no',
    ]);
  });

  it('does not take a keyword or another alias for one', () => {
    expect(reads(`SELECT su.name FROM messages m LEFT JOIN users su ON su.id = m.sender_id`)).toEqual(
      [],
    );
    expect(reads(`SELECT t.id FROM tenants t WHERE t.status = 'active'`)).toEqual([]);
  });
});
