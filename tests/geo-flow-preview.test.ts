import type FlowMapLayer from '@flowmap.gl/core';
import { expect, it } from 'vitest';
import GeoFlow from '../src/components/GeoFlow';
import { HighlightType, type LinkItem, type NodeItem } from '../src/interfaces';

function countReads<T>(rows: T[]) {
    let reads = 0;
    const data = new Proxy(rows, {
        get(target, key, receiver) {
            if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
            return Reflect.get(target, key, receiver);
        },
    });
    return { data, reads: () => reads };
}

function preview(selectedLocationIds: string[]) {
    const locations = countReads<NodeItem>(
        ['a', 'b', 'c', 'd'].map((id, _nid) => ({ _nid, id, name: id, lat: 52, lon: _nid })),
    );
    const flows = countReads<LinkItem>([
        { origin: 'a', dest: 'b', weight: 1 },
        { origin: 'c', dest: 'a', weight: 2 },
        { origin: 'a', dest: 'b', weight: 3 },
        { origin: 'b', dest: 'b', weight: 4 },
    ]);
    const map = new GeoFlow({
        locations: locations.data,
        flows: flows.data,
        selectedLocationIds,
        slideName: '',
        mapDrawingControlVisible: false,
        onNodeSelectionChange() {},
    });
    const render = (): FlowMapLayer[] => map.render().props.children[0].props.layers;
    return { map, locations, flows, render };
}

it('collects both preview roles in one pass and keeps parallel events, loops and input order', () => {
    const { map, locations, flows, render } = preview(['b', 'a']);
    const before = [locations.reads(), flows.reads()];
    const [, b, a] = render();
    expect(locations.reads() - before[0]).toBe(locations.data.length);
    expect(flows.reads() - before[1]).toBe(flows.data.length);
    expect(b.props.flows.map((link) => link.weight)).toEqual([1, 3, 4]);
    expect(a.props.flows.map((link) => link.weight)).toEqual([1, 2, 3]);
    const after = [locations.reads(), flows.reads()];
    map.state = { ...map.state, viewState: { ...map.state.viewState, zoom: 7 } };
    expect(render()[1].props.flows).toBe(b.props.flows);
    expect([locations.reads(), flows.reads()]).toEqual(after);

    Object.assign(map, { props: { ...map.props, selectedLocationIds: ['a', 'b', 'd'] } });
    expect(render()[1].props.flows.map((link) => link.weight)).toEqual([1, 3, 4]);
    Object.assign(map, { props: { ...map.props, flows: flows.data.slice(1) } });
    expect(render()[1].props.flows.map((link) => link.weight)).toEqual([3, 4]);
    Object.assign(map, { props: { ...map.props, locations: [...locations.data].reverse() } });
    expect(render()[1].props.locations.map((node: NodeItem) => node.id)).toEqual(['d', 'b', 'a']);
});

it('reuses hover membership while the rows are unchanged and drops a replaced event', () => {
    const { map, locations, flows, render } = preview([]);
    const first = flows.data[0];
    const last = flows.data[3];
    const hover = (flow: LinkItem) => {
        map.state = { ...map.state, highlight: { type: HighlightType.FLOW, flow } };
        return render()[0].props.highlightedFlow;
    };
    expect(hover(first)).toBe(first);
    const flowReads = flows.reads();
    expect(hover(last)).toBe(last);
    expect(flows.reads()).toBe(flowReads);
    Object.assign(map, { props: { ...map.props, flows: [{ ...last }] } });
    expect(hover(last)).toBeUndefined();
    const point = (locationId: string) => {
        map.state = { ...map.state, highlight: { type: HighlightType.LOCATION, locationId } };
        return render()[0].props.highlightedLocationId;
    };
    expect(point('a')).toBe('a');
    const nodeReads = locations.reads();
    expect(point('d')).toBe('d');
    expect(locations.reads()).toBe(nodeReads);
    Object.assign(map, { props: { ...map.props, locations: locations.data.slice(0, 1) } });
    expect(point('d')).toBeUndefined();
});
