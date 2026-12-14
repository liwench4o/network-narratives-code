import { expect, it } from 'vitest';
import { resolveDefinition } from '../src/tour/registry';
import { sourceSession } from '../src/tour/resolve-page';
import { defaultTerminology, formatCaption } from '../src/tour/terminology';

const terms = { ...defaultTerminology, network: 'dataset', node: 'city', link: 'flow' };

function timeline(directed = false) {
    const nodes = ['Linköping', 'Network Rail', 'NODE'].map((name, _nid) => ({ id: String(_nid), name, _nid }));
    const edges = [
        { id: 'ab', origin: '0', dest: '1', weight: 1 },
        { id: 'bc', origin: '1', dest: '2', weight: 1 },
    ];
    const graph = {
        directed,
        timeArrays: { unixTime: [1, 2, 3], links: [['ab'], [], ['ab', 'bc']] },
        nodeArrays: { id: ['0', '1', '2'], label: nodes.map((row) => row.name) },
        linkArrays: { id: ['ab', 'bc'], source: ['0', '1'], target: ['1', '2'] },
    };
    const view = sourceSession(nodes, edges, directed, directed ? 'events' : 'flow', graph).view({
        kind: 'history',
        types: [],
    });
    return (name: string) => resolveDefinition('temporal-' + name)!.evaluate(view);
}

it('formats temporal counts and activity without changing the cached default caption', () => {
    const page = timeline();
    const overview = page('node-link-number');
    expect(formatCaption(overview, terms)).toBe(
        'This dataset contains 3 cities and 2 flows. A city is active in a period if it has at least one flow.',
    );
    expect(page('node-link-number')).toBe(overview);
    expect(overview.caption).toContain('This network contains 3 nodes and 2 links.');
    expect(formatCaption(page('node-link-first'), terms)).toContain(
        '1 flow involved 2 active cities. This flow accounts for 50.0% of all recorded flows.',
    );
    expect(formatCaption(page('node-link-second'), terms)).toContain('no flows and no active cities.');
    expect(formatCaption(page('connected-node-trend'), terms)).toContain('The number of active cities fell');
});

it('preserves node labels even when a ranking also contains a custom term', () => {
    const page = timeline();
    expect(formatCaption(page('most-connected-node-top-three'), terms)).toBe(
        'Network Rail, Linköping and NODE rank in the top 3 by total degree. Each flow adds 1 to the degree at each end.',
    );
    expect(formatCaption(page('most-connected-node-first'), terms)).toContain('Linköping and Network Rail tied');
});

it('preserves event units and applies terminology in all temporal density fragments', () => {
    const page = timeline(true);
    expect(formatCaption(page('node-link-number'), terms)).toContain('3 cities and 2 recorded events');
    expect(formatCaption(page('node-link-first'), terms)).toContain('1 event involved 2 active cities.');
    expect(formatCaption(page('network-density-trend'), terms)).toMatch(
        /100.00 events per 100 pairs of active cities.*fewer than two active cities.*66.67 events per 100 pairs of active cities/,
    );
    expect(formatCaption(page('most-dense-period'), terms)).toContain('100.00 events per 100 pairs of active cities');
});
