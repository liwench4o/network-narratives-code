import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import TourFocusLegend from '../src/components/TourFocusLegend';
import type { Terminology } from '../src/interfaces';
import { resolveDefinition } from '../src/tour/registry';
import { standaloneView } from '../src/tour/resolve-page';
import type { LegendItem } from '../src/tour/scene';

const terms: Terminology = { network: 'dataset', subgraph: 'region', node: 'city', link: 'flow', weight: 'cost' };
const nodes = ['Network Rail', 'Link Station', 'Node'].map((name, _nid) => ({ id: String(_nid), name, _nid }));
const links = [
    { origin: '0', dest: '1', weight: 1 },
    { origin: '1', dest: '2', weight: 3 },
];
const view = standaloneView(nodes, links, true);
const render = (entries: readonly LegendItem[], terminology?: Terminology) =>
    renderToStaticMarkup(React.createElement(TourFocusLegend, { entries, terminology }));

it('formats system labels in text and titles without changing the original scene or pair names', () => {
    const entries = resolveDefinition('node-a-degree')!.evaluate(view, { ids: ['0', '1'] }).scene.legend!;
    const markup = render(entries, terms);
    expect(markup).toContain('title="Flows of A"');
    expect(markup).toContain('>Flows of A<');
    expect(markup).toContain('Other dataset elements');
    expect(markup).toContain('A · Network Rail');
    expect(markup).toContain('B · Link Station');
    expect(render(entries)).toContain('Links of A');
    expect(entries.map(({ label }) => label)).toEqual([
        'A · Network Rail',
        'B · Link Station',
        'Links of A',
        'Neighbors of A',
        'Other network elements',
    ]);
    expect(JSON.parse(JSON.stringify(entries))).toEqual(
        entries.map(({ label, color, line }) => (line ? { label, color, line } : { label, color })),
    );
});

it('keeps a stop name identical to a noun intact and uses customized text for route and group concepts', () => {
    const ids = ['0', '1', '2'];
    const route = resolveDefinition('path-node-2-degree')!.evaluate(view, { ids });
    const markup = render(route.scene.legend!, terms);
    expect(markup).toContain('Current city · Node');
    expect(markup).toContain('Adjacent flows');
    const groups = { a: ['0'], b: ['1', '2'] };
    const comparison = resolveDefinition('number-of-nodes-a')!.evaluate(view, { ids: [], groups });
    expect(render(comparison.scene.legend!, terms)).toContain('Region A');
    const path = resolveDefinition('shortest-path-minimum-weight')!.evaluate(view, { ids: ['0', '2'] });
    expect(render(path.scene.legend!, terms)).toContain('Minimum-cost flow');
});
