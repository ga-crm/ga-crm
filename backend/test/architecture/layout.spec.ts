import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  ADAPTER_KINDS,
  DEFAULT_FILE_CEILING,
  FOLDER_FILE_LIMIT,
  FORBIDDEN_NAMES,
  FUNCTION_CEILING,
  KIND_CEILINGS,
  KIND_ONLY_IN,
  LEGACY_FOLDERS,
  NOT_IN_SHARED,
  RESERVED_FOLDERS,
} from './conventions.js';
import { SRC, codeFiles, moduleNames, sourceFiles } from './source.js';
import type { File } from './source.js';

/**
 * docs/kien-truc-backend.md sections 3, 4 and 7: the shape of a module, the kinds of file and
 * their sizes. Any violation fails; there is no list of known exceptions (retired in G6, section
 * 12.5).
 */
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MODULES = join(SRC, 'modules');

const foldersOf = (module: string) =>
  readdirSync(join(MODULES, module), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

const isBusiness = (folder: string) =>
  !RESERVED_FOLDERS.includes(folder) && !LEGACY_FOLDERS.includes(folder);

/** Why a file inside a business, shared or adapters folder is misnamed, if it is. */
function nameProblem(file: File): string | undefined {
  const [folder, name] = file.inModule;
  const base = name.split('.')[0];
  if (!file.kind) return 'no known kind';
  if (name.split('.').length !== 3 || !KEBAB.test(base)) return 'not <kebab-name>.<kind>.ts';
  if (FORBIDDEN_NAMES.includes(base)) return 'name says nothing about the business';
  if (file.kind === 'module' || file.kind === 'api') return 'belongs at the module root';
  const only = KIND_ONLY_IN[file.kind];
  if (only && only !== file.module) return `kind is for the ${only} module`;
  if (folder === 'adapters' && !ADAPTER_KINDS.includes(file.kind)) return 'not an adapter file';
  if (folder === 'shared' && NOT_IN_SHARED.includes(file.kind))
    return 'belongs in a business folder';
  return undefined;
}

describe('Module layout (docs/kien-truc-backend.md, section 3)', () => {
  it('a module root holds only <module>.module.ts and <module>.api.ts', () => {
    const found = codeFiles()
      .filter((file) => file.module && file.inModule.length === 1)
      .filter(
        (file) =>
          ![`${file.module}.module.ts`, `${file.module}.api.ts`].includes(file.inModule[0]),
      )
      .map((file) => file.path);
    expect(found, 'root-file: Put the file in the folder of the business it serves. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('every module has an api file, a business folder and a test folder', () => {
    const found: string[] = [];
    for (const module of moduleNames()) {
      const folders = foldersOf(module);
      if (!existsSync(join(MODULES, module, `${module}.api.ts`))) found.push(`no-api: ${module}`);
      if (!folders.some(isBusiness)) found.push(`no-business-folder: ${module}`);
      if (!folders.includes('test')) found.push(`no-test-folder: ${module}`);
    }
    expect(found, 'module-shape: A module follows the mould of section 3. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('folders are business capabilities, one level deep, named in kebab-case', () => {
    const names: string[] = [];
    for (const module of moduleNames())
      for (const folder of foldersOf(module))
        if (!KEBAB.test(folder) || FORBIDDEN_NAMES.includes(folder))
          names.push(`${module}/${folder}`);
    expect(names, 'folder-name: Name the folder after the business capability. See docs/kien-truc-backend.md.').toEqual([]);

    const legacy = codeFiles()
      .filter((file) => LEGACY_FOLDERS.includes(file.inModule[0]) && file.inModule.length > 1)
      .map((file) => file.path);
    expect(legacy, 'legacy-folder: Entities live in shared/<module>.entities.ts. See docs/kien-truc-backend.md.').toEqual([]);

    const deep = codeFiles()
      .filter((file) => file.module && file.inModule.length > 2)
      .map((file) => file.path);
    expect(deep, 'too-deep: modules/<module>/<folder>/<file> is as deep as it goes. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it(`a folder holds at most ${FOLDER_FILE_LIMIT} files`, () => {
    const counts = new Map<string, number>();
    for (const file of codeFiles()) {
      if (!file.module || file.inModule.length !== 2) continue;
      const key = `${file.module}/${file.inModule[0]}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const found = Object.fromEntries(
      [...counts].filter(([, count]) => count > FOLDER_FILE_LIMIT),
    );
    expect(found, 'crowded-folder: That is two capabilities: split the folder. See docs/kien-truc-backend.md.').toEqual({});
  });

  it('a module file declares the module and nothing else', () => {
    const found = codeFiles()
      .filter((file) => file.kind === 'module' && file.classes.length > 1)
      .map((file) => file.path);
    expect(found, 'module-file-class: Controllers and other classes get their own file. See docs/kien-truc-backend.md.').toEqual([]);
  });
});

describe('File kinds (section 4)', () => {
  it('a file is named <kebab-name>.<kind>.ts with a kind of the table', () => {
    const found = codeFiles()
      .filter((file) => file.module && file.inModule.length === 2)
      .filter((file) => !LEGACY_FOLDERS.includes(file.inModule[0]))
      .flatMap((file) => {
        const problem = nameProblem(file);
        return problem ? [`${file.path}: ${problem}`] : [];
      });
    expect(found, 'file-name: Pick the kind from the table of section 4. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('no file is over its ceiling', () => {
    const found: Record<string, number> = {};
    for (const file of codeFiles()) {
      const ceiling = file.kind ? KIND_CEILINGS[file.kind] : DEFAULT_FILE_CEILING;
      if (file.lines > ceiling) found[file.path] = file.lines;
    }
    expect(found, 'max-lines: Split it by use case; SQL goes to .queries.ts, rules to .rules.ts. See docs/kien-truc-backend.md.').toEqual({});
  });

  it(`no function is over ${FUNCTION_CEILING} lines`, () => {
    const found: Record<string, number> = {};
    for (const file of codeFiles())
      for (const fn of file.functions)
        if (fn.lines > FUNCTION_CEILING) found[`${file.path}#${fn.name}`] = fn.lines;
    expect(found, 'max-function-lines: Break it into steps with names. See docs/kien-truc-backend.md.').toEqual({});
  });
});

describe('Tests of a module (section 7)', () => {
  it('specs live in test/unit and test/e2e of their module', () => {
    const found = sourceFiles()
      .filter((file) => file.module && file.isTest)
      .filter((file) => {
        const [folder, kind, ...rest] = file.inModule;
        if (folder !== 'test') return true;
        if (kind === 'fixtures') return false;
        const name = rest[0] ?? '';
        if (rest.length !== 1) return true;
        return kind === 'unit'
          ? !name.endsWith('.spec.ts') || name.endsWith('.e2e-spec.ts')
          : kind !== 'e2e' || !name.endsWith('.e2e-spec.ts');
      })
      .map((file) => file.path);
    expect(found, 'test-place: Unit specs go to test/unit, e2e specs to test/e2e. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('a capability with routes has an e2e spec named after it', () => {
    const found: string[] = [];
    for (const module of moduleNames()) {
      const e2eDir = join(MODULES, module, 'test', 'e2e');
      const specs = existsSync(e2eDir) ? readdirSync(e2eDir) : [];
      const withRoutes = new Set(
        codeFiles()
          .filter((file) => file.module === module && file.kind === 'controller')
          .filter((file) => file.inModule.length === 2 && isBusiness(file.inModule[0]))
          .map((file) => file.inModule[0]),
      );
      for (const folder of withRoutes)
        if (!specs.some((spec) => spec.startsWith(folder) && spec.endsWith('.e2e-spec.ts')))
          found.push(`${module}/${folder}`);
    }
    expect(found, 'no-e2e: Add test/e2e/<folder>.e2e-spec.ts, with the GA-1 / GA-2 case. See docs/kien-truc-backend.md.').toEqual([]);
  });
});
