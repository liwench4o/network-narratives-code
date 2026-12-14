import { expect, it } from 'vitest';
import { describeFollowPathSlide } from '../src/path-captions';
import type { LinkItem } from '../src/interfaces';
import { routeCaption, routeFocus, routeHighlights } from '../src/tour/route-focus';
import { routeLegend } from '../src/tour/legend';
import { routes } from '../src/tour/route-page';
import { createTourSession } from '../src/tour/session';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../src/vistorian/dataset';
import { marieNetwork } from './helpers/marie-data';

const nodes = ['a', 'b', 'c', 'x'].map((id, _nid) => ({ id, name: id.toUpperCase(), _nid }));
const ids = ['a', 'b', 'c'];
const links: LinkItem[] = [
    { origin: 'a', dest: 'x', weight: 20 },
    { origin: 'a', dest: 'b', weight: 5, type: 'shown' },
    { origin: 'b', dest: 'c', weight: 4, type: 'shown' },
    { origin: 'b', dest: 'x', weight: 8, type: 'shown' },
    { origin: 'x', dest: 'b', weight: 9, type: 'shown' },
    { origin: 'b', dest: 'x', weight: 4, type: 'shown' },
    { origin: 'b', dest: 'b', weight: 1, type: 'shown' },
];

it('guides directed drafts through Marie’s outgoing links and distinguishes a dead start from a final stop', () => {
    const data = toVistorianDataSet(marieNetwork());
    const view = createTourSession(convertVistorianNodeData(data), convertVistorianLinkData(data), true).view({
        kind: 'visible',
        types: [],
    });
    const draft = (...ids: string[]) => routes.resolve('path-node-count', view, { ids, editing: true });
    expect(draft().caption).toMatch(/outgoing link/i);
    const start = draft('2');
    expect(start.caption).toMatch(/Marie Boucher.*outgoing link/i);
    expect(start.caption).toMatch(/50 highlighted/);
    expect(start.scene.route?.candidateIds).toHaveLength(50);
    expect(draft('1').caption).toMatch(/no outgoing.*undo/i);
    expect(draft('1').caption).not.toMatch(/finish/i);
    const end = draft('2', '0', '1');
    expect(end.caption).toContain('Marie Boucher → Hubert Antheaume → Jacques Yvon, sr des Landes');
    expect(end.caption).toMatch(/no outgoing.*finish path.*undo/i);
    expect(end.scene.route?.candidateIds).toEqual([]);
});

it('allows an undirected draft to traverse an incoming link without directional instructions', () => {
    const view = createTourSession(nodes, links, false).view({ kind: 'visible', types: [] });
    const start = routes.resolve('path-node-count', view, { ids: ['c'], editing: true });
    expect(start.caption).not.toMatch(/outgoing/i);
    expect(start.scene.route?.candidateIds).toEqual(['b']);
});

it('does not narrate a later leg of a broken path as a valid next step', () => {
    const broken = links.slice(2);
    const view = createTourSession(nodes, broken, true).view({ kind: 'visible', types: [] });
    expect(routeHighlights('path-node-b-next-link', view, ids)).toEqual([]);
    expect(routeFocus('path-node-b-next-link', view, ids).linkIds).toEqual([]);
    expect(describeFollowPathSlide('path-node-1-next-link', nodes, broken, ids, true)).toBe(
        'Select consecutive nodes connected by links to define a path.',
    );
});

it('counts one outside neighbor but highlights all three visible source events and keeps the route in context', () => {
    const view = createTourSession(nodes, links, true).view({ kind: 'visible', types: ['shown'] });
    const page = 'path-node-b-outside-neighbors';
    const highlights = routeHighlights(page, view, ids);
    const focus = routeFocus(page, view, ids, highlights);
    expect(routeCaption(page, view, { ids })).toBe('B has 1 neighbor outside this path.');
    expect(highlights.map((h) => h.role)).toEqual(['outside-neighbors', 'current']);
    expect(highlights[0].links).toEqual(links.slice(3, 6));
    expect(focus.emphasizedLinkIds).toEqual(['b->x#3', 'x->b#4', 'b->x#5']);
    expect(focus.linkOpacities).toEqual({ 'a->b#1': 0.45, 'b->c#2': 0.45, 'b->x#3': 1, 'x->b#4': 1, 'b->x#5': 1 });
    expect(
        routeLegend('follow-a-path', page, { kind: 'path', nodeIds: ids }, view, focus).map((e) => e.label),
    ).toContain('Outside neighbors');
    expect(routeCaption('path-node-b-degree', view, { ids })).toContain('degree across the network is 7.');
    expect(routeFocus('path-node-b-degree', view, ids).emphasizedLinkIds).toHaveLength(6);
});
