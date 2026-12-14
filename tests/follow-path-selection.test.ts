import { describe, expect, it, vi } from 'vitest';
import { PickingType } from '@flowmap.gl/core';
import GeoFlow from '../src/components/GeoFlow';
import { LinkItem, NodeItem } from '../src/interfaces';

const nodes: NodeItem[] = [
    { _nid: 0, id: 'a', name: 'A', lon: 4, lat: 52 },
    { _nid: 1, id: 'b', name: 'B', lon: 5, lat: 53 },
];

const links: LinkItem[] = [{ id: 'a-b', origin: 'a', dest: 'b', weight: 1 }];
const extensionLinks: LinkItem[] = [
    { id: 'a-b', origin: 'a', dest: 'b', weight: 1 },
    { id: 'b-c', origin: 'b', dest: 'c', weight: 1 },
];

describe('Follow a Path selection rendering', () => {
    it.each([['a'], ['a', 'b']])('highlights every draft node without a tour slide: %j', (...ids) => {
        const pathIds = ids as string[];
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: pathIds,
            mapDrawingControlVisible: true,
            slideName: '',
            pathModeActive: true,
            selectionMode: 'path',
            tourSelection: { kind: 'path', nodeIds: pathIds },
            onNodeSelectionChange: () => undefined,
        });
        const layers = view.getSlideLayers('', nodes, links, pathIds, { kind: 'path', nodeIds: pathIds });
        const pathLayer = layers.find((layer) => layer.props.id === 'geo-flow-path-current-layer');
        expect(pathLayer?.props.selectedLocationIds).toEqual([pathIds[pathIds.length - 1]]);
        expect(pathLayer?.props.opacity).toBe(1);
    });

    it('keeps the full network pickable before the first path node is selected', () => {
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: [],
            mapDrawingControlVisible: false,
            slideName: 'path-node-count',
            selectionMode: 'path',
            tourSelection: { kind: 'path', nodeIds: [] },
            onNodeSelectionChange: () => undefined,
        });

        const layers = view.getSlideLayers('path-node-count', nodes, links, [], {
            kind: 'path',
            nodeIds: [],
        });
        const interactiveLayer = layers.find((layer) => layer.props.id === 'geo-flow-path-layer');

        expect(interactiveLayer?.props.pickable).toBe(true);
        expect(interactiveLayer?.props.flows).toEqual(links);
    });

    it('keeps adjacent links pickable so the path can be extended', () => {
        const view = new GeoFlow({
            locations: [...nodes, { _nid: 2, id: 'c', name: 'C', lon: 6, lat: 54 }],
            flows: extensionLinks,
            selectedLocationIds: ['a', 'b'],
            mapDrawingControlVisible: false,
            slideName: 'path-node-count',
            selectionMode: 'path',
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
            onNodeSelectionChange: () => undefined,
        });

        const layers = view.getSlideLayers(
            'path-node-count',
            [...nodes, { _nid: 2, id: 'c', name: 'C', lon: 6, lat: 54 }],
            extensionLinks,
            ['a', 'b'],
            { kind: 'path', nodeIds: ['a', 'b'] },
        );
        const interactiveLayer = layers.find((layer) => layer.props.id === 'geo-flow-path-layer');

        expect(interactiveLayer?.props.flows).toEqual(extensionLinks);
    });

    it('highlights only the next path candidates in dedicated path mode', () => {
        const locations = [...nodes, { _nid: 2, id: 'c', name: 'C', lon: 6, lat: 54 }];
        const view = new GeoFlow({
            locations,
            flows: extensionLinks,
            selectedLocationIds: ['a', 'b'],
            mapDrawingControlVisible: false,
            slideName: 'path-node-count',
            selectionMode: 'path',
            pathModeActive: true,
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
            onNodeSelectionChange: () => undefined,
        });

        const layers = view.getSlideLayers('path-node-count', locations, extensionLinks, ['a', 'b'], {
            kind: 'path',
            nodeIds: ['a', 'b'],
        });

        const candidateLayer = layers.find((layer) => layer.props.id === 'geo-flow-path-candidate-layer');
        expect(candidateLayer?.props.selectedLocationIds).toEqual(['c']);
    });

    it('routes map clicks to the dedicated path callback', () => {
        const onPathNodeSelect = vi.fn();
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: [],
            mapDrawingControlVisible: false,
            slideName: 'path-node-count',
            selectionMode: 'path',
            pathModeActive: true,
            tourSelection: { kind: 'path', nodeIds: [] },
            onNodeSelectionChange: () => undefined,
            onPathNodeSelect,
        });
        view.setState = ((_update: unknown, callback?: () => void) => callback?.()) as any;

        view.handleFlowMapClick({ type: PickingType.LOCATION, object: nodes[0] } as any);

        expect(onPathNodeSelect).toHaveBeenCalledWith('a');
    });

    it('toggles dedicated path mode from the map control callback', () => {
        const onPathModeChange = vi.fn();
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: [],
            mapDrawingControlVisible: true,
            slideName: 'path-node-count',
            selectionMode: 'path',
            pathModeActive: false,
            tourSelection: { kind: 'path', nodeIds: [] },
            onNodeSelectionChange: () => undefined,
            onPathModeChange,
        });
        view.setState = ((_update: unknown, callback?: () => void) => callback?.()) as any;

        view.handlePathModeButtonClick();

        expect(onPathModeChange).toHaveBeenCalledWith(true);
    });

    it('switches from path mode to polygon selection without disabling the polygon tool', () => {
        const onPathModeChange = vi.fn();
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: ['a'],
            mapDrawingControlVisible: true,
            slideName: '',
            selectionMode: 'path',
            pathModeActive: true,
            tourSelection: { kind: 'path', nodeIds: ['a'] },
            onNodeSelectionChange: () => undefined,
            onPathModeChange,
        });
        view.setState = ((_update: unknown, callback?: () => void) => callback?.()) as any;

        view.handleNodeSelectionButtonClick();

        expect(onPathModeChange).toHaveBeenCalledWith(false);
    });

    it('exits path mode from the map cancel control while preserving the draft', () => {
        const onPathModeChange = vi.fn();
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: ['a'],
            mapDrawingControlVisible: true,
            slideName: 'path-node-count',
            selectionMode: 'path',
            pathModeActive: true,
            tourSelection: { kind: 'path', nodeIds: ['a'] },
            onNodeSelectionChange: () => undefined,
            onPathModeChange,
        });
        view.setState = ((_update: unknown, callback?: () => void) => callback?.()) as any;

        view.handleCancelSelectionButtonClick();

        expect(onPathModeChange).toHaveBeenCalledWith(false);
    });

    it('exits path mode when Escape is pressed', () => {
        const onPathModeChange = vi.fn();
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: ['a'],
            mapDrawingControlVisible: true,
            slideName: 'path-node-count',
            selectionMode: 'path',
            pathModeActive: true,
            tourSelection: { kind: 'path', nodeIds: ['a'] },
            onNodeSelectionChange: () => undefined,
            onPathModeChange,
        });
        view.setState = ((_update: unknown, callback?: () => void) => callback?.()) as any;

        const preventDefault = vi.fn();
        view.handleKeyDown({ key: 'Escape', preventDefault } as any);

        expect(preventDefault).toHaveBeenCalled();
        expect(onPathModeChange).toHaveBeenCalledWith(false);
    });

    it('uses orange build layers and a gray network while path mode is active', () => {
        const locations = [...nodes, { _nid: 2, id: 'c', name: 'C', lon: 6, lat: 54 }];
        const flows = [...links, { id: 'b-c', origin: 'b', dest: 'c', weight: 1 }];
        const view = new GeoFlow({
            locations,
            flows,
            selectedLocationIds: ['a', 'b'],
            mapDrawingControlVisible: false,
            slideName: 'path-node-count',
            selectionMode: 'path',
            pathModeActive: true,
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
            onNodeSelectionChange: () => undefined,
        });

        const layers = view.getSlideLayers('path-node-count', locations, flows, ['a', 'b'], {
            kind: 'path',
            nodeIds: ['a', 'b'],
        });
        const backgroundLayer = layers.find((layer) => layer.props.id === 'geo-flow-path-build-background-layer');
        const selectedLayer = layers.find((layer) => layer.props.id === 'geo-flow-path-build-selected-layer');
        const candidateLayer = layers.find((layer) => layer.props.id === 'geo-flow-path-candidate-layer');

        expect(backgroundLayer?.props.colors.locationCircles.inner).toBe('#b3bac5');
        expect(selectedLayer?.props.colors.locationCircles.inner).toBe('#d9822b');
        expect(candidateLayer?.props.colors.locationCircles.inner).toBe('#f6c27a');
        expect(selectedLayer?.props.selectedLocationIds).toEqual(['a', 'b']);
        expect(candidateLayer?.props.selectedLocationIds).toEqual(['c']);
    });

    it('keeps the final path in the route steel after path mode ends', () => {
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: ['a', 'b'],
            mapDrawingControlVisible: false,
            slideName: 'path-node-count',
            selectionMode: 'path',
            pathModeActive: false,
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
            onNodeSelectionChange: () => undefined,
        });

        const layers = view.getSlideLayers('path-node-count', nodes, links, ['a', 'b'], {
            kind: 'path',
            nodeIds: ['a', 'b'],
        });
        const focusLayer = layers.find((layer) => layer.props.id === 'geo-flow-path-focus-layer');

        expect(focusLayer?.props.colors.locationCircles.inner).toBe('#316da2');
    });

    it('renders the completed path when the previous slide was not a path slide', () => {
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: ['a', 'b'],
            mapDrawingControlVisible: false,
            slideName: 'node-number',
            selectionMode: 'path',
            pathModeActive: false,
            tourSelection: { kind: 'path', nodeIds: ['a', 'b'] },
            onNodeSelectionChange: () => undefined,
        });

        const layers = view.getSlideLayers('node-number', nodes, links, ['a', 'b'], {
            kind: 'path',
            nodeIds: ['a', 'b'],
        });

        expect(layers.some((layer) => layer.props.id === 'geo-flow-path-focus-layer')).toBe(true);
    });

    it('keeps a one-node draft visibly selected after leaving build mode', () => {
        const view = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: ['a'],
            mapDrawingControlVisible: false,
            slideName: 'node-number',
            selectionMode: 'path',
            pathModeActive: false,
            tourSelection: { kind: 'path', nodeIds: ['a'] },
            onNodeSelectionChange: () => undefined,
        });

        const layers = view.getSlideLayers('node-number', nodes, links, ['a'], {
            kind: 'path',
            nodeIds: ['a'],
        });
        const focusLayer = layers.find((layer) => layer.props.id === 'geo-flow-path-focus-layer');

        expect(focusLayer?.props.selectedLocationIds).toEqual(['a']);
        expect(focusLayer?.props.colors.locationCircles.inner).toBe('#316da2');
    });
});
