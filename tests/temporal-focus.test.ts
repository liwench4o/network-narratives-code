import { expect, it } from 'vitest';
import { projectNetwork } from '../src/tour/adapters/network/project';
import { unavailable } from '../src/tour/family';
import { pageRequest } from '../src/tour/request';
import { createTourSession } from '../src/tour/session';
import { createIdMapping } from '../src/vistorian/id-mapping';

function temporalFrames(momentTimesOnly = false) {
    const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, name: id.toUpperCase(), _nid }));
    // Events can persist across observations without a time field on the link row.
    // Presence IDs, analysis IDs and viewer IDs are three different namespaces.
    const links = ['ab', 'bc', 'ad'].map((id, _lid) => ({
        id,
        origin: id[0],
        dest: id[1],
        weight: 1,
        _lid,
        type: _lid ? 'visit' : 'letter',
    }));
    const times = [1, 2, 3, 4, 5, 6];
    const presence = [['x'], ['x'], ['x'], ['y'], ['y'], ['y']];
    const graph = {
        timeArrays: momentTimesOnly
            ? { momentTime: times.map((time) => new Date(time)).reverse(), links: presence.reverse() }
            : { unixTime: times, links: presence },
        nodeArrays: { id: nodes.map((node) => node.id), label: nodes.map((node) => node.name) },
        linkArrays: {
            id: ['x', 'y', 'z'],
            source: links.map((link) => link.origin),
            target: links.map((link) => link.dest),
        },
    };
    const ids = {
        nodes: createIdMapping(['A', 'B', 'C', 'D'], graph.nodeArrays.id),
        edges: createIdMapping(
            ['AB', 'BC', 'AD'],
            links.map((link) => link.id),
        ),
        fullRange: [1, 6] as const,
    };
    const session = createTourSession(nodes, links, false, undefined, graph);
    return (slide: string, types: string[] = []) => {
        const scope = { kind: 'history' as const, types };
        const request = pageRequest(slide, session, scope, { ids: [], tourName: 'temporal-network-exploration' });
        if (slide !== 'none') expect(request, slide).toBeDefined();
        const page = request?.evaluate() ?? { ...unavailable('No slide'), view: session.view(scope) };
        const frame = projectNetwork(page.scene, page.view, ids);
        return {
            page,
            inactive: frame.inactive.map((id) => ids.nodes.externalToInternal.get(id)),
            projected: {
                range: frame.range,
                centers: frame.focus?.emphasizedNodeIds?.map((id) => ids.nodes.externalToInternal.get(id)),
                links: frame.focus?.linkIds.map((id) => ids.edges.externalToInternal.get(id)),
            },
        };
    };
}

function temporalView(momentTimesOnly = false) {
    const capture = temporalFrames(momentTimesOnly);
    return (slide: string) => capture(slide).projected;
}

it('uses period presence for inactive nodes and clears the context outside a time slice', () => {
    const capture = temporalFrames(true);
    for (const [slide, ids] of [
        ['temporal-initial-link-number', ['c', 'd']],
        ['temporal-node-link-first', ['c', 'd']],
        ['temporal-most-connected-node-second', ['d']],
        ['temporal-node-link-third', ['a', 'd']],
        ['temporal-most-dense-period', ['c', 'd']],
        ['temporal-least-dense-period', ['d']],
        ['temporal-most-connected-node-top-three', []],
        ['temporal-most-connected-node-first', ['c', 'd']],
        ['temporal-connected-node-trend', []],
        ['temporal-initial-link-number', ['c', 'd']],
        ['average-degree-centrality', []],
        ['temporal-node-link-second', ['d']],
        ['none', []],
    ] as const) {
        expect(capture(slide).inactive, slide).toEqual(ids);
    }
});

