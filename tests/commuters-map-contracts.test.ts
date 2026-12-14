import { writeFileSync } from 'node:fs';
import library from '../assets/walkthroughs/library.json';
import { SECTION_EXTENSION_COUNT } from '../src/constant';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { staticMapLayers } from './helpers/tour-map';
import { createMoreAbout } from '../src/more-about';
import { pageRequest, selectionIds } from '../src/tour/request';
import { standaloneSession } from '../src/tour/resolve-page';
import { tourCatalog } from '../src/tour-catalog';
import * as commuters from './helpers/commuters';
import type { LinkItem, NodeItem, Slide, TourSelection } from '../src/interfaces';
import { analyzeDatasetCapabilities } from '../src/tour-capabilities';
import { createTourPages } from '../src/tour-page-visibility';

// Share immutable rows between renderers. A write to a node, link or input order fails at its source.
const locations = commuters.locations.map((node) => Object.freeze({ ...node }));
const flows = commuters.flows.map((link) => Object.freeze({ ...link }));
function fixture(nodes: NodeItem[], source?: LinkItem[]) {
    const nodeIds = new Set(nodes.map((node) => node.id));
    const links = source ?? flows.filter((link) => nodeIds.has(link.origin) && nodeIds.has(link.dest));
    Object.freeze(nodes);
    Object.freeze(links);
    return { nodes, nodeIds, links, originalLinks: new Set(links) };
}
const full = fixture(locations, flows);
const sample = fixture(locations.slice(0, 80)); // Three communities with 29, 34 and 17 members.
const session = standaloneSession(locations, flows, true);
const visible = { kind: 'visible', types: [] } as const;
const auditPath = process.env.COMMUTERS_AUDIT_OUTPUT;
const pathIds = ['0060', '0010', '0363', '0394'];
const groningenRouteIds = ['0060', '0010', '0014'];
const pairIds: [string, string] = ['0060', '0088'];
const groups = { a: ['0093', '0060', '0088'], b: ['0074', '0080', '0086', '0090', '0059', '0737'] };
const recommend = createMoreAbout(tourCatalog, library.children[0].children as Slide[], SECTION_EXTENSION_COUNT);
const capabilities = analyzeDatasetCapabilities({ directed: true }, locations, flows);
const pageMatrix = tourCatalog.flatMap((data) => {
    const tour = data.name;
    if (tour === 'temporal-network-exploration') return [];
    const selection: TourSelection =
        tour === 'two-subgraphs-comparison'
            ? { kind: 'two-subgraphs', groups: { a: ['0060', '0010', '0014'], b: groups.b } }
            : tour === 'follow-a-path'
            ? { kind: 'path', nodeIds: pathIds }
            : ['two-nodes-comparison', 'possible-paths-between-two-nodes'].includes(tour)
            ? { kind: 'two-nodes', nodeIds: pairIds }
            : tour === 'ego-network-analysis'
            ? { kind: 'one-node', nodeIds: ['0060'] }
            : tour === 'subgraph-overview'
            ? { kind: 'subgraph', nodeIds: groups.b }
            : { kind: 'none', nodeIds: [] };
    const sections =
        tour === 'follow-a-path'
            ? createTourPages(data, { nodes: locations, links: flows, capabilities, selection }).walkthrough.children
            : data.children;
    const names = sections.flatMap((section) => section.children.map((page) => page.name));
    const main = new Set(names);
    const optional = sections.flatMap((section) => [
        ...(section.moreAbout?.allow ?? []),
        ...section.children.flatMap((page) => page.moreAbout ?? []),
    ]);
    const expanded = [
        'two-subgraphs-comparison',
        'two-nodes-comparison',
        'possible-paths-between-two-nodes',
        'follow-a-path',
    ];
    if (expanded.includes(tour)) {
        names.push(...optional);
    } else {
        const query = { tourName: tour, ids: selectionIds(selection) };
        const eligible = (id: string) => !!pageRequest(id, session, visible, query)?.canExpand();
        // Section expansion can expose another batch, and the new slides have their own extensions.
        // Record additions in a working outline so each later recommendation skips already used slides.
        const walkthrough = { ...data, children: sections.map((s) => ({ ...s, children: [...s.children] })) };
        const append = (children: Slide[], pages: Slide[]) => {
            for (const page of pages) {
                if (names.includes(page.name)) throw new Error(`Repeated More about page: ${tour} / ${page.name}`);
                names.push(page.name);
                children.push(page);
            }
        };
        for (const section of walkthrough.children) {
            for (;;) {
                const extra = recommend({ walkthrough, section, slide: section.children[0], capabilities, eligible });
                if (!extra.section.length) break;
                append(section.children, extra.section);
            }
        }
        for (const section of walkthrough.children) {
            for (const slide of section.children) {
                const extra = recommend({ walkthrough, section, slide, capabilities, eligible });
                append(section.children, extra.slide);
            }
        }
    }
    return [...new Set(names)].map((slide) => {
        // Amsterdam and Groningen share 51 neighbors and have three visible alternatives.
        if (slide === 'common-neighbors' || slide.startsWith('alternative-path-')) {
            const selected: TourSelection = { kind: 'two-nodes', nodeIds: ['0363', '0014'] };
            return { tour, slide, selection: selected, useSample: false };
        }
        const useSample = selection.kind === 'none' && !main.has(slide) && !auditPath;
        return { tour, slide, selection, useSample };
    });
});
const audit: unknown[] = [];
const renders = ['interactive', 'static'] as const;

