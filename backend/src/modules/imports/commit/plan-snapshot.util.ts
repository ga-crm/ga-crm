import type { Planned } from '../planning/import-plan.types.js';

/**
 * A plan as JSON text and back, unchanged: Dates, Maps and Sets keep their type (plain JSON would
 * turn them into strings and empty objects). The checkpoint of a batched write keeps the plan of
 * the first attempt this way, so a retry writes exactly what was confirmed instead of planning
 * again over the batches already written.
 */
export function snapshotOf(planned: Planned): string {
  return JSON.stringify(planned, function (this: unknown, key, value) {
    // `value` has been through toJSON already; the holder still has the Date itself
    const raw = (this as Record<string, unknown>)[key];
    if (raw instanceof Date)
      return { $date: Number.isNaN(raw.getTime()) ? null : raw.toISOString() };
    if (value instanceof Map) return { $map: [...value.entries()] };
    if (value instanceof Set) return { $set: [...value] };
    return value as unknown;
  });
}

export function plannedOf(snapshot: string): Planned {
  return JSON.parse(snapshot, (_, value: unknown) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
      return value;
    const keys = Object.keys(value);
    if (keys.length !== 1) return value;
    const tagged = value as Record<string, unknown>;
    if (keys[0] === '$date')
      return tagged.$date === null
        ? new Date(Number.NaN)
        : new Date(tagged.$date as string);
    if (keys[0] === '$map') return new Map(tagged.$map as [unknown, unknown][]);
    if (keys[0] === '$set') return new Set(tagged.$set as unknown[]);
    return value;
  }) as Planned;
}
