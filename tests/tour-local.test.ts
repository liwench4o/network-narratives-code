import { describe, expect, it } from 'vitest';
import { projectGeo } from '../src/tour/adapters/geo/plan';
import { ego, egoFacts } from '../src/tour/families/ego';
import { region, regionFacts } from '../src/tour/families/region';
import { createTourSession } from '../src/tour/session';

const nodes = ['a', 'b', 'c', 'd', 'e'].map((id, _nid) => ({ id, _nid, name: id.toUpperCase() }));
const links = [
    { id: 'heavy', origin: 'a', dest: 'b', weight: 6 },
    { id: 'light', origin: 'a', dest: 'b', weight: 2 },
    { id: 'loop', origin: 'b', dest: 'b', weight: 1 },
    { id: 'bc', origin: 'b', dest: 'c', weight: 3 },
    { id: 'ac', origin: 'a', dest: 'c', weight: 3 },
    { id: 'ad', origin: 'a', dest: 'd', weight: 2 },
    { id: 'dc', origin: 'd', dest: 'c', weight: 2 },
    { id: 'ec', origin: 'e', dest: 'c', weight: 1 },
];
const scope = { kind: 'visible', types: [] } as const;
const view = createTourSession(nodes, links, true).view(scope);

describe('regional evidence', () => {
    const query = { ids: ['b', 'a', 'unknown', 'a'] };

    it('normalizes membership, preserves event IDs and reuses the selected graph', () => {
        const facts = regionFacts(view, query.ids);
        expect(regionFacts(view, ['a', 'b'])).toBe(facts);
        expect(facts.members).toEqual(['a', 'b']);
        expect(facts.inside).toEqual(['heavy', 'light', 'loop']);
        expect(facts.crossing).toEqual(['bc', 'ac', 'ad']);
        expect(facts.graph).toBe(facts.graph);
        expect(facts.graph.edgeById.get('light')).toBe(links[1]);
        expect(facts.graph.incident('b')).toEqual(['heavy', 'light', 'loop']);
        expect(regionFacts(view, ['b', 'missing', 'b']).inside).toEqual(['loop']);
    });

    it('selects by internal connectivity and only adds external evidence on global ranking pages', () => {
        const local = region.resolve('most-connected-node-regional', view, query);
        expect(local.scene.emphasis.nodes).toEqual(['b']);
        expect(local.scene.marks).toMatchObject([
            { role: 'context', edges: ['heavy', 'light', 'loop'] },
            { role: 'metric', nodes: ['b'], edges: [] },
        ]);
        expect(local.scene.subject).toMatchObject({ edges: ['heavy', 'light', 'loop'] });
        expect(local.scene.focus).toMatchObject({ edges: ['heavy', 'light', 'loop'] });
        for (const suffix of ['ranking', 'link-weight-ranking']) {
            const page = region.resolve('most-connected-node-regional-' + suffix, view, query);
            expect(page.scene.emphasis.nodes).toEqual(['b']);
            expect(page.scene.focus).toMatchObject({ edges: ['heavy', 'light', 'loop', 'bc'] });
            if (suffix === 'link-weight-ranking') expect(page.caption).toMatch(/B.*12.*rank 2/);
        }
    });

    it('keeps tied nodes in source order and reports their shared rank', () => {
        const selected = { ids: ['e', 'c'] };
        const page = region.resolve('most-connected-node-regional-2', view, selected);
        expect(page.scene.emphasis.nodes).toEqual(['e']);
        expect(page.caption).toContain('tied');
        expect(page.caption).not.toContain('2nd most');
        const loop = region.resolve('strongest-link-regional', view, { ids: ['b'] });
        expect(loop.scene.emphasis.nodes).toEqual(['b']);
    });

    it('shows the common weight rank for tied internal and crossing links', () => {
        for (const [suffix, edge] of [
            ['', 'bc'],
            ['-2', 'ac'],
        ]) {
            const page = region.resolve('strongest-link-outside' + suffix, view, query);
            expect(page.scene.emphasis.edges).toEqual([edge]);
            expect(page.caption).toContain('2 links are tied');
            expect(page.caption).not.toContain('2nd strongest');
        }
        const page = region.resolve('strongest-link-regional-3', view, { ids: ['a', 'b', 'c'] });
        expect(page.scene.emphasis.edges).toEqual(['ac']);
        expect(page.caption).toMatch(/2nd strongest.*2 links are tied/);
    });

    it('preserves fallback event IDs in the filtered induced graph', () => {
        const typed = links.map(({ origin, dest, weight }, i) => ({
            origin,
            dest,
            weight,
            type: i === 1 ? 'active' : 'other',
        }));
        const filtered = createTourSession(nodes, typed, true).view({ kind: 'visible', types: ['active'] });
        const facts = regionFacts(filtered, query.ids);
        expect(facts.inside).toEqual(['a->b#1']);
        expect(facts.graph.edgeById.get('a->b#1')).toBe(typed[1]);
        expect(egoFacts(filtered, 'a').incident).toEqual(['a->b#1']);
    });

    it('ranks tied crossing events in source order, excluding missing weights and internal links', () => {
        const filtered = createTourSession(nodes, [...links, { origin: 'c', dest: 'a', weight: NaN }], true).view(
            scope,
        );
        expect(region.resolve('strongest-link-outside-2', filtered, query).scene.emphasis).toEqual({
            nodes: ['a', 'c'],
            edges: ['ac'],
        });
        expect(region.eligible!('weakest-link-outside-3', filtered, { ids: ['b'] })).toBe(true);
        expect(region.eligible!('weakest-link-outside-2', filtered, { ids: ['e'] })).toBe(false);
        expect(region.resolve('strongest-link-regional-2', filtered, { ids: ['b'] }).kind).toBe('unavailable');
    });
});