// The commuter adapter always uses array locations, never GeoJSON polygons.
function commuterLayers(layers: ReturnType<typeof staticMapLayers>) {
    return layers.map((layer) => {
        const { props } = layer;
        if (!Array.isArray(props.locations)) throw new Error('Expected commuter location rows in ' + props.id);
        return { layer, props: { ...props, locations: props.locations as NodeItem[] } };
    });
}

function checkEndpointOffsets(layers: ReturnType<typeof commuterLayers>) {
    const visible = layers.filter(({ props }) => (props.opacity ?? 1) > 0 && props.visible !== false);
    const radii = new Map<string, number>();
    for (const { props } of visible) {
        for (const { id } of props.locations) {
            radii.set(id, Math.max(radii.get(id) ?? 0, props.maxLocationCircleSize ?? 0));
        }
    }
    for (const { layer, props } of visible) {
        if (!props.flows.length || props.maxFlowThickness === 0) continue;
        // FlowMap's native offsets with showTotals=false are each the layer radius plus one.
        const radius = props.maxLocationCircleSize ?? 0;
        const native = [radius + 1, radius + 1];
        const kinds = props.highlightedLocationId || props.pickable ? ['FLOWS', 'FLOWS_HIGHLIGHTED'] : ['FLOWS'];
        for (const kind of kinds) {
            const id = props.id + ':::' + kind;
            const lines = layer.getSubLayerProps({ id }) as { getEndpointOffsets?: (link: LinkItem) => number[] };
            // A single assertion per sublayer keeps the full 11,216-link graph cheap to check.
            const bad = (props.flows as LinkItem[]).find((link) => {
                if (link.origin === link.dest) return false;
                const [start, end] = lines.getEndpointOffsets?.(link) ?? native;
                return start !== radii.get(link.origin)! + 1 || end !== radii.get(link.dest)! + 1;
            });
            expect(bad, id + ' should clear both endpoint discs and their halos').toBeUndefined();
        }
    }
}

function sceneFor(
    kind: typeof renders[number],
    slide: string,
    selection: TourSelection,
    links = flows,
    nodes = locations,
) {
    const selected =
        selection.kind === 'two-subgraphs' ? [...selection.groups.a, ...selection.groups.b] : selection.nodeIds;
    if (kind === 'static') {
        const layers = staticMapLayers(slide, nodes, links, selected, selection, true);
        return { layers: commuterLayers(layers), focus: undefined };
    }
    const scene = new GeoFlow({
        locations: nodes,
        flows: links,
        selectedLocationIds: selected,
        selectionMode: selection.kind,
        tourSelection: selection,
        directed: true,
        mapDrawingControlVisible: false,
        slideName: slide,
        onNodeSelectionChange() {},
    }).getSlideScene(slide, nodes, links, selected, selection, true);
    return { layers: commuterLayers(scene.layers), focus: scene.focus };
}

