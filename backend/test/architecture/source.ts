import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { KIND_CEILINGS } from './conventions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const BACKEND = resolve(HERE, '../..');
export const SRC = join(BACKEND, 'src');

export interface Import {
  /** As written: '../leads/leads.api.js' or '@nestjs/common'. */
  spec: string;
  /** `import type`, or every name marked `type`: gone after compilation. */
  typeOnly: boolean;
  /** For a relative import that resolves inside src/: its path, like `File.path`. */
  target?: string;
  /**
   * The names it brings in (`import { a, type B }`) or passes on (`export { a } from`), each as
   * the other file exports it, and whether that one name is a type only.
   */
  names: { name: string; typeOnly: boolean }[];
}

/** A class with an `@Entity('table')` decorator. */
export interface EntityClass {
  name: string;
  table: string;
}

export interface NamedFunction {
  name: string;
  lines: number;
}

export interface File {
  /** Relative to backend/src, with forward slashes: 'modules/leads/leads.service.ts'. */
  path: string;
  /** The module it belongs to, when under modules/. */
  module?: string;
  /** Path inside its module, split: ['infrastructure', 'lead.entities.ts']. */
  inModule: string[];
  /** 'service' for x.service.ts when that is a known kind, otherwise undefined. */
  kind?: string;
  /** Unit or e2e spec, or anything under a test/ folder. */
  isTest: boolean;
  lines: number;
  imports: Import[];
  /** The text of every string and template literal, substitutions replaced by '?'. */
  literals: string[];
  functions: NamedFunction[];
  /** Names of the classes declared at the top level. */
  classes: string[];
  /** The top-level classes decorated with `@Entity('table')`. */
  entities: EntityClass[];
  /** Identifiers read as a property, such as getRepository in db.getRepository(X). */
  propertyNames: Set<string>;
}

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts'))
      out.push(full);
  }
}

export function kindOf(fileName: string): string | undefined {
  const parts = fileName.split('.');
  // name.kind.ts
  if (parts.length < 3) return undefined;
  const kind = parts[parts.length - 2];
  return kind in KIND_CEILINGS ? kind : undefined;
}

function isTestPath(path: string): boolean {
  return (
    path.endsWith('.spec.ts') ||
    path.endsWith('.e2e-spec.ts') ||
    path.endsWith('.int-spec.ts') ||
    /^modules\/[^/]+\/test\//.test(path)
  );
}

function resolveImport(from: string, spec: string): string | undefined {
  if (!spec.startsWith('.')) return undefined;
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  if (base.startsWith('..')) return undefined;
  const candidates = [
    base.replace(/\.js$/, '.ts'),
    `${base}.ts`,
    posix.join(base, 'index.ts'),
  ];
  return candidates.find((candidate) => existsSync(join(SRC, candidate)));
}

function nameOf(node: ts.Node): string | undefined {
  if (ts.isFunctionDeclaration(node)) return node.name?.text;
  if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name)) {
    const owner = node.parent;
    const prefix =
      ts.isClassDeclaration(owner) && owner.name ? `${owner.name.text}.` : '';
    return `${prefix}${node.name.text}`;
  }
  if (
    ts.isVariableDeclaration(node) &&
    ts.isIdentifier(node.name) &&
    node.initializer &&
    (ts.isArrowFunction(node.initializer) ||
      ts.isFunctionExpression(node.initializer))
  )
    return node.name.text;
  return undefined;
}

function typeOnlyImport(node: ts.ImportDeclaration): boolean {
  const clause = node.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  if (clause.name) return false;
  const bindings = clause.namedBindings;
  return (
    !!bindings &&
    ts.isNamedImports(bindings) &&
    bindings.elements.length > 0 &&
    bindings.elements.every((element) => element.isTypeOnly)
  );
}

function importedNames(node: ts.ImportDeclaration): Import['names'] {
  const clause = node.importClause;
  if (!clause) return [];
  const names: Import['names'] = [];
  if (clause.name) names.push({ name: 'default', typeOnly: clause.isTypeOnly });
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamedImports(bindings))
    for (const element of bindings.elements)
      names.push({
        name: (element.propertyName ?? element.name).text,
        typeOnly: clause.isTypeOnly || element.isTypeOnly,
      });
  return names;
}

function exportedNames(node: ts.ExportDeclaration): Import['names'] {
  const clause = node.exportClause;
  if (!clause || !ts.isNamedExports(clause)) return [];
  return clause.elements.map((element) => ({
    name: (element.propertyName ?? element.name).text,
    typeOnly: node.isTypeOnly || element.isTypeOnly,
  }));
}