describe('one- and two-hop evidence', () => {
    const query = { ids: ['b'] };
    it('keeps each incident and second-hop event, without counting loops or duplicates as neighbors', () => {
        const facts = egoFacts(view, 'b');
        expect(egoFacts(view, 'b')).toBe(facts);
        expect(facts).toMatchObject({
            center: 'b',
            neighbors: ['a', 'c'],
            incident: ['heavy', 'light', 'loop', 'bc'],
            between: ['ac'],
            outsideNodes: ['d', 'e'],
            outsideEdges: ['ad', 'dc', 'ec'],
        });
        const first = ego.resolve('neighboring-node-node', view, query);
        expect(first.caption).toContain('2 direct neighbors');
        expect(first.scene.emphasis.nodes).toEqual(['b']);
        const second = ego.resolve('neighboring-node-neighbor', view, query);
        expect(second.scene.focus).toMatchObject({ edges: ['ad', 'dc', 'ec'] });
        expect(second.scene.emphasis).toEqual({ nodes: ['d', 'e'], edges: [] });
        expect(second.scene.subject).toEqual({ nodes: ['d', 'e'], edges: [] });
        const between = ego.resolve('neighboring-link-number-neighbor', view, query);
        expect(between.scene.focus).toMatchObject({ edges: ['ac'] });
        expect(between.caption).toContain('1 link');
    });

    it('drops filtered second-hop nodes and keeps parallel incoming events as evidence', () => {
        const events = [
            { id: 'ab', origin: 'a', dest: 'b', type: 'x', weight: 1 },
            { id: 'ca', origin: 'c', dest: 'a', type: 'x', weight: 1 },
            { id: 'ca2', origin: 'c', dest: 'a', type: 'x', weight: 2 },
            { id: 'ad', origin: 'a', dest: 'd', type: 'y', weight: 1 },
        ];
        const session = createTourSession(nodes, events, false);
        for (const id of ['neighboring-node-neighbor', 'neighboring-node-proportion-neighbor']) {
            const page = ego.resolve(id, session.view({ kind: 'visible', types: ['x'] }), query);
            expect(page.scene.subject).toEqual({ nodes: ['c'], edges: [] });
            expect(page.scene.emphasis.nodes).toEqual(['c']);
            expect(page.scene.focus).toMatchObject({ edges: ['ca', 'ca2'] });
            expect(Object.keys(page.scene.paint!.nodeColors!).sort()).toEqual(['a', 'c']);
            const empty = ego.resolve(id, session.view({ kind: 'visible', types: ['y'] }), query);
            expect(empty.scene.focus).toBe('neutral');
            expect(empty.scene.emphasis.nodes).toEqual([]);
        }
    });

    it('keeps the camera on the local network without drawing a false two-hop result', () => {
        const places = nodes.map((node, i) => ({ ...node, lat: 52, lon: 4 + i }));
        const local = createTourSession(places, [links[0]], true).view(scope);
        for (const id of ['neighboring-node-neighbor', 'neighboring-node-proportion-neighbor']) {
            const { scene } = ego.resolve(id, local, query);
            expect(scene.focus).toBe('neutral');
            for (const mode of ['interactive', 'static'] as const) {
                const plan = projectGeo(scene, local, mode);
                expect(plan.focus?.nodeIds.slice().sort()).toEqual(['a', 'b']);
                expect(plan.layers.map((layer) => layer.id)).toEqual(['geo-flow-background-layer']);
            }
        }
    });

    it('shows neighbors as foreground points while keeping the incident context in the camera and network', () => {
        for (const slide of ['neighboring-node-node', 'neighboring-node-proportion']) {
            const { scene } = ego.resolve(slide, view, query);
            expect(scene.marks).toMatchObject([
                { role: 'context', edges: ['heavy', 'light', 'loop', 'bc'] },
                { role: 'metric', nodes: ['a', 'c'], edges: [] },
            ]);
            expect(scene.subject).toMatchObject({ edges: ['heavy', 'light', 'loop', 'bc'] });
            expect(scene.focus).toMatchObject({ edges: ['heavy', 'light', 'loop', 'bc'] });
        }
        const leader = ego.resolve('most-connected-node-neighbor', view, query).scene;
        expect(leader.marks).toMatchObject([
            { role: 'context', edges: ['heavy', 'light', 'ac', 'ad'] },
            { role: 'metric', nodes: ['a'], edges: [] },
        ]);
    });

    it('gives equally strong incident links a shared rank and retains the individual event', () => {
        const second = ego.resolve('largest-link-neighbor-2', view, { ids: ['c'] });
        expect(second.scene.emphasis.edges).toEqual(['ac']);
        expect(second.caption).toContain('2 links are tied');
        expect(second.caption).not.toContain('2nd strongest');
        const third = ego.resolve('largest-link-neighbor-3', view, { ids: ['c'] });
        expect(third.caption).toContain('3rd strongest');
        expect(third.caption).not.toContain('tied');
    });

    it('counts a loop once in the undirected weight and proportion, once per direction otherwise', () => {
        const undirected = createTourSession(nodes, links, false).view(scope);
        const total = ego.resolve('link-weight-sum-node', undirected, query);
        expect(total.caption).toContain('12');
        expect(total.caption).not.toMatch(/incoming|outgoing/);
        expect(ego.resolve('link-weight-sum-node', view, query).caption).toMatch(/9 incoming.*4 outgoing/);
        expect(ego.resolve('neighboring-link-weight-proportion', view, query).caption).toContain('60.00%');
    });

    it('ranks individual finite observations and distinct neighbors separately', () => {
        expect(ego.eligible!('largest-link-neighbor-3', view, query)).toBe(true);
        expect(ego.eligible!('most-connected-node-neighbor-3', view, query)).toBe(false);
        expect(ego.resolve('largest-link-neighbor-3', view, query).scene.emphasis.edges).toEqual(['light']);
        expect(ego.resolve('most-connected-node-neighbor-2', view, query).scene.emphasis.nodes).toEqual(['c']);
        expect(ego.resolve('largest-link-neighbor-3', view, { ids: ['e'] }).kind).toBe('unavailable');
    });

    it('keeps zero-neighbor results visible and clears undefined weight proportions', () => {
        const isolated = createTourSession(nodes, [], true).view(scope);
        const second = ego.resolve('neighboring-node-neighbor', isolated, query);
        expect(second.caption).toContain('0 external neighbors');
        expect(second.scene.subject).toEqual({ nodes: ['b'], edges: [] });
        expect(ego.resolve('neighboring-link-weight-proportion', isolated, query).scene.focus).toBe('neutral');
        expect(ego.eligible!('node-geography', view, query)).toBe(false);
    });

    it('resets invalid selections and never invents geographic coordinates', () => {
        expect(ego.resolve('node-name', view, { ids: [] }).scene.focus).toBe('neutral');
        expect(ego.resolve('node-name', view, { ids: ['missing'] }).scene.focus).toBe('neutral');
        expect(ego.resolve('node-geography', view, query).kind).toBe('unavailable');
        const geo = nodes.map((node, index) => ({ ...node, lon: index === 0 ? -1 : index, lat: 0 }));
        const mapped = createTourSession(geo, links, true).view(scope);
        const farthest = ego.resolve('farthest-node-neighbor', mapped, query);
        expect(farthest.caption).toMatch(/B.*A/);
        expect(farthest.scene.focus).toMatchObject({ edges: ['heavy', 'light'] });
        const partial = createTourSession([...geo.slice(0, 2), ...nodes.slice(2)], links, true).view(scope);
        expect(ego.resolve('farthest-node-neighbor', partial, query).kind).toBe('unavailable');
    });
});