function layersFor(kind: typeof renders[number], slide: string, selection: TourSelection, links = flows) {
    return sceneFor(kind, slide, selection, links).layers;
}

const isHalo = (layer: { props: { id: string } }) => layer.props.id.endsWith('-halo-layer');

beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());
afterAll(() => {
    if (auditPath) writeFileSync(auditPath, JSON.stringify(audit, null, 2));
});

describe('Netherlands Commuters map page matrix', () => {
    it('exercises every optional page and follows the last two generated stops through the actual terminus', () => {
        const slides = (id: string) => pageMatrix.filter((page) => page.tour === id).map((page) => page.slide);
        expect(slides('network-overview')).toContain('median-link-weight');
        expect(slides('network-overview')).toContain('highest-closeness-centrality-3');
        expect(slides('community-exploration')).toContain('most-connected-node-3');
        expect(slides('centrality-exploration')).toContain('highest-betweenness-centrality-3');
        expect(slides('two-subgraphs-comparison')).toContain('inter-subgraph-total-link-weight');
        expect(slides('two-nodes-comparison')).toEqual(
            expect.arrayContaining(['shortest-path-count', 'shortest-path-minimum-weight']),
        );
        expect(slides('possible-paths-between-two-nodes')).toEqual(
            expect.arrayContaining([
                'node-a-in-out-balance',
                'node-b-in-out-balance',
                'common-neighbors',
                'alternative-path-2',
                'alternative-path-3',
            ]),
        );
        const follow = slides('follow-a-path');
        expect(follow).toEqual(
            expect.arrayContaining([
                'path-strongest-link',
                'path-weakest-link',
                'path-node-b-next-link',
                'path-node-2-degree',
                'path-node-2-outside-neighbors',
                'path-node-2-next-link',
                'path-node-3-degree',
                'path-node-3-outside-neighbors',
            ]),
        );
        expect(follow).not.toContain('path-node-3-next-link');
    });

    it('shares a cold closeness ranking across renderers and invalidates it on replacement of either array', () => {
        const rank = vi.spyOn(require('ngraph.centrality'), 'closeness');
        const selection: TourSelection = { kind: 'none', nodeIds: [] };
        const slide = 'highest-closeness-centrality';
        // Fresh arrays isolate this check from the shared matrix, even under shuffled test order.
        const nodes = sample.nodes.slice();
        const links = sample.links.slice();
        const first = sceneFor('interactive', slide, selection, links, nodes);
        const next = sceneFor('static', slide, selection, links, nodes);
        // In the 80-node sample 0193 reaches 79 other municipalities in 123 hops in total.
        expect(first.focus!.nodeIds[0]).toBe('0193');
        expect(next.layers[1].props.highlightedLocationId).toBe('0193');
        expect(rank).toHaveBeenCalledOnce();
        const replaced = links.filter((link) => link.origin === '0060');
        const filtered = sceneFor('static', slide, selection, replaced, nodes);
        expect(filtered.layers[1].props.highlightedLocationId).toBe('0060');
        expect(rank).toHaveBeenCalledTimes(2);
        const shifted = nodes.map((node) => ({ ...node, lon: node.lon! + 1 }));
        const updated = sceneFor('interactive', slide, selection, replaced, shifted);
        expect(updated.layers[1].props.locations[0]).toBe(shifted.find((node) => node.id === '0060'));
        expect(rank).toHaveBeenCalledTimes(3);
    });

    for (const { tour, slide, selection, useSample } of pageMatrix) {
        const timeout = slide.includes('cluster') ? 15000 : undefined;
        it(`${tour} / ${slide} has valid drawable focus layers`, { timeout }, () => {
            const graph = useSample ? sample : full;
            const { nodeIds, originalLinks } = graph;
            for (const kind of renders) {
                const { layers, focus } = sceneFor(kind, slide, selection, graph.links, graph.nodes);
                if (kind === 'interactive') {
                    expect(focus, slide).toBeDefined();
                    expect(
                        focus!.nodeIds.every((id) => nodeIds.has(id)),
                        slide,
                    ).toBe(true);
                    expect(
                        focus!.links.every((link) => originalLinks.has(link)),
                        slide,
                    ).toBe(true);
                }
                expect(layers.length).toBeGreaterThan(0);
                checkEndpointOffsets(layers);
                for (const layer of layers) {
                    const localNodes = new Set((layer.props.locations as NodeItem[]).map((node) => node.id));
                    expect([...localNodes].every((id) => nodeIds.has(id))).toBe(true);
                    const invalid = (layer.props.flows as LinkItem[]).findIndex(
                        (link) => !link || !localNodes.has(link.origin) || !localNodes.has(link.dest),
                    );
                    expect(invalid, `${kind} ${slide} ${layer.props.id} has an invalid edge at index ${invalid}`).toBe(
                        -1,
                    );
                }
                if (auditPath)
                    audit.push({
                        tour,
                        slide,
                        kind,
                        selection,
                        layers: layers.map((layer) => ({
                            id: layer.props.id,
                            nodes: layer.props.locations.length,
                            links: layer.props.flows.length,
                            colors: layer.props.colors,
                            opacity: layer.props.opacity,
                            maxLocationCircleSize: layer.props.maxLocationCircleSize,
                            maxFlowThickness: layer.props.maxFlowThickness,
                            focusNodeIds:
                                layer.props.locations.length <= 6
                                    ? layer.props.locations.map((node: NodeItem) => node.id)
                                    : undefined,
                            focusEdges:
                                layer.props.flows.length <= 6
                                    ? layer.props.flows.map((link: LinkItem) => `${link.origin}->${link.dest}`)
                                    : undefined,
                        })),
                    });
            }
        });
    }
});

