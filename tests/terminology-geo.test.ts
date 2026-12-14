import { PickingType, type FlowLayerPickingInfo } from '@flowmap.gl/core';
import { message } from 'antd';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { defaultTerminology } from '../src/tour/terminology';
import { elements } from './helpers/elements';

const locations = [
    { _nid: 0, id: 'Node', name: 'Link Network', lon: 4, lat: 52 },
    { _nid: 1, id: 'Weight', name: 'Node', lon: 5, lat: 53 },
];
const flow = { _lid: 0, origin: 'Node', dest: 'Weight', weight: 12 };
const pick = { type: PickingType.LOCATION, object: locations[0] } as FlowLayerPickingInfo;

function createMap() {
    const map = new GeoFlow({
        locations,
        flows: [flow],
        selectedLocationIds: [],
        mapDrawingControlVisible: true,
        slideName: '',
        terminology: { ...defaultTerminology, node: 'city', link: 'flow', weight: 'cost', network: 'dataset' },
        onNodeSelectionChange: vi.fn(),
        onResetSelection: vi.fn(),
    });
    map.setState = (update, done) => {
        Object.assign(map.state, update);
        done?.();
    };
    return map;
}

afterEach(() => vi.restoreAllMocks());

it('labels map weights while keeping location names and endpoint IDs intact', () => {
    const map = createMap();
    map.handleFlowMapHover(pick);
    const location = renderToStaticMarkup(map.renderTooltip()!);
    expect(location).toContain('Name: Link Network');
    expect(location).toContain('ID: Node');
    map.handleFlowMapHover({ type: PickingType.FLOW, object: flow } as FlowLayerPickingInfo);
    const edge = renderToStaticMarkup(map.renderTooltip()!);
    expect(edge).toContain('Origin: Node');
    expect(edge).toContain('Destination: Weight');
    expect(edge).toContain('Cost: 12');
});

it('keeps click IDs and reports singular and plural lasso selections', () => {
    vi.spyOn(message, 'info').mockImplementation(() => undefined as any);
    const map = createMap();
    map.handleFlowMapClick(pick);
    expect(map.props.onNodeSelectionChange).toHaveBeenCalledWith(['Node'], 'click');
    expect(message.info).toHaveBeenLastCalledWith(expect.objectContaining({ content: 'Selected city ID: Node' }));
    for (const [xmax, content] of [
        [4.5, '1 city selected.'],
        [5.5, '2 cities selected.'],
    ] as const) {
        map.handleMapFeatureDrawn({
            type: 'Feature',
            properties: { renderType: 'Polygon', bbox: { xmin: 3, ymin: 51, xmax, ymax: 54 } },
            geometry: {
                type: 'Polygon',
                coordinates: [
                    [
                        [3, 51],
                        [xmax, 51],
                        [xmax, 54],
                        [3, 54],
                        [3, 51],
                    ],
                ],
            },
        });
        expect(message.info).toHaveBeenLastCalledWith(expect.objectContaining({ content }));
    }
});

it('keeps drawing help and the accessible reset action consistent', () => {
    const map = createMap();
    const help = () => {
        const title = elements(map.render()).find((el) => el.props.title?.props)?.props.title;
        return renderToStaticMarkup(title);
    };
    expect(help()).toContain('Use Reset city selection to clear selected cities.');
    map.handleNodeSelectionButtonClick();
    expect(help()).toContain('keeps your selected cities.');
    const reset = elements(map.render()).find((el) => el.props.title === 'Reset city selection');
    const button = reset?.props.children;
    expect(button.props['aria-label']).toBe('Reset city selection');
    button.props.onClick();
    expect(map.props.onResetSelection).toHaveBeenCalledOnce();
});
