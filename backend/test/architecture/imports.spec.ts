import { FORBIDDEN_KIND_IMPORTS, LAYERS, PURE_KINDS } from './conventions.js';
import { codeFiles, kindOf, moduleNames } from './source.js';

/**
 * docs/kien-truc-backend.md sections 4 to 6: who may import whom. Any violation fails; there is
 * no list of known exceptions (retired in G6, section 12.5).
 */
const moduleOf = (path: string) => (path.startsWith('modules/') ? path.split('/')[1] : undefined);
const apiOf = (module: string) => `modules/${module}/${module}.api.ts`;

/** The edges of a graph that lie on a cycle: both ends in one strongly connected component. */
function edgesOnCycles(edges: Map<string, Set<string>>): string[] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const component = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  let next = 0;
  let components = 0;

  const visit = (node: string): void => {
    index.set(node, next);
    low.set(node, next);
    next += 1;
    stack.push(node);
    onStack.add(node);
    for (const to of edges.get(node) ?? []) {
      if (!index.has(to)) {
        visit(to);
        low.set(node, Math.min(low.get(node)!, low.get(to)!));
      } else if (onStack.has(to)) low.set(node, Math.min(low.get(node)!, index.get(to)!));
    }
    if (low.get(node) !== index.get(node)) return;
    let member: string;
    do {
      member = stack.pop()!;
      onStack.delete(member);
      component.set(member, components);
    } while (member !== node);
    components += 1;
  };
  for (const node of edges.keys()) if (!index.has(node)) visit(node);

  const found: string[] = [];
  for (const [from, targets] of edges)
    for (const to of targets)
      if (from !== to && component.get(from) === component.get(to)) found.push(`${from} -> ${to}`);
  return found;
}

function graph(pairs: Iterable<[string, string]>): Map<string, Set<string>> {
  const edges = new Map<string, Set<string>>();
  for (const [from, to] of pairs) {
    if (!edges.has(from)) edges.set(from, new Set());
    if (!edges.has(to)) edges.set(to, new Set());
    edges.get(from)!.add(to);
  }
  return edges;
}

/** Every import between two different modules, as [from module, to module]. */
function modulePairs(): [string, string][] {
  const pairs: [string, string][] = [];
  for (const file of codeFiles()) {
    if (!file.module) continue;
    for (const { target } of file.imports) {
      const other = target && moduleOf(target);
      if (other && other !== file.module) pairs.push([file.module, other]);
    }
  }
  return pairs;
}

describe('Between modules (docs/kien-truc-backend.md, section 6)', () => {
  it('every module has a layer', () => {
    expect(Object.keys(LAYERS).sort()).toEqual(moduleNames());
  });

  it('another module is reached only through its <module>.api.ts', () => {
    const found: string[] = [];
    for (const file of codeFiles()) {
      if (!file.module) continue;
      for (const { target } of file.imports) {
        const other = target && moduleOf(target);
        if (target && other && other !== file.module && target !== apiOf(other))
          found.push(`${file.path} -> ${target}`);
      }
    }
    expect(found, 'cross-module: Import from ../<module>/<module>.api.js; export what you need there if it is missing. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('a module imports modules of its own layer or below', () => {
    const found = modulePairs()
      .filter(([from, to]) => LAYERS[from] < LAYERS[to])
      .map(([from, to]) => `${from} -> ${to}`);
    expect(found, 'layer: The lower module declares a hook the upper one registers, or sends an event after commit. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('modules do not depend on each other in a circle', () => {
    expect(edgesOnCycles(graph(modulePairs())), 'module-cycle: Move what both need to the lower module, or use a hook (section 6.2). See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('core, common and config know nothing of the modules', () => {
    const found: string[] = [];
    for (const file of codeFiles()) {
      if (!/^(core|common|config)\//.test(file.path)) continue;
      for (const { target } of file.imports)
        if (target?.startsWith('modules/')) found.push(`${file.path} -> ${target}`);
    }
    expect(found, 'infrastructure-imports-module: Business belongs in a module (N9). See docs/kien-truc-backend.md.').toEqual([]);
  });
});

describe('Between files (sections 4 and 5)', () => {
  it('files do not import each other in a circle', () => {
    const pairs: [string, string][] = [];
    const code = new Set(codeFiles().map((file) => file.path));
    for (const file of codeFiles())
      for (const { target, typeOnly } of file.imports)
        if (target && !typeOnly && code.has(target)) pairs.push([file.path, target]);
    expect(edgesOnCycles(graph(pairs)), 'file-cycle: One of the two holds what belongs in a third file. See docs/kien-truc-backend.md.').toEqual([]);
  });

  it('a file imports only what its kind allows', () => {
    const found: string[] = [];
    for (const file of codeFiles()) {
      if (!file.module || !file.kind) continue;
      const banned = FORBIDDEN_KIND_IMPORTS[file.kind] ?? [];
      const pure = PURE_KINDS.includes(file.kind);
      for (const { spec, target, typeOnly } of file.imports) {
        const framework = spec.startsWith('@nestjs/') || spec === 'typeorm';
        const targetKind = target && kindOf(target.split('/').pop()!);
        const broken =
          (targetKind !== undefined && banned.includes(targetKind)) ||
          (pure && !typeOnly && (framework || target?.startsWith('core/'))) ||
          (file.kind === 'controller' &&
            !typeOnly &&
            (spec === 'typeorm' || target?.startsWith('core/tenancy/')));
        if (broken) found.push(`${file.path} -> ${target ?? spec}`);
      }
    }
    expect(found, 'kind-import: See the column "may import" of section 4. See docs/kien-truc-backend.md.').toEqual([]);
  });
});
