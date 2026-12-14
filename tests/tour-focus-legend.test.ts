import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TourFocusLegend from '../src/components/TourFocusLegend';
import type { TourSelection } from '../src/interfaces';
import { pageRequest } from '../src/tour/request';
import { createTourSession } from '../src/tour/session';

const nodes = ['Amsterdam', 'Rotterdam', 'Delft', 'Leiden'].map((name, index) => ({
    id: String(index),
    name,
    _nid: index,
}));
const pair: TourSelection = { kind: 'two-nodes', nodeIds: ['0', '1'] };
const route: TourSelection = { kind: 'path', nodeIds: ['0', '1', '2'] };

const links = [
    { origin: '0', dest: '0', weight: 1 },
    { origin: '0', dest: '2', weight: 1 },
    { origin: '1', dest: '2', weight: 1 },
    { origin: '0', dest: '1', weight: 2 },
    { origin: '0', dest: '3', weight: 2 },
    { origin: '3', dest: '1', weight: 1 },
];

function render(tour: string, slide: string, selection: TourSelection, edges = links, directed = false) {
    const session = createTourSession(nodes, edges, directed);
    const page = pageRequest(
        slide,
        session,
        { kind: 'visible', types: [] },
        {
            tourName: tour,
            ids: selection.kind === 'two-subgraphs' ? [] : selection.nodeIds,
            groups: selection.kind === 'two-subgraphs' ? selection.groups : undefined,
        },
    )?.evaluate();
    const entries = page?.scene.legend ?? [];
    return renderToStaticMarkup(React.createElement(TourFocusLegend, { entries }));
}

describe('slide color key', () => {
    it('keeps the selected names visible across comparison slides and explains direction relative to the active node', () => {
        const balance = render('two-nodes-comparison', 'node-a-in-out-balance', pair);
        expect(balance).toContain('A · Amsterdam');
        expect(balance).toContain('B · Rotterdam');
        expect(balance).toContain('Into A');
        expect(balance).toContain('Self-loop');
        expect(balance).toContain('Other network elements');
        const common = render('two-nodes-comparison', 'common-neighbors', pair);
        expect(common).toContain('Common neighbors');
        expect(common).not.toContain('Into A');
    });

    it('explains cross-group edges only on the pages that show them', () => {
        const selection: TourSelection = { kind: 'two-subgraphs', groups: { a: ['0'], b: ['1'] } };
        expect(render('two-subgraphs-comparison', 'inter-subgraph-strongest-link', selection)).toContain(
            'Between groups',
        );
        expect(render('two-subgraphs-comparison', 'number-of-nodes-a', selection)).not.toContain('Between groups');
    });

    it('distinguishes alternative routes and the last step of a selected path', () => {
        expect(render('possible-paths-between-two-nodes', 'alternative-path-2', pair)).toContain('Alternative path');
        expect(render('follow-a-path', 'path-node-b-next-link', route)).toContain('Next step');
        const last = render('follow-a-path', 'path-node-2-next-link', route);
        expect(last).toContain('Current node');
        expect(last).not.toContain('Next step');
    });

    it('distinguishes direct parallel links while leaving previews without a key', () => {
        const tour = 'two-nodes-comparison';
        const parallel = [...links, { origin: '1', dest: '0', weight: 2 }];
        expect(render(tour, 'direct-connection', pair, parallel)).toContain('Direct links');
        expect(render(tour, 'direct-connection', pair, parallel, true)).toContain('>Direct link<');
        expect(render(tour, 'pair-selection', pair)).toBe('');
        expect(
            render('two-subgraphs-comparison', 'subgraph-selection', {
                kind: 'two-subgraphs',
                groups: { a: ['0'], b: [] },
            }),
        ).toBe('');
    });

    it('leaves older tours and inactive slides without a tour key', () => {
        expect(render('network-overview', 'node-number', pair)).toBe('');
        expect(render('two-nodes-comparison', '', pair)).toBe('');
    });

    it('hides the key on legacy extensions or slides requiring a different selection', () => {
        expect(render('two-nodes-comparison', 'node-number', pair)).toBe('');
        expect(render('follow-a-path', 'most-connected-node', route)).toBe('');
        expect(render('possible-paths-between-two-nodes', 'number-of-nodes-a', pair)).toBe('');
    });
});

it('omits absent path and pair evidence and updates the current stop after a truncation', () => {
    const links = [{ origin: '1', dest: '0', weight: 3 }];
    const legend = (slide: string, selection: TourSelection, directed = true) =>
        render(selection.kind === 'path' ? 'follow-a-path' : 'two-nodes-comparison', slide, selection, links, directed);
    expect(legend('direct-connection', pair)).not.toContain('Direct link');
    expect(legend('direct-connection', pair, false)).toContain('Direct link');
    expect(legend('common-neighbors', pair)).not.toContain('Common neighbors');
    const shortened: TourSelection = { kind: 'path', nodeIds: ['1', '0'] };
    expect(legend('path-node-b-degree', shortened)).toContain('Amsterdam');
    expect(legend('path-node-b-outside-neighbors', shortened)).not.toContain('Outside neighbors');
    expect(legend('path-node-2-degree', shortened)).not.toContain('Current node');
});