describe.each(renders)('%s commuter semantic highlights', (kind) => {
    it.each([
        ['node-least-incoming-link', '1948', 'dest'],
        ['node-least-incoming-link-2', '0088', 'dest'],
        ['node-least-incoming-link-3', '0096', 'dest'],
        ['node-least-outgoing-link', '0088', 'origin'],
        ['node-least-outgoing-link-2', '0096', 'origin'],
        ['node-least-outgoing-link-3', '1948', 'origin'],
    ] as const)('%s includes zero-weight nodes in its ranking', (slide, expectedId, endpoint) => {
        const layers = layersFor(kind, slide, { kind: 'none', nodeIds: [] });
        const focus = layers[layers.length - 1];
        expect(focus.props.locations[0]?.id).toBe(expectedId);
        expect(focus.props.flows).toEqual(flows.filter((link) => link[endpoint] === expectedId));
    });

    it.each([
        ['node-a-degree', '0060'],
        ['node-b-degree', '0088'],
    ])('%s enlarges only the named pair endpoint', (slide, expectedId) => {
        const layers = layersFor(kind, slide, { kind: 'two-nodes', nodeIds: pairIds });
        // The named endpoint is drawn at 6, the other endpoint at 5 and the focus at 4.
        // Selection halos sit under both endpoints and are not node marks.
        const prominent = layers.filter(
            (layer) =>
                !isHalo(layer) && (layer.props.opacity ?? 0) > 0 && (layer.props.maxLocationCircleSize ?? 0) >= 6,
        );
        expect(prominent.map((layer) => layer.props.locations.map((node: NodeItem) => node.id))).toEqual([
            [expectedId],
        ]);
    });

    it('distinguishes the most-connected B municipality from its equally sized neighbours', () => {
        const layers = layersFor(kind, 'most-connected-node-b', { kind: 'two-subgraphs', groups });
        const prominent = layers.filter(
            (layer) =>
                !isHalo(layer) && (layer.props.opacity ?? 0) > 0 && (layer.props.maxLocationCircleSize ?? 0) >= 7,
        );
        expect(prominent.map((layer) => layer.props.locations.map((node: NodeItem) => node.id))).toEqual([['0059']]);
    });

    it.each(['strongest-link-regional', 'weakest-link-regional', 'link-weight-outlier-top-a', 'most-connected-node-a'])(
        '%s keeps all island-scope nodes visible when there are no internal links',
        (slide) => {
            const selection: TourSelection = slide.endsWith('-a')
                ? { kind: 'two-subgraphs', groups }
                : { kind: 'subgraph', nodeIds: groups.a };
            const layers = layersFor(kind, slide, selection);
            expect(
                layers.some(
                    (layer) =>
                        (layer.props.opacity ?? 0) > 0 &&
                        layer.props.locations.length === groups.a.length &&
                        layer.props.locations.every((node: NodeItem) => groups.a.includes(node.id)) &&
                        layer.props.flows.length === 0,
                ),
            ).toBe(true);
            expect(layers.every((layer) => layer.props.flows.every((link: LinkItem) => link !== undefined))).toBe(true);
            const focus = layers.find((layer) => /-subgraph-a-(metric|emphasis)-layer$/.test(layer.props.id));
            if (slide.endsWith('-a')) expect(focus?.props.flows).toEqual([]);
        },
    );

    it('includes the isolated municipality among all 39 bottom-degree nodes', () => {
        const layers = layersFor(kind, 'node-degree-outlier-bottom', { kind: 'none', nodeIds: [] });
        const focus = layers[layers.length - 1];
        expect(focus.props.locations.map((node: NodeItem) => node.id)).toContain('1948');
        expect(focus.props.locations).toHaveLength(39);
    });

    it('retains a degree-outlier focus when the actual municipality has no links', () => {
        const isolated = locations.filter((node) => node.id === '1948');
        const { layers } = sceneFor(kind, 'node-degree-outlier-top', { kind: 'none', nodeIds: [] }, [], isolated);
        expect(layers[layers.length - 1].props.locations.map((node: NodeItem) => node.id)).toEqual(['1948']);
    });

    it('colors Ameland steel and Schiermonnikoog plum on their exact four-hop shortest route', () => {
        const layers = layersFor(kind, 'shortest-path-summary', { kind: 'two-nodes', nodeIds: pairIds });
        const a = layers.find((layer) => layer.props.id.endsWith('-two-node-a-layer'));
        const b = layers.find((layer) => layer.props.id.endsWith('-two-node-b-layer'));
        const focus = layers.find((layer) => layer.props.id.endsWith('-two-node-focus-layer'));
        expect(a?.props.locations.map((node: NodeItem) => node.id)).toEqual(['0060']);
        expect(b?.props.locations.map((node: NodeItem) => node.id)).toEqual(['0088']);
        expect(a?.props.colors).toMatchObject({ locationCircles: { inner: '#316da2' } });
        expect(b?.props.colors).toMatchObject({ locationCircles: { inner: '#8f486c' } });
        // Six routes tie at four hops; the documented secondary order is total
        // weight, then the node sequence. This route has total weight 500.
        expect(focus?.props.flows.map((link: LinkItem) => [link.origin, link.dest])).toEqual([
            ['0060', '0074'],
            ['0074', '0059'],
            ['0059', '0058'],
            ['0058', '0088'],
        ]);
    });

    it('highlights Groningen as the current node at the third stop', () => {
        const layers = layersFor(kind, 'path-node-2-name', { kind: 'path', nodeIds: groningenRouteIds });
        const current = layers.find((layer) => layer.props.id.endsWith('-path-current-layer'));
        expect(current?.props.locations.map((node: NodeItem) => node.id)).toEqual(['0014']);
    });

    it('keeps A and B membership colors and only highlights links crossing the groups', () => {
        const layers = layersFor(kind, 'inter-subgraph-involved-nodes', { kind: 'two-subgraphs', groups });
        const a = layers.find((layer) => layer.props.id.endsWith('-subgraph-a-layer'));
        const b = layers.find((layer) => layer.props.id.endsWith('-subgraph-b-layer'));
        const cross = layers.find((layer) => layer.props.id.endsWith('-cross-subgraph-layer'));
        expect(a?.props.flows).toEqual([]);
        expect(b?.props.flows).toEqual([]);
        expect(cross?.props.flows).toEqual(
            flows.filter(
                (link) =>
                    (groups.a.includes(link.origin) && groups.b.includes(link.dest)) ||
                    (groups.b.includes(link.origin) && groups.a.includes(link.dest)),
            ),
        );
        expect(cross?.props.maxLocationCircleSize).toBe(0);
        expect(a?.props.colors).toMatchObject({ locationCircles: { inner: '#316da2' } });
        expect(b?.props.colors).toMatchObject({ locationCircles: { inner: '#8f486c' } });
    });

    it('highlights only the 21,700 commuter link on the overall strongest-link page', () => {
        const layers = layersFor(kind, 'strongest-link', { kind: 'none', nodeIds: [] });
        const focus = layers[layers.length - 1];
        expect(focus.props.flows.map((link: LinkItem) => [link.origin, link.dest, link.weight])).toEqual([
            ['0479', '0363', 21700],
        ]);
    });

    it('uses the generated third path position and its exact next edge', () => {
        const layers = layersFor(kind, 'path-node-2-next-link', { kind: 'path', nodeIds: pathIds });
        const current = layers.find((layer) => layer.props.id.endsWith('-path-current-layer'));
        const next = layers.find((layer) => layer.props.id.endsWith('-path-next-link-layer'));
        expect(current?.props.locations.map((node: NodeItem) => node.id)).toEqual(['0363']);
        expect(next?.props.flows.map((link: LinkItem) => [link.origin, link.dest])).toEqual([['0363', '0394']]);
    });

    it('does not clamp a removed path position onto the final remaining node', () => {
        const layers = layersFor(kind, 'path-node-3-name', { kind: 'path', nodeIds: pathIds.slice(0, 3) });
        expect(layers.some((layer) => layer.props.id.endsWith('-path-current-layer'))).toBe(false);
    });

    it('shows the outside-path neighbours and their connecting edges on that node page', () => {
        const layers = layersFor(kind, 'path-node-a-outside-neighbors', { kind: 'path', nodeIds: pathIds });
        const outside = layers.find((layer) => layer.props.id.endsWith('-path-outside-neighbors-layer'));
        expect(new Set(outside?.props.locations.map((node: NodeItem) => node.id))).toEqual(
            new Set(['0060', '0074', '0080']),
        );
        expect(outside?.props.flows.map((link: LinkItem) => [link.origin, link.dest])).toEqual([
            ['0060', '0074'],
            ['0080', '0060'],
        ]);
    });

    it.each(['strongest-link', 'weakest-link'])('%s preserves dataset edge order', (slide) => {
        const graph = [...flows];
        const original = [...graph];
        layersFor(kind, slide, { kind: 'none', nodeIds: [] }, graph);
        expect(graph.every((link, index) => link === original[index])).toBe(true);
    });

    it('includes incoming edges when highlighting second-hop ego neighbours', () => {
        const layers = layersFor(kind, 'neighboring-node-neighbor', { kind: 'one-node', nodeIds: ['0060'] });
        const focus = layers[layers.length - 1];
        expect(focus.props.locations.map((node: NodeItem) => node.id)).toContain('0007');
        expect(focus.props.locations).toHaveLength(74);
        expect(focus.props.locations.map((node: NodeItem) => node.id)).not.toContain('0060');
        expect(focus.props.locations.map((node: NodeItem) => node.id)).not.toContain('0010');
    });

    it('uses directed commuter closeness when highlighting the highest-ranked municipality', () => {
        const layers = layersFor(kind, 'highest-closeness-centrality', { kind: 'none', nodeIds: [] });
        const focus = layers[layers.length - 1];
        expect((focus.props.flows as LinkItem[]).length).toBeGreaterThan(0);
        expect((focus.props.flows as LinkItem[]).every((link) => link.origin === '0599' || link.dest === '0599')).toBe(
            true,
        );
    });
});