it('jumps from the first observation to full history and back to the tied period leaders', () => {
    const show = temporalView();
    expect(show('temporal-initial-link-number').range).toEqual([1, 1]);
    expect(show('average-degree-centrality').range).toEqual([1, 6]);
    expect(show('temporal-most-connected-node-first')).toEqual({ range: [1, 2], centers: ['a', 'b'], links: ['ab'] });
    expect(show('temporal-most-connected-node-second')).toEqual({ range: [3, 4], centers: ['b'], links: ['ab', 'bc'] });
    expect(show('temporal-most-connected-node-third')).toEqual({ range: [5, 6], centers: ['b', 'c'], links: ['bc'] });
    expect(show('temporal-connected-node-trend')).toEqual({ range: [1, 6], centers: undefined, links: undefined });
});

it('uses the first tied maximum, the actual minimum and only observed links for full-history focus', () => {
    const show = temporalView();
    expect(show('temporal-most-dense-period').range).toEqual([1, 2]);
    expect(show('temporal-least-dense-period').range).toEqual([3, 4]);
    expect(show('temporal-most-connected-node-top-three')).toEqual({
        range: [1, 6],
        centers: ['b', 'a', 'c'],
        links: ['ab', 'bc'],
    });
});

it('anchors highlights to actual observations for unsorted date-only graph arrays', () => {
    const show = temporalView(true);
    expect(show('temporal-node-link-second').range).toEqual([3, 4]);
    expect(show('temporal-initial-link-number').range).toEqual([1, 1]);
    expect(show('temporal-time-span').range).toEqual([1, 6]);
});

it('recomputes the window, caption and persistent evidence when the relationship type changes', () => {
    const capture = temporalFrames();
    const slide = 'temporal-most-connected-node-second';
    const letters = capture(slide, ['letter']);
    expect(letters.projected).toEqual({ range: [2, 2], centers: ['a', 'b'], links: ['ab'] });
    expect(letters.page.caption).toContain('A and B tied');
    const visits = capture(slide, ['visit']);
    expect(visits.projected).toEqual({ range: [5, 5], centers: ['b', 'c'], links: ['bc'] });
    expect(visits.page.caption).toContain('B and C tied');
    expect(visits.inactive).toEqual(['a', 'd']);
    const empty = capture(slide, ['absent']);
    expect(empty.page.kind).toBe('unavailable');
    expect(empty.page.scene.time).toBeUndefined();
    expect(empty.projected.centers).toBeUndefined();
    expect(empty.inactive).toEqual([]);
});

it('uses all dates for the chosen relationship on the degree extension even after a single date', () => {
    const capture = temporalFrames();
    expect(capture('temporal-most-connected-node-second', ['visit']).projected.range).toEqual([5, 5]);
    const { page, projected, inactive } = capture('average-degree-centrality', ['visit']);
    expect(projected).toEqual({ range: [4, 6], centers: undefined, links: undefined });
    expect(page.caption).toContain('average total degree is 0.50 across all 4 nodes');
    expect(inactive).toEqual([]);
});

it('distinguishes period leader evidence from earlier rows linking its neighbors', () => {
    const nodes = ['a', 'b', 'c', 'd'].map((id, _nid) => ({ id, name: id, _nid }));
    const links = ['ac', 'ab', 'bc', 'bd', 'ad'].map((id) => ({ id, origin: id[0], dest: id[1], weight: 1 }));
    const graph = {
        timeArrays: { unixTime: [5, 10], links: [[0, 1, 2, 3], [4]] },
        nodeArrays: { id: nodes.map((node) => node.id) },
        linkArrays: { source: links.map((link) => link.origin), target: links.map((link) => link.dest) },
    };
    const session = createTourSession(nodes, links, false, undefined, graph);
    const page = pageRequest('temporal-most-connected-node-first', session, { kind: 'history', types: [] })!.evaluate();
    const ids = {
        nodes: createIdMapping(['A', 'B', 'C', 'D'], graph.nodeArrays.id),
        edges: createIdMapping(
            ['AC', 'AB', 'BC', 'BD', 'AD'],
            links.map((link) => link.id),
        ),
    };
    const frame = projectNetwork(page.scene, page.view, ids);
    expect(frame.focus?.emphasizedNodeIds).toEqual(['B']);
    expect(frame.focus?.linkIds).toEqual(['AB', 'BC', 'BD']);
    expect(frame.focus?.contextLinkIds).toEqual(['AC', 'AB', 'BC', 'BD']);
});
