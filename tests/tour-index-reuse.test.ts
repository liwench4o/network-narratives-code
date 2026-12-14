import { expect, it } from 'vitest';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { betweennessDefinition, closenessDefinition } from '../src/tour/families/centrality';
import { groupFacts } from '../src/tour/families/groups';
import { observations } from '../src/tour/weight-observations';
import { createTourSession } from '../src/tour/session';
import { trackEdgeReads } from './helpers/edge-reads';

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, _nid, name: id }));
const links = [
    { id: 'ab', origin: 'a', dest: 'b', weight: 0, time: new Date(1), type: 'x' },
    { id: 'bc', origin: 'b', dest: 'c', weight: 2, time: new Date(2), type: 'x' },
    { id: 'cd', origin: 'c', dest: 'd', weight: 3, time: new Date(3), type: 'y' },
];
const all = { kind: 'visible', types: [] } as const;

it('detects types, dates and a change from a zero weight in one pass', () => {
    const { graph, reads } = trackEdgeReads(links, 0);
    expect(analyzeDatasetCapabilities({ directed: true }, nodes, graph)).toMatchObject({
        hasLinkTypes: true,
        hasTime: true,
        hasMeaningfulLinkWeights: true,
    });
    expect(reads()).toBe(1);
});

it('reads each date once for a combined type and time window and reuses the normalized scope', () => {
    let dates = 0;
    const rows = links.map((link) => ({
        ...link,
        get time() {
            dates++;
            return link.time;
        },
    }));
    const session = createTourSession(nodes, rows, true);
    const view = session.view({ ...all, types: ['x'], range: [3, 2] });
    expect(view.edges.map((e) => e.id)).toEqual(['bc']);
    expect(session.links({ ...all, types: ['x', 'x'], range: [2, 3] })).toBe(view.edges);
    expect(dates).toBeLessThanOrEqual(rows.length);
});

it('builds one centrality graph per view for both rankings', () => {
    const { graph, reads } = trackEdgeReads(links, 0);
    const session = createTourSession(nodes, graph, true);
    const view = session.view(all);
    const before = reads();
    expect(closenessDefinition(1).resolve(view).kind).toBe('ready');
    expect(betweennessDefinition(1).resolve(view).kind).toBe('ready');
    expect(reads() - before).toBeLessThanOrEqual(1);
    const part = session.view({ ...all, types: ['y'] });
    expect(closenessDefinition(3).resolve(part).kind).toBe('unavailable');
});

it('shares weights with group comparisons and never re-reads source rows for new group membership', () => {
    let weights = 0;
    const { graph, reads } = trackEdgeReads(
        links.map((row) => ({
            ...row,
            get weight() {
                weights++;
                return row.weight;
            },
        })),
        0,
    );
    const session = createTourSession(nodes, graph, true);
    const view = session.view(all);
    const before = reads();
    expect(observations(view).total).toBe(5);
    const groups = { a: ['a', 'b'], b: ['c', 'd'] };
    const facts = groupFacts(view, groups)!;
    expect(facts.weightDomain).toEqual([0, 3]);
    expect(facts.cross.totalLinkWeight).toBe(2);
    expect(groupFacts(view, { a: groups.b, b: groups.a })!.a.stats.totalLinkWeight).toBe(3);
    expect(weights).toBe(links.length);
    expect(reads()).toBe(before);
    // An equivalent filter can keep every source row but still represents a separate graph view.
    expect(groupFacts(session.view({ ...all, types: ['x', 'y'] }), { a: groups.b, b: groups.a })).not.toBe(
        groupFacts(view, { a: groups.b, b: groups.a }),
    );
});
