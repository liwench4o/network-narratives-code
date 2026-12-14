import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DirectRenderer, type SemanticFocus } from '../src/vistorian/direct-renderer';
import { pairFocus } from '../src/tour/comparison-focus';
import { TOUR_FOCUS_COLORS as colors } from '../src/tour/focus';
import { standaloneView } from '../src/tour/resolve-page';
import { routeFocus } from '../src/tour/route-focus';
import type { LinkItem, NodeItem } from '../src/interfaces';
import { TOUR_PALETTE } from '../src/tour-palette';
import { PATH_COLORS } from '../src/path-slide-focus';

// The pinned viewer only exports its browser mount. Run its actual Ivy parser,
// expression compiler, mark conversion, and label occlusion before the DOM paint.
const source = readFileSync(
    new URL('../public/vistorian2/lib/netpanorama-template-viewer/index.js', import.meta.url),
    'utf8',
);
const boundary = source.indexOf('async function processFullSpec(');
if (boundary < 0) throw new Error('The vendored viewer no longer exposes the expected scene construction path');
const { evaluateIvyProgram, processVisSpecLeaf } = new Function(
    source.slice(0, boundary) + '\nreturn { evaluateIvyProgram, processVisSpecLeaf };',
)();
const templateText = readFileSync(
    new URL('../public/vistorian2/templates/nodelink.json', import.meta.url),
    'utf8',
).replace(/^\s*\/\/.*$/gm, '');
const nodes: NodeItem[] = ['A', 'B', 'neighbor', 'background'].map((id, _nid) => ({ id, _nid, name: id }));
const links: LinkItem[] = [
    { id: 'one', origin: 'A', dest: 'neighbor', weight: 2 },
    { id: 'two', origin: 'neighbor', dest: 'B', weight: 1 },
    { id: 'three', origin: 'B', dest: 'background', weight: 3 },
    { id: 'loopA', origin: 'A', dest: 'A', weight: 3 },
    { id: 'loopOther', origin: 'background', dest: 'background', weight: 3 },
];
const runtimeNodes = nodes.map(({ id }, index) => ({ id, degree: index + 1, data: { id, _label: id } }));
const runtimeLinks = links.map((link) => ({
    id: link.id,
    data: { id: link.id },
    source: runtimeNodes.find((node) => node.id === link.origin),
    target: runtimeNodes.find((node) => node.id === link.dest),
    linkWeight: link.weight,
}));
interface SceneItem {
    size: number;
    fill: string;
    opacity: number;
    stroke: string;
    strokeWidth: number;
    text?: string;
}
interface SceneMark {
    id: string;
    items: SceneItem[];
}
interface Vis {
    entries: string;
    mark: { type: string };
}

async function renderSlide(
    slide: string | null,
    directed = false,
    overlapNeighbor = false,
    {
        halos = {},
        commonNeighbours = true,
        inactiveIds,
        contextLinkIds,
        filter = [],
        events = runtimeLinks,
        focusOverride,
    }: {
        halos?: Record<string, string>;
        commonNeighbours?: boolean;
        inactiveIds?: string[];
        contextLinkIds?: string[];
        filter?: string[];
        events?: Array<
            Omit<typeof runtimeLinks[number], 'id' | 'data'> & { id: number | string; data?: { id?: string | number } }
        >;
        focusOverride?: SemanticFocus;
    } = {},
) {
    const spec = evaluateIvyProgram(templateText, {
        nodeLabel: '"datum.data._label"',
        isDirected: JSON.stringify(directed),
        tourFocusActive: 'false',
    });
    const state = {
        ...Object.fromEntries(
            spec.parameters.map((p: { name: string; value?: unknown }) => [
                p.name,
                p.value ?? { nodes: [], links: [] },
            ]),
        ),
        network: { nodes: runtimeNodes, links: events },
        // A prior interaction may persist independently from the tour focus.
        selectedNodes: { nodes: runtimeNodes.slice(0, 2), links: [] },
        selectedCommonNeighbours: { nodes: commonNeighbours ? runtimeNodes.slice(2) : [], links: [] },
        layout: new Map(
            runtimeNodes.map((n, i) => [
                n.id,
                { x: i === 3 || (overlapNeighbor && n.id === 'neighbor') ? 0 : i * 200, y: 20, width: 5, height: 5 },
            ]),
        ),
        nodeTypeInShape: false,
        linkTypeFilter: filter,
        time: null,
        radius: (degree: number) => degree * 50,
        showLabels: true,
    };
    const renderer = new DirectRenderer({ containerId: 'headless-network' });
    Object.assign(renderer, {
        viewer: { state, setParam: (key: string, value: unknown) => Object.assign(state, { [key]: value }) },
    });
    // A null slide is the plain selection state before a tour starts.
    if (slide) {
        const graph = standaloneView(nodes, links, directed);
        const focus =
            focusOverride ??
            (slide.startsWith('path-')
                ? routeFocus(slide, graph, ['A', 'neighbor', 'B'])
                : pairFocus(slide, graph, ['A', 'B']));
        renderer.setSemanticFocus({ ...focus, contextLinkIds });
    }
    renderer.setSelectionHalos(halos);
    if (inactiveIds) renderer.setTemporalInactiveNodes(inactiveIds);

    const items: Record<string, Record<string, SceneItem>> = {};
    for (const vis of spec.vis as Vis[]) {
        // Outside a tour, links are colored by the link-type scale, which this headless scene has no data for.
        if (!slide && vis.entries !== 'network.nodes') continue;
        const marks: SceneMark[] = await processVisSpecLeaf(
            vis,
            state,
            {},
            { x: 0, y: 0, width: 1200, height: 460 },
            spec,
            undefined,
            { x: 0, y: 0, k: 1 },
        );
        for (const mark of marks) {
            if (!mark.items.length) continue;
            (items[vis.mark.type] ??= {})[mark.id] = mark.items[0];
        }
    }
    return items;
}

