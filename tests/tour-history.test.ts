import { expect, it, vi } from 'vitest';
import type { LinkItem } from '../src/interfaces';
import { getTemporalNodeLabel, getTemporalSummary, historyFor, type TemporalGraphLike } from '../src/temporal-metrics';
import { sourceSession } from '../src/tour/resolve-page';
import { createTourSession } from '../src/tour/session';
import { restoreVistorianEventTimes } from '../src/vistorian/temporal-filter';

function fixture() {
    const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, name: id, _nid }));
    // The event array differs from graph order. Only the second event has no import index.
    const edges: LinkItem[] = [
        { _lid: 2, id: 'mail', origin: 'c', dest: 'a', weight: 1, type: 'letter' },
        { origin: 'b', dest: 'c', weight: 2, type: 'trade' },
        { _lid: 0, id: 'other', origin: 'a', dest: 'b', weight: 1, type: 'trade' },
        { _lid: 3, id: 'never', origin: 'a', dest: 'd', weight: 1, type: 'trade' },
    ];
    // External IDs, compact array positions and numeric aliases all occur in legacy presence rows.
    const presence = vi.fn(() => [[1], [90], ['030', 30], [10], [90], [30], [10]]);
    const graph: TemporalGraphLike = {
        directed: true,
        nodeArrays: { id: nodes.map((node) => node.id) },
        linkArrays: { id: [10, 30, 90, 100], source: ['a', 'b', 'c', 'a'], target: ['b', 'c', 'a', 'd'] },
        timeArrays: {
            unixTime: [6, 1, NaN, 3, 2, 3, NaN],
            momentTime: [6, 1, 5, 3, 2, 3, NaN].map((n) => new Date(n)),
            get links() {
                return presence();
            },
        },
    };
    return { graph, nodes, edges, presence };
}

it('filters by source event before repartitioning, preserving every date of a persistent event', () => {
    const { graph, edges, presence } = fixture();
    const trade = historyFor(graph, ['trade'], edges);
    expect(trade.periods.map((period) => [period.startUnix, period.endUnix, ...period.linkIds])).toEqual([
        [3, 3, '10', '30'],
        [5, 5, '30'],
        [6, 6, '30'],
    ]);
    expect(trade.initialInactiveNodeIds).toEqual(['d']);
    expect(trade.periods[0].mostCentralNodeIds).toEqual(['b']);
    expect(trade.periods[2].inactiveNodeIds).toEqual(['a', 'd']);
    expect(historyFor(graph, ['trade', 'trade'], edges)).toBe(trade);
    expect(presence).toHaveBeenCalledTimes(1);
    const mail = historyFor(graph, ['letter'], edges);
    expect(mail.periods.map((period) => period.startUnix)).toEqual([1, 2]);
    expect(mail.linkIds).toEqual(new Set(['90']));
    expect(historyFor(graph, [], edges)).toBe(getTemporalSummary(graph));
    expect(getTemporalSummary(graph).totalLinkCount).toBe(3);
});

it('shares history across eligibility and views while keeping analysis IDs and temporal IDs distinct', () => {
    const { graph, nodes, edges, presence } = fixture();
    const session = sourceSession(nodes, edges, true, 'events', graph);
    const visible = session.view({ kind: 'visible', types: ['trade'], range: [5, 5] });
    expect(visible.history).toBeUndefined();
    expect(presence).not.toHaveBeenCalled();
    const history = session.history(['trade', 'unused']);
    const view = session.view({ kind: 'history', types: ['unused', 'trade', 'trade'] });
    expect(view.temporalGraph).toBe(graph);
    expect(view.history).toBe(history);
    expect(view.edges).toEqual([edges[1], edges[2]]);
    expect(view.edges.map(view.idOf)).toEqual(['b->c#1', 'other']);
    expect(view.edges.map(view.temporalId)).toEqual(['30', '10']);
    expect(visible.temporalId(edges[1])).toBe('30');
    expect(view.history!.linkIds).toEqual(new Set(['10', '30']));
    expect(session.view({ kind: 'visible', types: [], range: [1, 1] })).not.toBe(visible);
    expect(session.history(['unused', 'trade'])).toBe(history);
    expect(presence).toHaveBeenCalledTimes(1);
    expect(session.history(['letter'])).not.toBe(history);
    expect(session.history([])).toBe(getTemporalSummary(graph));
});

