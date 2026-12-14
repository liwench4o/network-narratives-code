import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PickingType } from '@flowmap.gl/core';
import { message } from 'antd';
import GeoFlow, { GeoFlowProps } from '../src/components/GeoFlow';
import { MapDrawingFeature } from '../src/components/MapDrawingEditor';
import { NodeItem } from '../src/interfaces';
import * as spatial from '../src/get-selection-locations';

const nodes: NodeItem[] = [
    { _nid: 0, id: 'a', name: 'A', lon: 4, lat: 52 },
    { _nid: 1, id: 'b', name: 'B', lon: 5, lat: 53 },
    { _nid: 2, id: 'c', name: 'C', lon: 6, lat: 54 },
    { _nid: 3, id: 'd', name: 'D', lon: 7, lat: 55 },
];

function makeView(selectionMode: GeoFlowProps['selectionMode'] = 'none') {
    const changes: { ids: string[]; source?: 'click' | 'lasso' }[] = [];
    const view = new GeoFlow({
        locations: nodes,
        flows: [],
        selectedLocationIds: [],
        mapDrawingControlVisible: true,
        slideName: '',
        selectionMode,
        onNodeSelectionChange: (ids, source) => {
            changes.push({ ids, source });
            // Apply the controlled selection that App sends back after each click.
            Object.assign(view, { props: { ...view.props, selectedLocationIds: ids } });
        },
    });
    view.setState = ((update: any, callback?: () => void) => {
        view.state = { ...view.state, ...update };
        callback?.();
    }) as any;
    const click = (id: string, timeStamp?: number) => {
        const info = { type: PickingType.LOCATION, object: nodes.find((node) => node.id === id) };
        const event = timeStamp === undefined ? undefined : { srcEvent: { timeStamp } };
        (view.handleFlowMapClick as any)(info, event);
    };
    return { view, changes, click };
}

const polygon: MapDrawingFeature = {
    type: 'Feature',
    properties: { renderType: 'Polygon', bbox: { xmin: 3.5, xmax: 5.5, ymin: 51.5, ymax: 53.5 } },
    geometry: {
        type: 'Polygon',
        coordinates: [
            [
                [3.5, 51.5],
                [5.5, 51.5],
                [5.5, 53.5],
                [3.5, 53.5],
                [3.5, 51.5],
            ],
        ],
    },
};

describe('map node click selection', () => {
    beforeEach(() => {
        // Ant Design's toast requires a browser; selection itself stays real.
        vi.spyOn(message, 'info').mockImplementation(() => undefined as any);
        vi.spyOn(console, 'log').mockImplementation(() => undefined);
    });
    afterEach(() => vi.restoreAllMocks());

    it.each(['none', 'two-nodes'] as const)('keeps the latest two clicks in %s mode', (mode) => {
        const { click, changes } = makeView(mode);
        click('a');
        click('b');
        click('c');

        expect(changes).toEqual([
            { ids: ['a'], source: 'click' },
            { ids: ['a', 'b'], source: 'click' },
            { ids: ['b', 'c'], source: 'click' },
        ]);
    });

    it.each(['none', 'two-nodes'] as const)('removes only the clicked selected node in %s mode', (mode) => {
        const { click, changes } = makeView(mode);
        click('a');
        click('b');
        click('a');

        expect(changes[2]).toEqual({ ids: ['b'], source: 'click' });
    });

    it('replaces the selected node during a one-node tour', () => {
        const { click, changes } = makeView('one-node');
        click('a');
        click('b');
        click('b');

        expect(changes).toEqual([
            { ids: ['a'], source: 'click' },
            { ids: ['b'], source: 'click' },
            { ids: [], source: 'click' },
        ]);
    });

    it('preserves ordered path extension beyond two nodes', () => {
        const { click, changes } = makeView('path');
        click('a');
        click('b');
        click('b');
        click('c');

        expect(changes.map((change) => change.ids)).toEqual([['a'], ['a', 'b'], ['a', 'b'], ['a', 'b', 'c']]);
    });

    it('does not select a map node while drawing a polygon', () => {
        const { view, click, changes } = makeView();
        view.handleNodeSelectionButtonClick();
        click('a', 100);

        expect(changes).toEqual([]);
    });

    it('ignores a delayed polygon-closing click after the drawing layer is removed', () => {
        const clock = vi.spyOn(performance, 'now').mockReturnValue(500);
        const { view, click, changes } = makeView();
        view.handleNodeSelectionButtonClick();
        view.handleMapFeatureDrawn(polygon);
        clock.mockReturnValue(900);
        click('b', 499);

        expect(view.state.mapDrawing).toBe(false);
        expect(changes).toEqual([{ ids: ['a', 'b'], source: 'lasso' }]);
    });

    it('accepts a fresh node click immediately after polygon selection', () => {
        const clock = vi.spyOn(performance, 'now').mockReturnValue(500);
        const { view, click, changes } = makeView('one-node');
        view.handleNodeSelectionButtonClick();
        view.handleMapFeatureDrawn(polygon);
        clock.mockReturnValue(501);
        click('c', 501);

        expect(changes).toEqual([
            { ids: ['a', 'b'], source: 'lasso' },
            { ids: ['c'], source: 'click' },
        ]);
    });

    it('builds the spatial index once per locations array and replaces it for new data', () => {
        const build = vi.spyOn(spatial, 'getLocationsTree');
        const { view, changes } = makeView();
        view.handleMapFeatureDrawn(polygon);
        view.handleMapFeatureDrawn(polygon);
        expect(build).toHaveBeenCalledOnce();
        Object.assign(view, { props: { ...view.props, locations: nodes.slice(1) } });
        view.handleMapFeatureDrawn(polygon);
        expect(build).toHaveBeenCalledTimes(2);
        expect(changes.map(({ ids }) => ids)).toEqual([['a', 'b'], ['a', 'b'], ['b']]);
    });
});
