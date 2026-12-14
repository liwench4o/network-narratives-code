import { expect, it } from 'vitest';
import { describeFollowPathSlide, describePairSlide } from '../src/path-captions';
import { resolveDefinition } from '../src/tour/registry';
import { standaloneView } from '../src/tour/resolve-page';
import { formatCaption } from '../src/tour/terminology';

const terms = { network: 'dataset', subgraph: 'region', node: 'city', link: 'flow', weight: 'cost' };
const nodes = [
    { id: 'a', name: 'Network Rail' },
    { id: 'b', name: 'Linköping' },
    { id: 'node', name: '' },
    { id: 'd', name: 'Weight' },
].map((node, _nid) => ({ ...node, _nid }));
const links = [
    { origin: 'a', dest: 'b', weight: 2 },
    { origin: 'b', dest: 'node', weight: 3 },
    { origin: 'node', dest: 'd', weight: 4 },
];
const view = standaloneView(nodes, links, true);
const groups = { a: ['a', 'b'], b: ['node', 'd'] };
const path = ['a', 'b', 'node'];

it('formats pair metrics and nested counts while keeping original names and the default caption', () => {
    const ids = ['a', 'b'];
    const direct = resolveDefinition('direct-connection')!.evaluate(view, { ids });
    expect(formatCaption(direct, terms)).toBe('A direct flow runs from Network Rail to Linköping. Its cost is 2.');
    expect(direct.caption).toBe('A direct link runs from Network Rail to Linköping. Its weight is 2.');
    expect(describePairSlide('direct-connection', nodes, links, ids, true)).toBe(direct.caption);
    const summary = resolveDefinition('shortest-path-summary')!.evaluate(view, { ids: ['a', 'node'] });
    expect(formatCaption(summary, terms)).toBe(
        'The shortest path from Network Rail to node has 3 cities and 2 flows. Its total cost is 5.',
    );
});

it('formats group names, plural counts and bridge descriptions without changing fallback IDs', () => {
    const page = (id: string) => resolveDefinition(id)!.evaluate(view, { ids: [], groups });
    expect(formatCaption(page('number-of-nodes-a'), terms)).toBe('Region A contains 2 cities.');
    expect(formatCaption(page('number-of-nodes-b'), terms)).toBe('Both regions contain 2 cities.');
    expect(formatCaption(page('inter-subgraph-strongest-link'), terms)).toBe(
        'The only flow between the regions runs from Linköping to node. Its cost is 3.',
    );
    expect(formatCaption(page('average-link-weight-comparison'), terms)).toBe(
        'The average cost of an internal flow is 2.00 in region A and 4.00 in region B.',
    );
    const events = standaloneView(nodes, links, true, undefined, 'events');
    const rate = resolveDefinition('number-of-links-a')!.evaluate(events, { ids: [], groups });
    expect(formatCaption(rate, terms)).toContain('events per 100 city pairs');
});

it('formats route details and drafts, leaving both the path and the next candidate intact', () => {
    const route = resolveDefinition('path-node-count')!;
    const complete = route.evaluate(view, { ids: path });
    expect(formatCaption(complete, terms)).toBe('The path from Network Rail to node contains 3 cities and 2 flows.');
    expect(describeFollowPathSlide('path-node-count', nodes, links, path, true)).toBe(complete.caption);
    const next = resolveDefinition('path-node-1-next-link')!.evaluate(view, { ids: path });
    expect(formatCaption(next, terms)).toBe('The next flow goes from Linköping to node. Its cost is 3.');
    const draft = route.evaluate(view, { ids: path, editing: true });
    expect(formatCaption(draft, terms)).toBe(
        'Network Rail → Linköping → node. Next, follow an outgoing flow to Weight.',
    );
    const missing = resolveDefinition('path-node-5-name')!.evaluate(view, { ids: path });
    expect(formatCaption(missing, terms)).toBe('Select more connected cities to continue this path.');
});
