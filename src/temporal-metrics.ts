/**
 * Pure summaries for Vistorian dynamic graphs.
 *
 * Vistorian stores temporal information in parallel arrays: `timeArrays.links`
 * contains link ids present at each timestamp and `linkArrays` contains the
 * endpoints for each id.  Keeping the calculations here means that text,
 * highlighting, and tests use exactly the same period boundaries.
 */
import type { LinkItem } from './interfaces';
import { pairRatio } from './tour/density';

export interface TemporalPeriod {
    index: number;
    startUnix: number;
    endUnix: number;
    observationCount: number;
    nodeCount: number;
    inactiveNodeIds: readonly string[];
    linkCount: number;
    linkIds: ReadonlySet<string>;
    density: number;
    mostCentralNodeId: string | undefined;
    mostCentralNodeIds: string[];
    highestDegree: number;
}

export type TemporalTrend = 'increases' | 'decreases' | 'remains stable' | 'alternates';

export interface TemporalSummary {
    startDate: Date;
    endDate: Date;
    unit: 'day' | 'week' | 'month' | 'year';
    duration: number;
    totalNodeCount: number;
    totalLinkCount: number;
    linkIds: ReadonlySet<string>;
    isEventNetwork: boolean;
    hasTimeOfDay: boolean;
    /** Number of links at the first recorded timestamp. */
    initialLinkCount: number;
    initialInactiveNodeIds: readonly string[];
    topConnectedNodeIds: string[];
    additionalTiedNodeCount: number;
    periods: TemporalPeriod[];
    densityTrend: TemporalTrend;
    connectedNodeTrend: TemporalTrend;
    mostDensePeriod: number;
    leastDensePeriod: number;
}

export interface TemporalGraphLike {
    directed?: boolean;
    timeArrays?: {
        momentTime?: Date[];
        unixTime?: number[];
        links?: Array<Array<number | string>>;
    };
    nodeArrays?: {
        id?: Array<number | string>;
        label?: string[];
    };
    linkArrays?: {
        id?: Array<number | string>;
        source?: Array<number | string>;
        target?: Array<number | string>;
    };
    nodes?: () => { toArray: () => Array<{ id?: () => number; label?: () => string }> };
    links?: () => { toArray: () => unknown[] };
}

interface TemporalSnapshot {
    unix: number[];
    linksByTime: number[][];
    observed: ReadonlySet<number>;
    source: Array<number | string>;
    target: Array<number | string>;
    nodeIds: string[];
}

function observationTime(unix: number | undefined, moment: Date | undefined): number | undefined {
    if (unix !== undefined && Number.isFinite(unix)) return unix;
    if (moment instanceof Date && Number.isFinite(moment.getTime())) return moment.getTime();
    return undefined;
}

function endpointId(value: unknown): string | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    return String(value);
}

function readSnapshot(graph: TemporalGraphLike): TemporalSnapshot {
    const timeArrays = graph.timeArrays || {};
    const rawUnix = timeArrays.unixTime || [];
    const rawMoments = timeArrays.momentTime || [];
    const rawLinks = timeArrays.links || [];
    const timeRows = Math.max(rawUnix.length, rawMoments.length);
    const linkArrayIds = graph.linkArrays?.id || [];
    const externalToInternal = new Map<string, number>();
    linkArrayIds.forEach((id, index) => externalToInternal.set(String(id), index));
    const source = graph.linkArrays?.source || [];
    const target = graph.linkArrays?.target || [];
    const resolveLinkId = (id: number | string): number | undefined => {
        const mapped = externalToInternal.get(String(id));
        if (mapped !== undefined) return mapped;
        const numeric = Number(id);
        const normalizedMapped = Number.isFinite(numeric) ? externalToInternal.get(String(numeric)) : undefined;
        if (normalizedMapped !== undefined) return normalizedMapped;
        return Number.isInteger(numeric) && numeric >= 0 && numeric < source.length ? numeric : undefined;
    };
    // Resolve aliases against the original link table before dropping events.
    // Keep the date and its presence row together through filtering and partitioning.
    const byTime = new Map<number, Set<number>>();
    for (let index = 0; index < timeRows; index++) {
        const time = observationTime(rawUnix[index], rawMoments[index]);
        if (time === undefined) continue;
        const ids = byTime.get(time) ?? new Set<number>();
        for (const value of rawLinks[index] ?? []) {
            const id = resolveLinkId(value);
            if (id !== undefined) ids.add(id);
        }
        byTime.set(time, ids);
    }
    const unix = [...byTime.keys()].sort((a, b) => a - b);
    const observed = new Set<number>();
    const linksByTime = unix.map((time) => {
        const ids = byTime.get(time)!;
        for (const id of ids) observed.add(id);
        return [...ids];
    });

    let nodeIds = (graph.nodeArrays?.id || []).map(String);
    if (!nodeIds.length) {
        const inferred = new Set<string>();
        source.forEach((id) => inferred.add(String(id)));
        target.forEach((id) => inferred.add(String(id)));
        nodeIds = Array.from(inferred);
    }

    return { unix, linksByTime, observed, source, target, nodeIds };
}