it('invalidates type history when the source rows or graph change', () => {
    const { graph, edges } = fixture();
    const first = historyFor(graph, ['trade'], edges);
    const replacement = edges.map((edge) => ({ ...edge, type: 'trade' }));
    expect(historyFor(graph, ['trade'], replacement).totalLinkCount).toBe(3);
    const later = { ...graph, timeArrays: { unixTime: [42], links: [[10]] } };
    const next = historyFor(later, ['trade'], edges);
    expect(next).not.toBe(first);
    expect(next.startDate.getTime()).toBe(42);
    expect(next.periods).toHaveLength(1);
});

it('returns no history for static data or for a type without any observed dates', () => {
    const { graph, nodes, edges } = fixture();
    const empty = historyFor(graph, ['missing'], edges);
    expect(empty.periods).toEqual([]);
    expect(empty.startDate.getTime()).toBeNaN();
    expect(empty.endDate.getTime()).toBeNaN();
    const session = createTourSession(nodes, edges, true, undefined, graph);
    expect(session.history(['missing'])).toBeUndefined();
    expect(session.view({ kind: 'history', types: ['missing'] }).edges).toEqual([]);
    for (const source of [
        undefined,
        { timeArrays: { unixTime: [0], links: [[10]] } },
        { timeArrays: { links: [[10]] } },
    ]) {
        const plain = createTourSession(nodes, edges, true, undefined, source);
        expect(plain.history([])).toBeUndefined();
        const view = plain.view({ kind: 'visible', types: [] });
        expect(view.temporalId(edges[1])).toBe('b->c#1');
    }
});

it('restores each imported ID at valid observation slots without inventing dates for missing slots', () => {
    const graph = {
        timeArrays: {
            label: ['2020-01-02 00:00:00', '2020-01-01 00:00:00'],
            momentTime: [],
            unixTime: [],
            links: [['wrong']],
        },
        linkArrays: {
            id: ['0060', 'x'],
            presence: [
                [1, 1, 0, 5],
                [1, -1],
            ],
            source: ['a', 'b'],
            target: ['b', 'c'],
        },
    };
    restoreVistorianEventTimes(graph);
    expect(graph.timeArrays.links).toEqual([['0060'], ['0060', 'x']]);
    expect(getTemporalSummary(graph).startDate.toISOString()).toBe('2020-01-01T00:00:00.000Z');
});

it('normalizes the presence table once across type changes and a return to full history', () => {
    const { graph, nodes, edges, presence } = fixture();
    const session = sourceSession(nodes, edges, true, 'events', graph);
    expect(session.history(['letter'])?.totalLinkCount).toBe(1);
    expect(session.history(['trade'])?.totalLinkCount).toBe(2);
    expect(session.history(['missing'])).toBeUndefined();
    expect(session.history([])?.totalLinkCount).toBe(3);
    expect(presence).toHaveBeenCalledTimes(1);
});

it('looks up repeated temporal labels without rescanning the imported node IDs', () => {
    const { graph } = fixture();
    let reads = 0;
    const ids = ['a', 'b', 'c', 'd'];
    Object.defineProperty(ids, 0, {
        get() {
            reads++;
            return 'a';
        },
    });
    graph.nodeArrays = { id: ids, label: ['A', 'B', 'C', 'D'] };
    getTemporalSummary(graph);
    expect(getTemporalNodeLabel(graph, 'b')).toBe('B');
    const afterFirstLabel = reads;
    expect(getTemporalNodeLabel(graph, 'd')).toBe('D');
    expect(getTemporalNodeLabel(graph, 'missing')).toBe('missing');
    expect(reads).toBe(afterFirstLabel);
});