describe('NetPanorama tour scene marks', () => {
    const reversed = [
        { ...runtimeLinks[0], id: 0, data: { id: '1' } },
        { ...runtimeLinks[1], id: 1, data: { id: 0 } },
    ];
    const paint: SemanticFocus = {
        nodeIds: ['A', 'B', 'neighbor'],
        linkIds: ['1', '0'],
        linkColors: { '1': '#aa0044', '0': '#33aa44' },
        linkOpacities: { '1': 0.7, '0': 0.35 },
    };

    it.each([false, true])(
        'uses source event IDs for color and opacity, including directed gradients (%s)',
        async (directed) => {
            const { linkpath } = await renderSlide('direct-connection', directed, false, {
                events: reversed,
                focusOverride: { ...paint, emphasizedLinkIds: ['0'] },
            });
            const stroke = (color: string) =>
                directed ? expect.objectContaining({ stops: expect.arrayContaining([{ offset: '1', color }]) }) : color;
            expect(linkpath[0]).toMatchObject({ stroke: stroke('#aa0044'), opacity: 0.7 });
            expect(linkpath[1]).toMatchObject({ stroke: stroke('#33aa44'), opacity: 0.35 });
        },
    );

    it.each([false, true])(
        'does not borrow a missing style from a different event (emphasized %s)',
        async (emphasized) => {
            const { linkpath } = await renderSlide('direct-connection', false, false, {
                events: reversed,
                focusOverride: {
                    ...paint,
                    emphasizedLinkIds: emphasized ? paint.linkIds : [],
                    linkColors: { '0': '#33aa44' },
                    linkOpacities: { '0': 0 },
                },
            });
            expect(linkpath[0].stroke).not.toBe('#33aa44');
            expect(linkpath[0].opacity).toBeCloseTo(emphasized ? 0.9 : 0.6);
            expect(linkpath[1]).toMatchObject({ stroke: '#33aa44', opacity: 0 });
        },
    );

    it('keeps the opacity of emphasized symbols and labels in the canvas alpha range', async () => {
        const { symbol, text } = await renderSlide('node-a-degree');
        expect(symbol.A.opacity).toBe(1);
        expect(text.A.opacity).toBe(1);
    });

    it('restricts only background links while leaving foreground, labels and selection styling intact', async () => {
        const plain = await renderSlide('shortest-path-summary');
        const limited = await renderSlide('shortest-path-summary', false, false, { contextLinkIds: ['loopA'] });
        expect(plain.linkpath.three.opacity).toBeGreaterThan(0);
        expect(limited.linkpath.three.opacity).toBe(0);
        expect(limited.linkpath.loopOther.opacity).toBe(0);
        expect(limited.linkpath.loopA.opacity).toBeGreaterThan(0);
        expect(limited.linkpath.loopA).toEqual(plain.linkpath.loopA);
        expect(limited.linkpath.one).toEqual(plain.linkpath.one);
        expect(limited.linkpath.two).toEqual(plain.linkpath.two);
        expect(limited.symbol).toEqual(plain.symbol);
        expect(limited.text).toEqual(plain.text);
        const empty = await renderSlide('shortest-path-summary', false, false, { contextLinkIds: [] });
        expect(empty.linkpath.loopA.opacity).toBe(0);
        expect(empty.linkpath.one.opacity).toBeGreaterThan(0);
    });

    it('applies link type filters before either the local background or the focus', async () => {
        const { linkpath } = await renderSlide('shortest-path-summary', false, false, {
            contextLinkIds: ['loopA'],
            filter: ['unmatched'],
        });
        expect(linkpath.one.opacity).toBe(0);
        expect(linkpath.loopA.opacity).toBe(0);
    });

    it('fades inactive nodes and their existing labels without changing size or requiring semantic focus', async () => {
        const before = await renderSlide(null);
        const { symbol, text } = await renderSlide(null, false, false, { inactiveIds: ['neighbor'] });
        expect(symbol.neighbor).toMatchObject({
            fill: TOUR_PALETTE.contextNode,
            opacity: 0.1,
            size: before.symbol.neighbor.size,
        });
        expect(Object.keys(text)).toEqual(Object.keys(before.text));
        expect(text.neighbor).toMatchObject({ text: 'neighbor', opacity: 0.1 });
        expect(symbol.B).toEqual(before.symbol.B);
        expect(text.B).toEqual(before.text.B);
    });

    it('keeps inactive nodes behind semantic focus without adding their labels', async () => {
        const before = await renderSlide('shortest-path-summary');
        const { symbol, text } = await renderSlide('shortest-path-summary', false, false, {
            inactiveIds: ['background'],
        });
        expect(symbol.background.opacity).toBeCloseTo(0.1);
        expect(symbol.A).toEqual(before.symbol.A);
        expect(text).toEqual(before.text);
        expect(text.background).toBeUndefined();
    });

    it('paints the selected minimum-weight hop over the other links of the shortest route', async () => {
        const { linkpath } = await renderSlide('shortest-path-minimum-weight');
        expect(linkpath.one.stroke).toBe(colors.path);
        expect(linkpath.two.stroke).toBe(colors.pathEmphasis);
        expect(linkpath.two.strokeWidth).toBeGreaterThan(linkpath.one.strokeWidth);
    });

    it.each([
        ['path-node-a-degree', 'A', 'one', PATH_COLORS.neighbors],
        ['path-node-b-next-link', 'neighbor', 'two', PATH_COLORS.step],
        ['path-node-2-outside-neighbors', 'B', 'three', PATH_COLORS.neighbors],
        ['path-strongest-link', 'A', 'one', PATH_COLORS.step],
        ['path-weakest-link', 'B', 'two', PATH_COLORS.step],
    ])('paints the current stop and its evidence on %s', async (slide, current, edge, color) => {
        const { symbol, linkpath } = await renderSlide(slide);
        expect(symbol[current].fill).toBe(PATH_COLORS.step);
        expect(linkpath[edge].stroke).toBe(color);
        expect(linkpath[edge].opacity).toBeGreaterThan(linkpath.loopOther.opacity);
    });

    it('paints both pair roles and the exact route with greater contrast than the unrelated network', async () => {
        const { circle, symbol, text, linkpath } = await renderSlide('shortest-path-summary');
        expect(circle).toBeUndefined();
        expect(symbol.A.fill).toBe(colors.subgraphA);
        expect(symbol.B.fill).toBe(colors.subgraphB);
        expect(symbol.neighbor.fill).toBe(colors.path);
        expect(symbol.background.fill).toBe(colors.background);
        expect(symbol.background.opacity).toBeCloseTo(0.3);
        expect(symbol.A.opacity).toBeGreaterThan(symbol.background.opacity);
        expect(symbol.B.strokeWidth).toBe(symbol.A.strokeWidth);
        expect(symbol.A.size).toBe(symbol.B.size);
        expect(symbol.A.size).toBeGreaterThan(symbol.neighbor.size);
        expect(symbol.neighbor.size).toBeGreaterThan(symbol.background.size);
        expect(Object.keys(text).sort()).toEqual(['A', 'B', 'neighbor']);
        expect(text.neighbor.fill).toBe(colors.label);
        expect(text.A.text).toBe('A');
        expect(text.A.fill).toBe(colors.label);
        expect(text.B.fill).toBe(colors.label);
        expect(text.B.opacity).toBeGreaterThan(text.background?.opacity ?? 0);
        expect(linkpath.one.stroke).toBe(colors.path);
        expect(linkpath.three.opacity).toBeLessThan(linkpath.one.opacity);
    });

    it('moves the primary styling between A and B without expanding across their neighbors', async () => {
        const first = await renderSlide('node-a-degree');
        const second = await renderSlide('node-b-degree');
        expect(first.symbol.A.strokeWidth).toBeGreaterThan(first.symbol.B.strokeWidth);
        expect(second.symbol.B.strokeWidth).toBeGreaterThan(second.symbol.A.strokeWidth);
        expect(first.symbol.background.fill).toBe(colors.background);
        expect(first.symbol.A.size).toBeGreaterThan(first.symbol.B.size);
        expect(first.text.A.fill).toBe(colors.label);
        expect(second.text.B.fill).toBe(colors.label);
        expect(first.linkpath.one.stroke).toBe(colors.subgraphA);
        expect(first.linkpath.two.stroke).toBe(colors.backgroundLink);
        expect(second.linkpath.two.stroke).toBe(colors.subgraphB);
        expect(second.linkpath.one.stroke).toBe(colors.backgroundLink);
    });

    it('keeps the named endpoint visible when a higher-degree focus neighbor overlaps its label', async () => {
        const { text } = await renderSlide('node-a-degree', false, true);
        expect(text.A.fill).toBe(colors.label);
        expect(text.neighbor).toBeUndefined();
        expect(text.background).toBeUndefined();
    });

    it('renders a directed self-loop with the focus color, thickness and opacity on the balance page', async () => {
        const { linkpath } = await renderSlide('node-a-in-out-balance', true);
        expect(linkpath.loopA.stroke).toBe(colors.subgraphA);
        expect(linkpath.loopOther.stroke).toBe(colors.backgroundLink);
        expect(linkpath.loopA.strokeWidth).toBeGreaterThan(linkpath.loopOther.strokeWidth);
        expect(linkpath.loopA.opacity).toBeGreaterThan(linkpath.loopOther.opacity);
        expect(linkpath.one.stroke).toMatchObject({
            stops: expect.arrayContaining([{ offset: '1', color: colors.subgraphALight }]),
        });
    });

    it('rings the pair in its role colors beneath a tour slide without the gray selection disc', async () => {
        const halos = { A: TOUR_PALETTE.primaryHalo, B: TOUR_PALETTE.secondaryHalo };
        const { circle, symbol } = await renderSlide('node-a-degree', false, false, { halos });
        expect(Object.keys(circle).sort()).toEqual(['A', 'B']);
        expect(circle.A.fill).toBe(TOUR_PALETTE.primaryHalo);
        expect(circle.B.fill).toBe(TOUR_PALETTE.secondaryHalo);
        expect(circle.A.size).toBe(circle.B.size);
        expect(circle.A.size).toBeGreaterThan(symbol.A.size);
    });

    it('renders custom halo colors alongside the ordinary selection discs', async () => {
        const neutralHalo = 'rgba(119, 119, 119, 0.4)';
        const halos = { A: neutralHalo, neighbor: TOUR_PALETTE.primaryHalo };
        const picking = await renderSlide(null, false, false, { halos });
        expect(picking.circle.A.fill).toBe(neutralHalo);
        expect(picking.circle.B.fill).toBe('#777');
        // The role halo replaces the legacy common-neighbor disc instead of stacking on it.
        expect(picking.circle.neighbor.fill).toBe(TOUR_PALETTE.primaryHalo);
        expect(picking.circle.background.fill).toBe('lightgray');
        const { circle, symbol } = await renderSlide(null, false, false, { halos, commonNeighbours: false });
        expect(circle.background?.size).toBeUndefined();
        expect(symbol.neighbor.opacity).toBe(symbol.A.opacity);
        expect(symbol.neighbor.opacity).toBeGreaterThan(symbol.background.opacity);
    });
});
