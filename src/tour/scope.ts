import type { LinkItem } from '../interfaces';

export type Scope =
    | { kind: 'visible'; types: readonly string[]; range?: readonly [number, number] }
    | { kind: 'history'; types: readonly string[] };

/** A reversed brush or reordered type checkboxes still identify the same graph. */
export function normalizeScope(scope: Scope): Scope {
    const types = [...new Set(scope.types)].sort();
    if (scope.kind === 'history') return { kind: 'history', types };
    const { range } = scope;
    return {
        kind: 'visible',
        types,
        range: range && [Math.min(...range), Math.max(...range)],
    };
}

/** Test the type and inclusive date window together. Undated events remain visible. */
export function scopedEdges(edges: LinkItem[], scope: Scope): LinkItem[] {
    const range = scope.kind === 'visible' ? scope.range : undefined;
    const start = range && Math.min(...range);
    const end = range && Math.max(...range);
    if (!scope.types.length && !range) return edges;
    const types = scope.types.length ? new Set(scope.types) : undefined;
    const filtered = edges.filter((edge) => {
        if (types && !types.has(edge.type ?? '')) return false;
        if (start === undefined || end === undefined) return true;
        const date = edge.time;
        if (!(date instanceof Date)) return true;
        const time = date.getTime();
        return !Number.isFinite(time) || (time >= start && time <= end);
    });
    return filtered.length === edges.length ? edges : filtered;
}
