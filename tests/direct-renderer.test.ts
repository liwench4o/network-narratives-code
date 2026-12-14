import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { attachViewer } from './helpers/tour-viewer';
import { defaultTerminology } from '../src/tour/terminology';
import type { CanonicalNetwork } from '../src/vistorian/canonical-network';
import { DirectRenderer, type NetPanoramaRuntime } from '../src/vistorian/direct-renderer';

const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
afterEach(() => {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else delete (globalThis as { document?: unknown }).document;
});

function network(): CanonicalNetwork {
    return {
        id: 'test',
        directed: true,
        nodes: [
            { id: 'n1', label: 'One', data: { id: 'n1', label: 'One' } },
            { id: 'n2', label: 'Two', data: { id: 'n2', label: 'Two' } },
        ],
        links: [
            {
                id: 'l1',
                source: 'n1',
                target: 'n2',
                directed: true,
                weight: 1,
                time: '2020-01-02T00:00:00.000Z',
                linkType: 'mail',
                data: { id: 'l1', _time: '2020-01-02T00:00:00.000Z' },
            },
        ],
        time: {
            field: '_time',
            values: ['2020-01-02T00:00:00.000Z'],
            min: '2020-01-02T00:00:00.000Z',
            max: '2020-01-02T00:00:00.000Z',
        },
        linkTypes: ['mail'],
    };
}

function element(id = '') {
    const value: any = {
        id,
        innerHTML: '',
        style: {},
        dataset: {},
        children: [],
        parentNode: undefined,
        getBoundingClientRect: () => ({ width: 640, height: 480 }),
        getElementsByTagName: () => [{ style: {} }],
        appendChild(child: any) {
            child.parentNode = value;
            value.children.push(child);
            return child;
        },
        removeChild(child: any) {
            const index = value.children.indexOf(child);
            if (index >= 0) value.children.splice(index, 1);
            child.parentNode = undefined;
            return child;
        },
        setAttribute(name: string, attributeValue: string) {
            value[name] = attributeValue;
        },
        removeAttribute(name: string) {
            delete value[name];
        },
    };
    return value as HTMLElement;
}

function container() {
    return element('network') as HTMLElement & { children: HTMLElement[] };
}

/** Supply just the runtime legend's controls and two native SVG type labels. */
function legendSurface() {
    const create = (tag: string) => {
        const node = element(tag) as any;
        node.classList = { add() {}, toggle() {} };
        node.addEventListener = node.removeEventListener = () => undefined;
        node.append = (...children: HTMLElement[]) => children.forEach(node.appendChild);
        node.prepend = (...children: HTMLElement[]) => node.children.unshift(...children);
        return node;
    };
    const makeSvg = () => {
        const svg = create('svg');
        svg.replaceChildren = () => (svg.children = []);
        svg.querySelectorAll = (tag: string) =>
            ['Link', 'Node'].map((textContent) =>
                tag === 'text' ? { textContent } : { cloneNode: () => create('line') },
            );
        return svg;
    };
    const widget = create('div');
    widget.firstElementChild = create('div');
    widget.replaceChild = (header: HTMLElement) => (widget.firstElementChild = header);
    const body = create('Netpan_linkType');
    body.parentElement = widget;
    body.ownerDocument = { createElement: create, createElementNS: (_ns: string, tag: string) => create(tag) };
    let svg = makeSvg();
    body.querySelector = (selector: string) => (selector === 'svg' ? svg : null);
    const surface = create('div');
    surface.querySelector = (selector: string) => (selector === '#Netpan_linkType' ? body : null);
    let rebuild: () => void;
    vi.stubGlobal(
        'MutationObserver',
        class {
            constructor(update: () => void) {
                rebuild = update;
            }
            observe() {}
            disconnect() {}
        },
    );
    return {
        surface,
        widget,
        body,
        get svg() {
            return svg;
        },
        replaceSvg() {
            svg = makeSvg();
            rebuild();
        },
    };
}

