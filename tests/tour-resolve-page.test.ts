import { expect, it, vi } from 'vitest';
import { closenessDefinition } from '../src/tour/families/centrality';
import { registeredCaption } from './helpers/caption';
import { createRegistry, registerSlide } from '../src/tour/registry';
import { createTourSession } from '../src/tour/session';

const nodes = ['2', '10', '30'].map((id, _nid) => ({ id, _nid, name: 'Node ' + id }));
const edges = nodes.map(({ id }, i) => ({ origin: id, dest: nodes[(i + 1) % 3].id, weight: i + 1 }));

it('resolves caption and subject from a single fact without evaluating a rank for eligibility', () => {
    const def = closenessDefinition(1);
    const resolve = vi.spyOn(def, 'resolve');
    const lookup = createRegistry([registerSlide('highest-closeness-centrality', def)]);
    const entry = lookup('highest-closeness-centrality')!;
    const session = createTourSession(nodes, edges, true);
    const view = session.view({ kind: 'visible', types: [] });
    expect(entry.eligible(view)).toBe(true);
    expect(resolve).not.toHaveBeenCalled();
    const page = entry.evaluate(view);
    expect(page.caption).toContain('Node 10');
    expect(page.scene.emphasis.nodes).toEqual(['10']);
    expect(page.scene.subject).toMatchObject({ edges: ['2->10#0', '10->30#1'] });
    expect(entry.evaluate(view)).toBe(page);
    expect(resolve).toHaveBeenCalledOnce();
    const empty = session.view({ kind: 'visible', types: ['missing'] });
    expect(entry.eligible(empty)).toBe(false);
    expect(entry.evaluate(empty)).toMatchObject({
        kind: 'unavailable',
        scene: { focus: 'neutral', subject: 'overview' },
    });
});

it('shares a registered caption ranking across all three positions and follows dataset direction', () => {
    const centrality = vi.spyOn(require('ngraph.centrality'), 'closeness');
    try {
        const captions = ['', '-2', '-3'].map((suffix) =>
            registeredCaption('highest-closeness-centrality' + suffix, nodes, edges, { isVistorian: true }),
        );
        expect(captions[0]).toContain('Node 10');
        expect(captions[1]).toContain('Node 2');
        expect(captions[2]).toContain('Node 30');
        expect(captions.join(' ')).not.toContain('average weight');
        expect(centrality).toHaveBeenCalledOnce();
        const undirected = registeredCaption('highest-closeness-centrality', nodes, edges, {
            isVistorian: true,
            hasGeography: false,
            directed: false,
            selection: { kind: 'none', nodeIds: [] },
        });
        expect(undirected).toContain('1.00');
        expect(centrality).toHaveBeenCalledTimes(2);
    } finally {
        centrality.mockRestore();
    }
});
