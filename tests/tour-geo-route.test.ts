import { expect, it } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import type { LinkItem } from '../src/interfaces';
import { projectGeo } from '../src/tour/adapters/geo/plan';
import { resolveDefinition } from '../src/tour/registry';
import { createTourSession } from '../src/tour/session';

const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, _nid, name: id, lat: 51, lon: _nid }));
const flows: LinkItem[] = [
    { id: 'heavy', origin: 'b', dest: 'c', weight: 10 },
    { id: 'back', origin: 'd', dest: 'b', weight: 1 },
    { id: 'first', origin: 'a', dest: 'b', weight: 3 },
    { id: 'light', origin: 'b', dest: 'c', weight: 1 },
    { id: 'other', origin: 'b', dest: 'd', weight: 2 },
];
const view = createTourSession(nodes, flows, true).view({ kind: 'visible', types: [] });
const ids = ['a', 'b'];
const editor = (ids: string[], candidateIds: string[]) =>
    resolveDefinition('path-node-count')!.evaluate(view, { ids, editing: true, candidateIds });

it('uses the supplied editor candidates even when a previous non-path slide was active', () => {
    const page = editor(ids, ['c']);
    expect(page.caption).toMatch(/a → b.*next.*\bc\b/i);
    expect(page.caption).not.toMatch(/\bd\b/);
    const map = new GeoFlow({
        locations: nodes,
        flows,
        slideName: 'node-number',
        selectedLocationIds: ids,
        directed: true,
        mapDrawingControlVisible: false,
        pathModeActive: true,
        tourSelection: page.scene.selection,
        resolvedPage: page,
        onNodeSelectionChange() {},
    });
    const layers = map['getCurrentScene']().layers;
    expect(layers.at(-1)?.props.locations).toEqual(nodes.slice(0, 3));
    expect(layers.at(-1)?.props.flows).toEqual([flows[0], flows[2], flows[3]]);
    expect(layers.find((l) => l.props.id.endsWith('candidate-links-layer'))?.props.flows).toEqual([flows[0], flows[3]]);
});

it('explains an invalidated draft without advertising its former candidates', () => {
    const page = editor(['a', 'd'], ['b', 'c']);
    expect(page.kind).toBe('unavailable');
    expect(page.caption).toMatch(/undo|clear/i);
    expect(page.scene.route?.candidateIds).toEqual([]);
});

it('keeps the draft pickable at a dead end, and the entire graph pickable before the first stop', () => {
    const pick = (ids: string[]) => projectGeo(editor(ids, []).scene, view, 'interactive').layers.at(-1);
    expect(pick(ids)?.flows).toEqual([flows[2]]);
    expect(pick([])?.flows).toEqual(flows);
});

it('keeps draft order for selection while drawing rows in their original dataset order', () => {
    const draft = editor(['d', 'b'], ['c']);
    const layers = projectGeo(draft.scene, view, 'interactive').layers;
    const selected = layers.find((layer) => layer.id.endsWith('path-build-selected-layer'));
    expect(selected?.locations).toEqual([nodes[1], nodes[3]]);
    expect(selected?.selectedLocationIds).toEqual(['d', 'b']);
    expect(layers.at(-1)?.selectedLocationIds).toEqual(['d', 'b', 'c']);
});