describe('DirectRenderer', () => {
    it.each([
        { directed: false, mode: 'svg', gradient: false },
        { directed: true, mode: 'svg', gradient: true },
        { directed: true, mode: 'canvas', gradient: false },
    ] as const)('sets the Ivy gradient for $mode (directed $directed)', async ({ directed, mode, gradient }) => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const runtimeSource = readFileSync(
            new URL('../public/vistorian2/lib/netpanorama-template-viewer/index.js', import.meta.url),
            'utf8',
        );
        const ivyEnd = runtimeSource.indexOf('\n/*!');
        expect(ivyEnd).toBeGreaterThan(0);
        const applyTemplateValues = new Function(
            'template',
            'params',
            `${runtimeSource.slice(0, ivyEnd)}; return lib$1.setTemplateValues(template, params);`,
        ) as (template: string, params: Record<string, unknown>) => string;
        const template = JSON.parse(
            readFileSync(new URL('../public/vistorian2/templates/nodelink.json', import.meta.url), 'utf8').replace(
                /^\s*\/\/.*$/gm,
                '',
            ),
        ) as Record<string, unknown>;
        const viewer = {
            state: {
                network: { nodes: [{ id: 'n1' }], links: [] },
                selectedNodes: { nodes: [], links: [] },
                time: 0,
            },
            setParam: vi.fn(),
        };
        const render = vi.fn(async (_template: string, params: Record<string, unknown>) => {
            const templateText = JSON.stringify(template);
            const appliedTemplate = applyTemplateValues(templateText, params);
            const resolved = JSON.parse(appliedTemplate) as {
                parameters: Array<{ name: string; value?: unknown }>;
                vis: Array<{ entries: string; mark: { colorGradient?: boolean } }>;
            };
            const values = new Map(resolved.parameters.map((parameter) => [parameter.name, parameter.value]));
            expect(values.get('tourNodeColors')).toEqual({});
            expect(values.get('tourNodeOpacities')).toEqual({});
            expect(values.get('tourLinkColors')).toEqual({});
            expect(values.get('tourLinkOpacities')).toEqual({});
            expect(values.get('tourLinkContext')).toEqual({});
            expect(values.get('tourLinkMode')).toBe('exact');
            expect(values.get('tourFocusActive')).toBe(false);
            expect(resolved.vis.find((layer) => layer.entries === 'network.links')?.mark.colorGradient).toBe(gradient);
            expect(JSON.parse(String(params.dataDefinition))[1].values[0].directed).toBe(directed);
            return viewer;
        });
        const renderer = new DirectRenderer({ containerId: 'network', renderer: mode }, async () => ({ render }));

        const data = network();
        await renderer.mount({ ...data, directed, links: data.links.map((link) => ({ ...link, directed })) });
        renderer.dispose();
    });

    it('normalizes viewer-only aliases for paint and context, without overriding source styles', () => {
        const renderer = new DirectRenderer({ containerId: 'network' });
        const links = [{ id: 8, data: { id: 'event' } }, { id: 9 }];
        const { state } = attachViewer(renderer, { nodes: [], links });
        renderer.setSemanticFocus({
            nodeIds: [],
            linkIds: ['8', '9'],
            contextLinkIds: ['8', '9'],
            linkColors: { '8': 'red', '9': 'blue' },
            linkOpacities: { event: 0, '8': 0.9 },
        });
        expect(state).toMatchObject({
            tourLinkColors: { event: 'red', '9': 'blue' },
            tourLinkOpacities: { event: 0 },
            tourLinkContext: { ids: { event: true, '9': true } },
        });
        renderer.dispose();
    });

    it('resolves both viewer and source IDs to the original datums without resending an identical frame', () => {
        const renderer = new DirectRenderer({ containerId: 'network' });
        const nodes = [{ id: 'a' }, { id: 'b' }];
        const links = [{ id: 'ab' }, { id: 8, data: { id: 'parallel' } }, { id: 'background' }];
        const { state, setParam } = attachViewer(renderer, { nodes, links });
        const focus = {
            nodeIds: ['a', 'b'],
            linkIds: ['ab', 'parallel'],
            emphasizedNodeIds: ['b'],
            emphasizedLinkIds: ['parallel', 'ab'],
        };
        renderer.setSemanticFocus(focus);
        for (const layer of [state.tourFocus, state.tourEmphasis]) {
            expect(layer.links).toHaveLength(2);
            expect(layer.links[0]).toBe(links[0]);
            expect(layer.links[1]).toBe(links[1]);
        }
        expect(state.tourEmphasis.nodes).toEqual([nodes[1]]);
        expect(state.tourEmphasis.nodes[0]).toBe(nodes[1]);
        setParam.mockClear();
        renderer.setSemanticFocus(structuredClone(focus));
        expect(setParam).not.toHaveBeenCalled();
        renderer.setSemanticFocus({ ...focus, emphasizedLinkIds: ['ab'] });
        expect(state.tourEmphasis.links).toEqual([links[0]]);
        expect(state.tourFocus.links).toHaveLength(2);
        renderer.dispose();
    });

    it('prefers source IDs across viewer ID collisions and accepts unambiguous viewer IDs', () => {
        const renderer = new DirectRenderer({ containerId: 'network' });
        const links = [
            { id: 0, data: { id: '1' }, source: 'a', target: 'b' },
            { id: 1, data: { id: '2' }, source: 'b', target: 'c' },
            { id: 8, data: { id: 'event' }, source: 'a', target: 'b' },
        ];
        const { state } = attachViewer(renderer, { nodes: [], links });
        for (const [id, expected] of [
            ['1', links[0]],
            ['8', links[2]],
        ] as const) {
            renderer.setSelection([], [id]);
            renderer.setSemanticFocus({ nodeIds: [], linkIds: [id], emphasizedLinkIds: [id] });
            for (const layer of [state.selectedNodes, state.tourFocus, state.tourEmphasis]) {
                expect(layer.links).toHaveLength(1);
                expect(layer.links[0]).toBe(expected);
            }
        }
        renderer.setSemanticFocus({ nodeIds: ['c'], linkIds: [], linkMode: 'incident' });
        expect(state.tourFocus.links).toHaveLength(1);
        expect(state.tourFocus.links[0]).toBe(links[1]);
        renderer.dispose();
    });

    it('does not match missing source IDs when a real link ID is a null-like string', () => {
        const renderer = new DirectRenderer({ containerId: 'network' });
        const links = [
            { id: 'other' },
            { id: 1, data: { id: null } },
            { id: 'undefined' },
            { id: 3, data: { id: 'null' } },
        ];
        const { state } = attachViewer(renderer, { nodes: [], links });
        const linkIds = ['undefined', 'null'];
        renderer.setSelection([], linkIds);
        renderer.setSemanticFocus({ nodeIds: [], linkIds, emphasizedLinkIds: linkIds });
        for (const layer of [state.selectedNodes, state.tourFocus, state.tourEmphasis]) {
            expect(layer.links).toHaveLength(2);
            expect(layer.links[0]).toBe(links[2]);
            expect(layer.links[1]).toBe(links[3]);
        }
        renderer.dispose();
    });

    it('keeps tour semantic focus independent from user selection and resolves exact datums', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const nodeOne = { id: 'n1' };
        const nodeTwo = { id: 'n2' };
        const link = { id: 0, data: { id: 'l1' } };
        const calls: Array<{ name: string; value: unknown }> = [];
        const viewer = {
            state: {
                network: { nodes: [nodeOne, nodeTwo], links: [link] },
                selectedNodes: { nodes: [], links: [] },
                time: 0,
            },
            setParam: vi.fn((name: string, value: unknown) => calls.push({ name, value })),
        };
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({
            render: vi.fn(async () => viewer),
        }));

        await renderer.mount(network());
        renderer.setSelection(['n1']);
        renderer.setSemanticFocus({
            nodeIds: ['n2'],
            linkIds: ['l1'],
            contextLinkIds: ['l2'],
            nodeColors: { n2: '#2563eb' },
        });

        expect(calls[0]).toEqual({
            name: 'selectedNodes',
            value: { nodes: [nodeOne], links: [] },
        });
        expect(calls.slice(1)).toEqual([
            { name: 'tourFocus', value: { nodes: [nodeTwo], links: [link] } },
            { name: 'tourNodeColors', value: { n2: '#2563eb' } },
            { name: 'tourNodeOpacities', value: {} },
            { name: 'tourLinkColors', value: {} },
            { name: 'tourLinkOpacities', value: {} },
            { name: 'tourLinkContext', value: { ids: { l2: true } } },
            { name: 'tourEmphasis', value: { nodes: [], links: [] } },
            { name: 'tourLinkMode', value: 'exact' },
            { name: 'tourFocusActive', value: true },
        ]);

        renderer.setSemanticFocus({
            nodeIds: ['n2'],
            linkIds: ['l1'],
            contextLinkIds: [],
            nodeColors: { n2: '#2563eb' },
        });
        expect(calls.findLast((call) => call.name === 'tourLinkContext')?.value).toEqual({ ids: {} });
        renderer.setSemanticFocus();
        expect(calls.slice(-9)).toEqual([
            { name: 'tourFocusActive', value: false },
            { name: 'tourFocus', value: { nodes: [], links: [] } },
            { name: 'tourNodeColors', value: {} },
            { name: 'tourNodeOpacities', value: {} },
            { name: 'tourLinkColors', value: {} },
            { name: 'tourLinkOpacities', value: {} },
            { name: 'tourLinkContext', value: {} },
            { name: 'tourEmphasis', value: { nodes: [], links: [] } },
            { name: 'tourLinkMode', value: 'exact' },
        ]);
        renderer.dispose();
    });

    it('expands incident focus to neighboring nodes and links while exact focus stays closed', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const nodeOne = { id: 'n1' };
        const nodeTwo = { id: 'n2' };
        const link = { id: 'l1', data: { id: 'l1' }, source: 'n1', target: 'n2' };
        const nodeThree = { id: 'n3' };
        const nextHop = { id: 'l2', source: 'n2', target: 'n3' };
        const calls: Array<{ name: string; value: unknown }> = [];
        const viewer = {
            state: {
                network: { nodes: [nodeOne, nodeTwo, nodeThree], links: [link, nextHop] },
                selectedNodes: { nodes: [], links: [] },
                time: 0,
            },
            setParam: vi.fn((name: string, value: unknown) => calls.push({ name, value })),
        };
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({
            render: vi.fn(async () => viewer),
        }));

        await renderer.mount(network());
        renderer.setSemanticFocus({ nodeIds: ['n1'], linkIds: [], linkMode: 'incident' });
        expect(calls.findLast((call) => call.name === 'tourFocus')?.value).toEqual({
            nodes: [nodeOne, nodeTwo],
            links: [link],
        });

        renderer.setSemanticFocus({ nodeIds: ['n1'], linkIds: [], linkMode: 'exact' });
        expect(calls.findLast((call) => call.name === 'tourFocus')?.value).toEqual({
            nodes: [nodeOne],
            links: [],
        });
        renderer.dispose();
    });

    it('passes complete inline spec and preserves viewer object identity for selection', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const calls: Array<{ name: string; value: unknown }> = [];
        const viewerState = {
            network: {
                nodes: [{ id: 'n1' }, { id: 'n2' }],
                links: [{ id: 0, data: { id: 'l1' } }],
            },
            selectedNodes: { nodes: [], links: [] },
            time: 0,
        };
        const viewer = {
            state: viewerState,
            setParam: vi.fn((name: string, value: unknown) => calls.push({ name, value })),
            handler: { handlers: () => [] },
        };
        const render = vi.fn(async (_template: unknown, params: Record<string, unknown>, id: string) => {
            expect(id).toMatch(/^network-direct-/);
            expect(params.dataDefinition).toContain('nodes');
            expect(params.networksDefinition).toContain('source_id');
            expect(params.nodeAttributes).toEqual(['degree']);
            expect(params.linkTypeFilter).toEqual([]);
            return viewer;
        });
        const runtime: NetPanoramaRuntime = { render };
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => runtime);

        await renderer.mount(network());
        renderer.setSelection(['n1'], ['l1']);
        expect(calls).toHaveLength(1);
        expect(calls[0].name).toBe('selectedNodes');
        expect(calls[0].value).toEqual({
            nodes: [viewerState.network.nodes[0]],
            links: [viewerState.network.links[0]],
        });
        renderer.setTimeRange(Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 3));
        expect(calls[1]).toEqual({ name: 'time', value: [Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 3)] });
        renderer.setLinkTypeFilter(['mail']);
        expect(calls[2]).toEqual({ name: 'linkTypeFilter', value: ['mail'] });
        renderer.setNodeColorOverrides({ n1: '#a6cee3' });
        expect(calls[3]).toEqual({ name: 'nodeClusterColors', value: { n1: '#a6cee3' } });
        renderer.dispose();
    });

    it('initializes the time parameter to the full network range so every event link is visible', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const render = vi.fn(async (_template: unknown, params: Record<string, unknown>) => ({
            state: {
                network: { nodes: [{ id: 'n1' }], links: [] },
                selectedNodes: { nodes: [], links: [] },
                time: 0,
            },
            setParam: vi.fn(),
        }));

        await new DirectRenderer({ containerId: 'network' }, async () => ({ render })).mount(network());

        expect(render.mock.calls[0][1]).toEqual(
            expect.objectContaining({
                time: [Date.UTC(2020, 0, 2), Date.UTC(2020, 0, 2)],
            }),
        );
    });

    it('does not resend unchanged external interaction parameters', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const calls: Array<{ name: string; value: unknown }> = [];
        const viewer = {
            state: {
                network: {
                    nodes: [{ id: 'n1' }, { id: 'n2' }],
                    links: [{ id: 0, data: { id: 'l1' } }],
                },
                selectedNodes: { nodes: [], links: [] },
                time: 0,
            },
            setParam: vi.fn((name: string, value: unknown) => calls.push({ name, value })),
        };
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({
            render: vi.fn(async () => viewer),
        }));

        await renderer.mount(network());
        renderer.setSelection(['n1'], ['l1']);
        renderer.setSelection(['n1'], ['l1']);
        renderer.setTimeRange(Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 3));
        renderer.setTimeRange(Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 3));
        renderer.setNodeColorOverrides({ n1: '#a6cee3' });
        renderer.setNodeColorOverrides({ n1: '#a6cee3' });

        expect(calls).toEqual([
            {
                name: 'selectedNodes',
                value: {
                    nodes: [viewer.state.network.nodes[0]],
                    links: [viewer.state.network.links[0]],
                },
            },
            { name: 'time', value: [Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 3)] },
            { name: 'nodeClusterColors', value: { n1: '#a6cee3' } },
        ]);
        renderer.dispose();
    });

    it('marks the runtime controls host without changing the visualization surface', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const controls = element('controls');
        const vegaDiv = element('vega-surface');
        const viewer = {
            state: {
                network: { nodes: [{ id: 'n1' }], links: [] },
                selectedNodes: { nodes: [], links: [] },
                time: 0,
            },
            setParam: vi.fn(),
            vegaDiv,
        };
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({
            render: vi.fn(async () => {
                root.children[root.children.length - 1].appendChild(controls);
                return viewer;
            }),
        }));

        await renderer.mount(network());

        expect((controls as any).className).toContain('vistorian-controls');
        expect((vegaDiv as any).className).toContain('vistorian-graph-surface');
        expect((vegaDiv as any).className || '').not.toContain('vistorian-controls');
        renderer.dispose();
    });

    it('reapplies an external command after the user changes selection or time', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        let callbacks!: Record<string, (value: unknown) => void>;
        const setParam = vi.fn();
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({
            render: vi.fn(async (_template, _params, _id, options) => {
                callbacks = options.paramCallbacks;
                return {
                    state: {
                        network: { nodes: [{ id: 'n1' }, { id: 'n2' }], links: [] },
                        selectedNodes: { nodes: [], links: [] },
                        time: 0,
                    },
                    setParam,
                };
            }),
        }));
        await renderer.mount(network());
        renderer.setSelection(['n1']);
        renderer.setTimeRange(1, 3);
        callbacks.selectedNodes({ nodes: [{ id: 'n2' }], links: [] });
        callbacks.time([2, 3]);
        renderer.setSelection(['n1']);
        renderer.setTimeRange(1, 3);
        expect(setParam.mock.calls.map(([name]) => name)).toEqual(['selectedNodes', 'time', 'selectedNodes', 'time']);
        renderer.dispose();
    });

    it.each(['before', 'during'])(
        'uses terminology set %s mount and updates the live legend without changing graph state',
        async (timing) => {
            const root = container();
            vi.stubGlobal('document', { getElementById: () => root, createElement: element });
            const legend = legendSurface();
            const setParam = vi.fn();
            const render = vi.fn(async () => ({
                state: { network: network(), selectedNodes: { nodes: [], links: [] }, time: 0 },
                vegaDiv: legend.surface,
                setParam,
            }));
            const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({ render }));
            try {
                const terms = { ...defaultTerminology, link: 'flow' };
                if (timing === 'before') renderer.setTerminology(terms);
                const mounting = renderer.mount(network());
                if (timing === 'during') renderer.setTerminology(terms);
                await mounting;

                const header = legend.widget.firstElementChild;
                expect(header.children[0].textContent).toBe('Flow type');
                expect(header['aria-label']).toBe('Flow type, all types shown');
                const [actions, hint] = legend.body.children;
                expect(actions.children[0]['aria-label']).toBe('Show all flow types');
                expect(actions.children[1]['aria-label']).toBe('Clear flow type selection');
                expect(hint.title).toContain('Filtering flows');
                expect(legend.svg['aria-label']).toBe('Flow types to show');
                renderer.setLinkTypeFilter(['Link']);
                const row = legend.svg.children[0];
                expect(row['aria-checked']).toBe('true');
                renderer.setTerminology({ ...terms, link: '<b>edge</b>' });
                expect(header.children[0].textContent).toBe('<b>edge</b> type');
                expect(header['aria-label']).toBe('<b>edge</b> type, 1 of 2 selected');
                expect(legend.svg.children[0]).toBe(row);
                expect(row.dataset.linkType).toBe('Link');
                expect(row['aria-label']).toBe('Link');
                legend.replaceSvg();
                expect(legend.svg['aria-label']).toBe('<b>edge</b> types to show');
                expect(legend.svg.children[0]['aria-checked']).toBe('true');
                expect(render).toHaveBeenCalledOnce();
                expect(setParam.mock.calls).toEqual([['linkTypeFilter', ['Link'], false]]);
            } finally {
                renderer.dispose();
                vi.unstubAllGlobals();
            }
        },
    );

    it('queues link type filters until the viewer is ready and clears them on remount', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const setParam = vi.fn();
        const render = vi.fn(async (_template: unknown, _params: Record<string, unknown>) => {
            return {
                state: {
                    network: { nodes: [{ id: 'n1' }], links: [] },
                    selectedNodes: { nodes: [], links: [] },
                    time: 0,
                },
                setParam,
            };
        });
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({ render }));
        renderer.setLinkTypeFilter(['Finance']);
        await renderer.mount(network());
        expect(setParam).toHaveBeenCalledWith('linkTypeFilter', ['Finance'], false);
        await renderer.mount(network());
        expect(render).toHaveBeenLastCalledWith(
            expect.anything(),
            expect.objectContaining({ linkTypeFilter: [] }),
            expect.any(String),
            expect.anything(),
        );
        renderer.dispose();
    });

    it('queues the latest inactive nodes, clears them independently and starts fresh on remount', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        const setParam = vi.fn();
        const render = vi.fn(async () => ({
            state: { network: network(), selectedNodes: { nodes: [], links: [] }, time: 0 },
            setParam,
        }));
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({ render }));
        renderer.setTemporalInactiveNodes(['n1']);
        renderer.setTemporalInactiveNodes(['n2']);
        await renderer.mount(network());
        renderer.setTemporalInactiveNodes(['n2']);
        expect(setParam.mock.calls).toEqual([['temporalInactiveNodes', { n2: true }, false]]);
        renderer.setTemporalInactiveNodes([]);
        expect(setParam).toHaveBeenLastCalledWith('temporalInactiveNodes', {}, false);
        renderer.setTemporalInactiveNodes(['n1']);
        setParam.mockClear();
        await renderer.mount(network());
        expect(setParam).not.toHaveBeenCalled();
        renderer.dispose();
    });

    it('queues selection halos until the viewer is ready and does not resend unchanged ones', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const setParam = vi.fn();
        const render = vi.fn(async () => ({
            state: {
                network: { nodes: [{ id: 'n1' }, { id: 'n2' }], links: [] },
                selectedNodes: { nodes: [], links: [] },
                time: 0,
            },
            setParam,
        }));
        const haloCalls = () => setParam.mock.calls.filter(([name]) => name === 'selectionHaloColors');
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({ render }));
        renderer.setSelectionHalos({ n1: 'rgba(49, 109, 162, 0.2)', n2: '' });
        expect(haloCalls()).toEqual([]);
        await renderer.mount(network());
        expect(haloCalls()).toEqual([['selectionHaloColors', { n1: 'rgba(49, 109, 162, 0.2)' }, false]]);
        renderer.setSelectionHalos({ n1: 'rgba(49, 109, 162, 0.2)' });
        expect(haloCalls()).toHaveLength(1);
        renderer.setSelectionHalos({});
        expect(haloCalls().at(-1)).toEqual(['selectionHaloColors', {}, false]);
        renderer.dispose();
    });

    it('clips the direct runtime mount so its SVG cannot intercept caption controls', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: vi.fn(() => root),
            createElement: (tag: string) => element(tag),
        };
        const viewer = {
            state: {
                network: { nodes: [{ id: 'n1' }], links: [] },
                selectedNodes: { nodes: [], links: [] },
                time: 0,
            },
            setParam: vi.fn(),
        };
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({
            render: vi.fn(async () => viewer),
        }));

        await renderer.mount(network());

        expect((root as any).style.position).toBe('relative');
        expect((root as any).style.overflow).toBe('hidden');
        expect((root as any).children[0].style.position).toBe('relative');
        expect((root as any).children[0].style.overflow).toBe('hidden');
        renderer.dispose();
    });

    it('notifies callbacks for viewer selections and tears down late work after dispose', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        let resolveRender!: (value: unknown) => void;
        const renderPromise = new Promise((resolve) => {
            resolveRender = resolve;
        });
        const onSelection = vi.fn();
        const runtime: NetPanoramaRuntime = {
            render: vi.fn(async (_template, _params, _id, options) => {
                await renderPromise;
                (options as { paramCallbacks: Record<string, (value: unknown) => void> }).paramCallbacks.selectedNodes({
                    nodes: [{ id: 'n1' }],
                    links: [],
                });
                return {
                    state: {
                        network: { nodes: [{ id: 'n1' }], links: [] },
                        selectedNodes: { nodes: [], links: [] },
                        time: 0,
                    },
                    setParam: vi.fn(),
                };
            }),
        };
        const renderer = new DirectRenderer({ containerId: 'network', onSelection }, async () => runtime);
        const mounting = renderer.mount(network());
        renderer.dispose();
        resolveRender(undefined);
        await expect(mounting).rejects.toThrow(/disposed/i);
        expect(onSelection).not.toHaveBeenCalled();
        expect(root.innerHTML).toBe('');
    });

    it('forwards user selection and time callbacks as canonical IDs and UTC milliseconds', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        const onSelection = vi.fn();
        const onTimeRange = vi.fn();
        const runtime: NetPanoramaRuntime = {
            render: vi.fn(async (_template, _params, _id, options) => {
                options.paramCallbacks.selectedNodes({ nodes: [{ id: 'n2' }], links: [] });
                options.paramCallbacks.time([
                    new Date('2020-01-01T00:00:00.000Z'),
                    new Date('2020-01-03T00:00:00.000Z'),
                ]);
                return {
                    state: {
                        network: { nodes: [{ id: 'n2' }], links: [] },
                        selectedNodes: { nodes: [], links: [] },
                        time: 0,
                    },
                    setParam: vi.fn(),
                };
            }),
        };
        await new DirectRenderer({ containerId: 'network', onSelection, onTimeRange }, async () => runtime).mount(
            network(),
        );
        expect(onSelection).toHaveBeenCalledWith(['n2']);
        expect(onTimeRange).toHaveBeenCalledWith([Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 3)]);
    });

    it('rejects a missing container and an empty viewer result', async () => {
        (globalThis as { document?: unknown }).document = {
            getElementById: () => null,
            createElement: (tag: string) => element(tag),
        };
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({ render: vi.fn() }));
        await expect(renderer.mount(network())).rejects.toThrow(/container/i);

        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        const empty = new DirectRenderer({ containerId: 'network' }, async () => ({
            render: vi.fn(async () => undefined),
        }));
        await expect(empty.mount(network())).rejects.toThrow(/viewer|svg/i);
    });

    it('requires selection and time parameters and a nonempty network', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        const missingCapabilities = new DirectRenderer({ containerId: 'network' }, async () => ({
            render: vi.fn(async () => ({
                state: { network: { nodes: [{ id: 'n1' }], links: [] } },
                setParam: vi.fn(),
            })),
        }));
        await expect(missingCapabilities.mount(network())).rejects.toThrow(/selection|time|capabil/i);
        expect((root as any).dataset.vistorianDirectStatus).toBe('error');

        const emptyNetwork = new DirectRenderer({ containerId: 'network' }, async () => ({
            render: vi.fn(async () => ({
                state: {
                    network: { nodes: [], links: [] },
                    selectedNodes: { nodes: [], links: [] },
                    time: 0,
                },
                setParam: vi.fn(),
            })),
        }));
        await expect(emptyNetwork.mount(network())).rejects.toThrow(/empty|network/i);
        expect((root as any).dataset.vistorianDirectNodeCount).toBe('0');

        const inputEmpty = { ...network(), nodes: [], links: [] };
        const render = vi.fn();
        const inputEmptyRenderer = new DirectRenderer({ containerId: 'network' }, async () => ({ render }));
        await expect(inputEmptyRenderer.mount(inputEmpty)).rejects.toThrow(/empty|network/i);
        expect(render).not.toHaveBeenCalled();
    });

    it('isolates overlapping mounts and their queued commands even if the old viewer resolves last', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        const firstViewer = {
            setParam: vi.fn(),
            dispose: vi.fn(),
            state: { network: { nodes: [{ id: 'n1' }], links: [] }, selectedNodes: { nodes: [], links: [] }, time: 0 },
        };
        const secondViewer = {
            setParam: vi.fn(),
            state: { network: { nodes: [{ id: 'n2' }], links: [] }, selectedNodes: { nodes: [], links: [] }, time: 0 },
        };
        const resolves: Array<(value: unknown) => void> = [];
        const ids: string[] = [];
        const runtime: NetPanoramaRuntime = {
            render: vi.fn(async (_template, _params, id) => {
                ids.push(id);
                return await new Promise((resolve) => resolves.push(resolve));
            }),
        };
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => runtime);
        const first = renderer.mount(network());
        await Promise.resolve();
        await Promise.resolve();
        renderer.setSelection(['n1']);
        renderer.setSemanticFocus({ nodeIds: ['n1'], linkIds: [] });
        renderer.setNodeColorOverrides({ n1: '#333' });
        renderer.setSelectionHalos({ n1: '#abc' });
        renderer.setTimeRange(1, 2);
        renderer.setTemporalInactiveNodes(['n1']);
        renderer.setLinkTypeFilter(['old']);
        const second = renderer.mount({ ...network(), id: 'replacement' });
        renderer.setSelection(['n2']);
        await Promise.resolve();
        await Promise.resolve();
        expect(ids).toHaveLength(2);
        expect(ids[0]).not.toBe(ids[1]);
        resolves[1](secondViewer);
        await second;
        expect(root.children).toHaveLength(1);
        expect(root.children[0].id).toBe(ids[1]);
        resolves[0](firstViewer);
        await expect(first).rejects.toThrow(/disposed/i);
        expect(root.children).toHaveLength(1);
        expect(root.children[0].id).toBe(ids[1]);
        expect(firstViewer.dispose).toHaveBeenCalledOnce();
        expect(firstViewer.setParam).not.toHaveBeenCalled();
        expect(secondViewer.setParam.mock.calls).toEqual([
            ['selectedNodes', { nodes: [secondViewer.state.network.nodes[0]], links: [] }, false],
        ]);
        expect(runtime.render).toHaveBeenLastCalledWith(
            expect.anything(),
            expect.objectContaining({ nodeClusterColors: {}, linkTypeFilter: [] }),
            ids[1],
            expect.anything(),
        );
        renderer.dispose();
    });

    it('cancels pending timeout wrappers when disposed', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        const never = new Promise<NetPanoramaRuntime>(() => undefined);
        const renderer = new DirectRenderer({ containerId: 'network', timeoutMs: 60_000 }, async () => never);
        const mounting = renderer.mount(network());
        await Promise.resolve();
        renderer.dispose();
        await expect(mounting).rejects.toThrow(/disposed/i);
        expect((root as any).dataset.vistorianDirectStatus).toBe('disposed');
    });

    it('coalesces resize work and preserves the viewer transform and dimensions', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        const resize = vi.fn();
        const render = vi.fn();
        const viewer = {
            state: { network: { nodes: [{ id: 'n1' }], links: [] }, selectedNodes: { nodes: [], links: [] }, time: 0 },
            renderer: { resize, render },
            sceneGraph: {},
            _transform: { x: 12, y: -4, k: 1.75 },
            setParam: vi.fn(),
        };
        const rafs: FrameRequestCallback[] = [];
        const oldWindow = (globalThis as any).window;
        const oldResizeObserver = (globalThis as any).ResizeObserver;
        (globalThis as any).ResizeObserver = undefined;
        (globalThis as any).window = {
            requestAnimationFrame: (callback: FrameRequestCallback) => {
                rafs.push(callback);
                return rafs.length;
            },
            cancelAnimationFrame: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        };
        try {
            const renderer = new DirectRenderer({ containerId: 'network' }, async () => ({
                render: vi.fn(async () => viewer),
            }));
            await renderer.mount(network());
            (root.getBoundingClientRect as any) = () => ({ width: 800, height: 500 });
            (globalThis as any).window.dispatchEvent = vi.fn();
            const listener = (globalThis as any).window.addEventListener.mock.calls[0][1] as () => void;
            listener();
            listener();
            expect(rafs).toHaveLength(1);
            rafs.shift()?.(0);
            expect((viewer as any).width).toBe(800);
            expect((viewer as any).height).toBe(500);
            expect(resize).toHaveBeenCalledWith(800, 500, [12, -4], 1.75);
            expect(render).toHaveBeenCalledWith(viewer.sceneGraph);
            renderer.dispose();
        } finally {
            (globalThis as any).window = oldWindow;
            (globalThis as any).ResizeObserver = oldResizeObserver;
        }
    });

    it('clears queued selection and time values after the mount that consumes them', async () => {
        const root = container();
        (globalThis as { document?: unknown }).document = {
            getElementById: () => root,
            createElement: (tag: string) => element(tag),
        };
        const firstSetParam = vi.fn();
        const secondSetParam = vi.fn();
        const viewers = [
            {
                state: {
                    network: { nodes: [{ id: 'n1' }], links: [] },
                    selectedNodes: { nodes: [], links: [] },
                    time: 0,
                },
                setParam: firstSetParam,
            },
            {
                state: {
                    network: { nodes: [{ id: 'n2' }], links: [] },
                    selectedNodes: { nodes: [], links: [] },
                    time: 0,
                },
                setParam: secondSetParam,
            },
        ];
        const runtime: NetPanoramaRuntime = {
            render: vi.fn(async () => viewers.shift()),
        };
        const renderer = new DirectRenderer({ containerId: 'network' }, async () => runtime);
        renderer.setSelection(['n1']);
        renderer.setTimeRange(Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 3));
        await renderer.mount(network());
        expect(firstSetParam).toHaveBeenCalledTimes(2);
        await renderer.mount(network());
        expect(secondSetParam).not.toHaveBeenCalled();
        renderer.dispose();
    });
});
