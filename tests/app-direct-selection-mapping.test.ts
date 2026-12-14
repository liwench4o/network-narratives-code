import { View } from './helpers/viewer-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/components/ConfigurationResizable', () => ({ default: () => null }));
vi.mock('../src/components/PanelEditor', () => ({ default: () => null }));

import App from '../src/components/App';
import { marieNetwork } from './helpers/marie-data';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../src/vistorian/dataset';
import { toCanonicalNetwork } from '../src/vistorian/canonical-network';
import { DirectRenderer } from '../src/vistorian/direct-renderer';
import { createIdMapping, mapIds } from '../src/vistorian/id-mapping';
import { getPathCandidates } from '../src/path-selection';

const parsed = marieNetwork();
const canonical = toCanonicalNetwork(parsed);
const dataset = toVistorianDataSet(parsed);
const nodes = convertVistorianNodeData(dataset);
const links = convertVistorianLinkData(dataset);
const mapping = createIdMapping(
    canonical.nodes.map((node) => node.id),
    nodes.map((node) => node.id),
);

function setup() {
    const app = Object.create(App.prototype) as any;
    app.state = {
        nodeData: nodes,
        linkData: links,
        selectedWalkthrough: 'none',
        pathModeActive: true,
        pathDraftNodeIds: [],
        flowmapHighlightNodeIds: [],
        tourSelection: { kind: 'none', nodeIds: [] },
        datasetCapabilities: { hasDirectedLinks: true },
        selectionSnapshot: {
            latestNodeIds: [],
            latestSelectionSource: 'path',
            recentSubgraphs: [],
            pathDraftNodeIds: [],
            recentSelections: [],
        },
    };
    app.setState = (update: any, callback?: () => void) => {
        app.state = { ...app.state, ...(typeof update === 'function' ? update(app.state) : update) };
        callback?.();
    };
    app.vistorianHighlightNodeIds = [];
    app.bindDirectNetwork(canonical, nodes, links);
    const renderer = new DirectRenderer({
        containerId: 'network',
        onSelection: (ids) => app.handleNodeSelectionChange(mapIds(ids, mapping.externalToInternal), 'click'),
    });
    const view = new View(
        { parameters: [{ name: 'selectedNodes', network: 'network' }] },
        {
            paramCallbacks: {
                selectedNodes: (value: unknown) => (renderer as any).handleSelection(value, 0),
            },
        },
    );
    view.state = { network: canonical, selectedNodes: { nodes: [], links: [] } };
    // The runtime's setParam writes state synchronously before queuing a paint.
    view.setParam = (name: string, value: unknown) => {
        view.state[name] = value;
    };
    (renderer as any).viewer = view;
    app.directRenderer = renderer;
    const click = (externalId: string) =>
        view.editSelection('selectedNodes', { nodes: [externalId], links: [] }, 'toggle', 'network');
    const selectedIds = () => view.state.selectedNodes.nodes.map((node: { id: string }) => node.id);
    return { app, click, selectedIds, view };
}

describe('Marie Boucher direct-renderer selection mapping', () => {
    beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));
    afterEach(() => vi.restoreAllMocks());

    it('replaces the Ego center on a new click and toggles off the current person', () => {
        const { app, click, selectedIds } = setup();
        app.state.pathModeActive = false;
        app.state.selectedWalkthrough = 'ego-network-analysis';
        click('marie-node-2');
        click('marie-node-0');
        expect(app.state.tourSelection.nodeIds).toEqual(['0']);
        expect(app.state.selectionSnapshot.latestNodeIds).toEqual(['0']);
        expect(selectedIds()).toEqual(['marie-node-0']);
        click('marie-node-0');
        expect(app.state.selectionSnapshot.latestNodeIds).toEqual([]);
        expect(selectedIds()).toEqual([]);
    });

    it('returns to normal node picking after a path preview without losing the editable route', () => {
        const { app, click, selectedIds } = setup();
        click('marie-node-2');
        click('marie-node-0');
        app.handlePathModeChange(false);
        expect(app.getCanvasFocus('').slideName).toBe('path-node-count');
        click('marie-node-0');
        expect(app.getCanvasFocus('').slideName).toBe('');
        expect(app.state.selectionSnapshot.latestNodeIds).toEqual(['2']);
        expect(selectedIds()).toEqual(['marie-node-2']);
        app.handlePathModeChange(true);
        expect(selectedIds()).toEqual(['marie-node-2', 'marie-node-0']);
    });

    it.each([
        { path: ['2'], back: '2', prefix: ['2'], next: '3' },
        { path: ['2', '0'], back: '2', prefix: ['2'], next: '3' },
        { path: ['2', '0', '1'], back: '0', prefix: ['2', '0'], next: '3' },
        { path: ['2', '0'], back: '0', prefix: ['2', '0'], next: '1' },
    ])(
        'keeps the clicked stop in $path when returning to $back and accepts the next click',
        ({ path, back, prefix, next }) => {
            const { app, click, selectedIds, view } = setup();
            const external = (id: string) => mapping.internalToExternal.get(id)!;
            const write = vi.spyOn(view, 'setParam');
            const silentWrites = () =>
                write.mock.calls.filter(([key, , notify]) => key === 'selectedNodes' && notify === false);
            for (const id of path) click(external(id));
            expect(app.state.pathDraftNodeIds).toEqual(path);
            expect(silentWrites()).toHaveLength(0);

            click(external(back));
            expect(app.state.pathDraftNodeIds).toEqual(prefix);
            expect(selectedIds()).toEqual(prefix.map(external));
            expect(silentWrites()).toHaveLength(1);

            click(external(next));
            expect(app.state.selectionSnapshot.pathDraftNodeIds).toEqual([...prefix, next]);
            expect(selectedIds()).toEqual([...prefix, next].map(external));
            expect(silentWrites()).toHaveLength(1);
        },
    );

    it('can re-add Hubert after undoing the Marie-to-Hubert path step', () => {
        const { app, click, selectedIds } = setup();
        click('marie-node-2');
        click('marie-node-0');
        expect(app.state.pathDraftNodeIds).toEqual(['2', '0']);

        app.handleSelectionClear('undo');
        expect(selectedIds()).toEqual(['marie-node-2']);
        click('marie-node-0');

        expect(app.state.pathDraftNodeIds).toEqual(['2', '0']);
        expect(selectedIds()).toEqual(['marie-node-2', 'marie-node-0']);
    });

    it('restores canonical selected datums after rejecting a non-neighbour', () => {
        const { app, click, selectedIds } = setup();
        click('marie-node-2');
        click('marie-node-0');
        const candidates = new Set(getPathCandidates(['2', '0'], nodes, links, true).map((node) => node.nodeId));
        const invalid = nodes.find((node) => !['2', '0'].includes(node.id) && !candidates.has(node.id))!;

        click(mapping.internalToExternal.get(invalid.id)!);

        expect(app.state.pathDraftNodeIds).toEqual(['2', '0']);
        expect(selectedIds()).toEqual(['marie-node-2', 'marie-node-0']);
    });

    it('keeps the completed path selected when Build mode finishes', () => {
        const { app, click, selectedIds } = setup();
        click('marie-node-2');
        click('marie-node-0');

        app.handlePathModeChange(false);

        expect(app.state.tourSelection).toEqual({ kind: 'path', nodeIds: ['2', '0'] });
        expect(new Set(selectedIds())).toEqual(new Set(['marie-node-2', 'marie-node-0']));
    });
});