/** The table of `@Entity('table')` on a class, if it has that decorator. */
function entityTable(node: ts.ClassDeclaration): string | undefined {
  for (const decorator of ts.getDecorators(node) ?? []) {
    const call = decorator.expression;
    if (
      ts.isCallExpression(call) &&
      ts.isIdentifier(call.expression) &&
      call.expression.text === 'Entity' &&
      call.arguments.length > 0 &&
      ts.isStringLiteralLike(call.arguments[0])
    )
      return call.arguments[0].text;
  }
  return undefined;
}

function read(abs: string): File {
  const path = abs.slice(SRC.length + 1).split('\\').join('/');
  const text = readFileSync(abs, 'utf8');
  const ast = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const lineOf = (pos: number) => ast.getLineAndCharacterOfPosition(pos).line;

  const imports: Import[] = [];
  const literals: string[] = [];
  const functions = new Map<string, number>();
  const classes: string[] = [];
  const propertyNames = new Set<string>();
  const entities: EntityClass[] = [];
  const addImport = (
    spec: string,
    typeOnly: boolean,
    names: Import['names'] = [],
  ) => imports.push({ spec, typeOnly, target: resolveImport(path, spec), names });

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier))
      addImport(node.moduleSpecifier.text, typeOnlyImport(node), importedNames(node));
    else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      addImport(node.moduleSpecifier.text, node.isTypeOnly, exportedNames(node));
    else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0])
    )
      addImport(node.arguments[0].text, false);
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      // The specifier of an import is not data
      if (!ts.isImportDeclaration(node.parent) && !ts.isExportDeclaration(node.parent))
        literals.push(node.text);
    } else if (ts.isTemplateExpression(node))
      literals.push(
        node.head.text + node.templateSpans.map((span) => `?${span.literal.text}`).join(''),
      );
    else if (ts.isPropertyAccessExpression(node))
      propertyNames.add(node.name.text);

    if (ts.isClassDeclaration(node) && node.parent === ast && node.name) {
      classes.push(node.name.text);
      const table = entityTable(node);
      if (table) entities.push({ name: node.name.text, table });
    }

    const name = nameOf(node);
    if (name) {
      const body = ts.isVariableDeclaration(node) ? node.initializer! : node;
      const length = lineOf(body.getEnd()) - lineOf(body.getStart(ast)) + 1;
      functions.set(name, Math.max(functions.get(name) ?? 0, length));
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);

  const segments = path.split('/');
  const module = segments[0] === 'modules' ? segments[1] : undefined;
  const newlines = text.split('\n').length - 1;
  return {
    path,
    module,
    inModule: module ? segments.slice(2) : [],
    kind: kindOf(segments[segments.length - 1]),
    isTest: isTestPath(path),
    lines: text.endsWith('\n') || text === '' ? newlines : newlines + 1,
    imports,
    literals,
    functions: [...functions].map(([name, lines]) => ({ name, lines })),
    classes,
    entities,
    propertyNames,
  };
}

let cache: File[] | undefined;

/** Every TypeScript file of backend/src except the migrations, which are SQL in a wrapper. */
export function sourceFiles(): File[] {
  if (cache) return cache;
  const found: string[] = [];
  walk(SRC, found);
  cache = found
    .filter((abs) => !abs.slice(SRC.length + 1).startsWith('migrations'))
    .map(read)
    .sort((a, b) => a.path.localeCompare(b.path));
  return cache;
}

/** Production code: what the rules of the document are about. */
export function codeFiles(): File[] {
  return sourceFiles().filter((file) => !file.isTest);
}

export function moduleNames(): string[] {
  return readdirSync(join(SRC, 'modules'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** Tables alive after every migration has run: created in an `up`, not dropped by a later one. */
export function liveTables(): string[] {
  const dir = join(SRC, 'migrations');
  const tables = new Set<string>();
  for (const name of readdirSync(dir).sort()) {
    if (!/^\d/.test(name) || !name.endsWith('.ts')) continue;
    const up = readFileSync(join(dir, name), 'utf8').split(/async\s+down\s*\(/)[0];
    for (const match of up.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?([a-z_]+)/g))
      tables.add(match[1]);
    for (const match of up.matchAll(/DROP TABLE (?:IF EXISTS )?([a-z_]+(?:\s*,\s*[a-z_]+)*)/g))
      for (const table of match[1].split(',')) tables.delete(table.trim());
  }
  return [...tables].sort();
}
