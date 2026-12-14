import type { GraphView } from './graph-view';

export interface Observation {
    readonly id: string;
    readonly weight: number;
}

interface Sample {
    readonly total: number;
    readonly mean?: number;
    readonly rows: readonly Observation[];
    readonly edgeIds: readonly string[];
    ascending?: readonly Observation[];
    descending?: readonly Observation[];
}

// Full views and stable adjacency or region buckets have the same observation rules.
const subsets = new WeakMap<GraphView, WeakMap<object, Sample>>();

export function observations(view: GraphView, ids?: readonly string[]): Sample {
    let cache = subsets.get(view);
    if (!cache) subsets.set(view, (cache = new WeakMap()));
    const key = ids ?? view;
    const previous = cache.get(key);
    if (previous) return previous;
    const rows: Observation[] = [];
    let total = 0;
    for (const id of ids ?? view.edgeById.keys()) {
        const weight = view.weight(id);
        if (weight === undefined) continue;
        rows.push({ id, weight });
        total += weight;
    }
    let edgeIds = ids?.length === rows.length ? ids : undefined;
    const result = {
        total,
        mean: rows.length ? total / rows.length : undefined,
        rows,
        get edgeIds() {
            return (edgeIds ??= rows.map((row) => row.id));
        },
    };
    cache.set(key, result);
    return result;
}

/** A node with no events has a structural zero. Unmeasured events alone supply no value. */
export function measuredOrEmpty(view: GraphView, ids: readonly string[]) {
    return !ids.length || observations(view, ids).rows.length > 0;
}

/** Sum signed contributions directly. A self-loop cancels before it can mask a small real transfer. */
export function netWeight(view: GraphView, node: string) {
    let sum = 0;
    let correction = 0;
    let magnitude = 0;
    for (const { id, weight } of observations(view, view.incident(node)).rows) {
        const edge = view.edgeById.get(id)!;
        if (edge.origin === edge.dest) continue;
        const term = edge.dest === node ? weight : -weight;
        const next = sum + term;
        correction += Math.abs(sum) >= Math.abs(term) ? sum - next + term : term - next + sum;
        magnitude += Math.abs(term);
        sum = next;
    }
    // Neumaier summation reduces accumulation error. The remaining precision is relative to the inputs.
    const value = sum + correction;
    return Math.abs(value) <= Number.EPSILON * magnitude ? 0 : value;
}