function periodLinkIds(snapshot: TemporalSnapshot, startIndex: number, endIndex: number): number[] {
    const links = new Set<number>();
    for (let index = startIndex; index <= endIndex; index++) {
        for (const id of snapshot.linksByTime[index]) links.add(id);
    }
    return [...links];
}

/** Each distinct ID contributes one degree at each end, including both ends of a loop. */
function activeDegrees(snapshot: TemporalSnapshot, linkIds: number[]): Map<string, number> {
    const degrees = new Map<string, number>();
    for (const linkId of linkIds) {
        const source = endpointId(snapshot.source[linkId]);
        const target = endpointId(snapshot.target[linkId]);
        if (source !== undefined) degrees.set(source, (degrees.get(source) || 0) + 1);
        if (target !== undefined) degrees.set(target, (degrees.get(target) || 0) + 1);
    }
    return degrees;
}

function rankActiveNodes(degrees: Map<string, number>): [string, number][] {
    return Array.from(degrees.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The n(n-1)/2 denominator represents density only for a simple undirected network. */
function hasRepeatedPairsOrLoops(snapshot: TemporalSnapshot, linkIds: number[]): boolean {
    const pairs = new Set<string>();
    return linkIds.some((id) => {
        const source = endpointId(snapshot.source[id]);
        const target = endpointId(snapshot.target[id]);
        if (source === undefined || target === undefined) return false;
        const pair = JSON.stringify(source < target ? [source, target] : [target, source]);
        if (source === target || pairs.has(pair)) return true;
        pairs.add(pair);
        return false;
    });
}

function trend(values: number[]): TemporalTrend {
    if (values.length < 2) return 'remains stable';
    const increasing = values.every((value, index) => index === 0 || value >= values[index - 1]);
    const decreasing = values.every((value, index) => index === 0 || value <= values[index - 1]);
    const stable = values.every((value) => value === values[0]);
    if (stable) return 'remains stable';
    if (increasing) return 'increases';
    if (decreasing) return 'decreases';
    return 'alternates';
}

function inferUnit(durationDays: number): TemporalSummary['unit'] {
    if (durationDays >= 365) return 'year';
    if (durationDays >= 30) return 'month';
    if (durationDays >= 7) return 'week';
    return 'day';
}

/** Split the distinct observation times into up to three consecutive periods. */
export function summarizeTemporalGraph(graph: TemporalGraphLike): TemporalSummary {
    return summarizeSnapshot(graph, readSnapshot(graph));
}

function summarizeSnapshot(graph: TemporalGraphLike, snapshot: TemporalSnapshot): TemporalSummary {
    const startUnix = snapshot.unix[0] ?? NaN;
    const endUnix = snapshot.unix[snapshot.unix.length - 1] ?? startUnix;
    const times = snapshot.unix.length;
    const allLinkIds = [...snapshot.observed];
    const externalIds = (ids: number[]) => new Set(ids.map((id) => String(graph.linkArrays?.id?.[id] ?? id)));
    const periods: TemporalPeriod[] = [];

    const periodCount = Math.min(3, times);
    for (let index = 0; index < periodCount; index += 1) {
        const startIndex = Math.floor((index * times) / periodCount);
        const endIndex = Math.max(startIndex, Math.floor(((index + 1) * times) / periodCount) - 1);
        const periodLinks = periodLinkIds(snapshot, startIndex, endIndex);
        const degrees = activeDegrees(snapshot, periodLinks);
        const ranked = rankActiveNodes(degrees);
        const highestDegree = ranked[0]?.[1] ?? 0;
        const mostCentralNodeIds = ranked.filter(([, degree]) => degree === highestDegree).map(([id]) => id);
        periods.push({
            index,
            startUnix: snapshot.unix[startIndex] ?? startUnix,
            endUnix: snapshot.unix[endIndex] ?? endUnix,
            observationCount: endIndex - startIndex + 1,
            nodeCount: ranked.length,
            inactiveNodeIds: snapshot.nodeIds.filter((id) => !degrees.has(id)),
            linkCount: periodLinks.length,
            linkIds: externalIds(periodLinks),
            density: pairRatio(ranked.length, periodLinks.length, false),
            mostCentralNodeId: mostCentralNodeIds[0],
            mostCentralNodeIds,
            highestDegree,
        });
    }

    const initialLinks = snapshot.linksByTime[0] || [];
    const initialDegrees = activeDegrees(snapshot, initialLinks);
    const ranked = rankActiveNodes(activeDegrees(snapshot, allLinkIds));
    const topConnectedNodeIds = ranked.slice(0, 3).map(([id]) => id);
    const additionalTiedNodeCount = ranked.slice(3).filter(([, degree]) => degree === ranked[2][1]).length;
    // Retain the legacy zero density for fewer than two active nodes, but
    // exclude those periods from comparisons where no node pair exists.
    const comparable = periods.filter((period) => period.nodeCount >= 2);
    const first = comparable[0]?.index ?? 0;
    const densest = comparable.reduce(
        (best, period) => (period.density > periods[best].density ? period.index : best),
        first,
    );
    const leastDense = comparable.reduce(
        (best, period) => (period.density < periods[best].density ? period.index : best),
        first,
    );
    const durationDays = times ? Math.max(0, (endUnix - startUnix) / (1000 * 60 * 60 * 24)) : 0;

    return {
        startDate: new Date(startUnix),
        endDate: new Date(endUnix),
        unit: inferUnit(durationDays),
        duration: durationDays,
        totalNodeCount: snapshot.nodeIds.length,
        totalLinkCount: allLinkIds.length,
        linkIds: externalIds(allLinkIds),
        isEventNetwork: graph.directed === true || hasRepeatedPairsOrLoops(snapshot, allLinkIds),
        hasTimeOfDay: snapshot.unix.some((value) => value % 86_400_000 !== 0),
        initialLinkCount: initialLinks.length,
        initialInactiveNodeIds: snapshot.nodeIds.filter((id) => !initialDegrees.has(id)),
        topConnectedNodeIds,
        additionalTiedNodeCount,
        periods,
        densityTrend: trend(periods.map((period) => period.density)),
        connectedNodeTrend: trend(periods.map((period) => period.nodeCount)),
        mostDensePeriod: densest,
        leastDensePeriod: leastDense,
    };
}

interface HistoryCache {
    snapshot: TemporalSnapshot;
    labelRows?: Map<string, number>;
    full?: TemporalSummary;
    filtered?: {
        edges: readonly LinkItem[];
        key: string;
        summary: TemporalSummary;
        links: LinkItem[];
    };
}

const histories = new WeakMap<TemporalGraphLike, HistoryCache>();

/** The import graph is immutable. Resolve aliases and merge dates once, before any type filtering. */
function historyCache(graph: TemporalGraphLike): HistoryCache {
    let entry = histories.get(graph);
    if (!entry) histories.set(graph, (entry = { snapshot: readSnapshot(graph) }));
    return entry;
}

export function getTemporalSummary(graph: TemporalGraphLike): TemporalSummary {
    const entry = historyCache(graph);
    return (entry.full ??= summarizeSnapshot(graph, entry.snapshot));
}

/** Keep the current rows and their summary together. Only observed dates participate in a filtered history. */
export function historyScope(graph: TemporalGraphLike, types: readonly string[], edges: readonly LinkItem[]) {
    const entry = historyCache(graph);
    const { snapshot, filtered } = entry;
    const included = new Set(types);
    const key = JSON.stringify([...included].sort());
    if (filtered?.edges === edges && filtered.key === key) return filtered;

    const selected = new Set<number>();
    const links = edges.filter((edge, index) => {
        const row = edge._lid ?? index;
        if (!snapshot.observed.has(row) || (included.size && !included.has(edge.type ?? ''))) return false;
        if (included.size) selected.add(row);
        return true;
    });
    let summary: TemporalSummary;
    if (!included.size) {
        // Full history preserves explicit empty time slots and dates from the original import.
        summary = getTemporalSummary(graph);
    } else {
        const unix: number[] = [];
        const linksByTime: number[][] = [];
        snapshot.linksByTime.forEach((ids, index) => {
            const active = ids.filter((id) => selected.has(id));
            if (!active.length) return;
            unix.push(snapshot.unix[index]);
            linksByTime.push(active);
        });
        summary = summarizeSnapshot(graph, { ...snapshot, unix, linksByTime, observed: selected });
    }
    return (entry.filtered = { edges, key, links, summary });
}

export function historyFor(graph: TemporalGraphLike, types: readonly string[], edges: readonly LinkItem[]) {
    return types.length ? historyScope(graph, types, edges).summary : getTemporalSummary(graph);
}

/**
 * DynamicGraph creates a single Unix-epoch time step for static data when no
 * time column was supplied. Treat that sentinel as non-temporal, while still
 * allowing a real one-point timeline with a non-epoch timestamp.
 */
export function hasTemporalData(graph: TemporalGraphLike): boolean {
    const unix = graph.timeArrays?.unixTime || [];
    const moments = graph.timeArrays?.momentTime || [];
    for (let index = 0; index < Math.max(unix.length, moments.length); index++) {
        const time = observationTime(unix[index], moments[index]);
        if (time !== undefined && time !== 0) return true;
    }
    return false;
}

export function getTemporalNodeLabel(graph: TemporalGraphLike, nodeId: string): string {
    const numericId = Number(nodeId);
    const labels = graph.nodeArrays?.label || [];
    const graphIds = graph.nodeArrays?.id || [];
    const entry = histories.get(graph);
    if (entry && !entry.labelRows && graphIds.length) {
        const rows = new Map<string, number>();
        entry.snapshot.nodeIds.forEach((id, index) => {
            if (!rows.has(id)) rows.set(id, index);
        });
        entry.labelRows = rows;
    }
    const arrayIndex = entry?.labelRows
        ? entry.labelRows.get(nodeId) ?? -1
        : graphIds.findIndex((id) => String(id) === nodeId);
    const labelIndex = arrayIndex >= 0 ? arrayIndex : Number.isInteger(numericId) ? numericId : -1;
    if (labelIndex >= 0 && labels[labelIndex] !== undefined && labels[labelIndex] !== '') {
        return String(labels[labelIndex]);
    }
    try {
        const node = graph
            .nodes?.()
            .toArray()
            .find((candidate) => {
                const candidateId = candidate.id?.();
                return candidateId === numericId || String(candidateId) === nodeId;
            });
        const label = node?.label?.();
        if (label) return label;
    } catch {
        // A lightweight fixture may expose only arrays, which is sufficient for metrics.
    }
    return nodeId;
}
