import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { csvParse } from 'd3';
import { WebMercatorViewport } from '@deck.gl/core';
import { getViewStateForLocations } from '@flowmap.gl/react';
import type { NodeItem } from '../src/interfaces';
import { getFocusViewState, getOverviewViewState, MAX_FOCUS_ZOOM_IN } from '../src/map-focus';
import { INITIAL_VIEW_STATE } from '../src/constant';

function node(id: string, lon: unknown, lat: unknown): NodeItem {
    return { _nid: 0, id, name: id, lon, lat } as NodeItem;
}

const size: [number, number] = [1000, 600];
const nodes = [node('a', 4, 51), node('b', 7, 53), node('c', 5, 52)];
const overview = getOverviewViewState(nodes, size);

describe('map overview framing', () => {
    it('preserves the initial Netherlands framing with 10% geographic padding', () => {
        const commuters = csvParse(
            readFileSync(new URL('../assets/data/commuters/locations-commuters.csv', import.meta.url), 'utf8'),
        ).map((row) => node(row.id!, row.lon, row.lat));
        const previous = getViewStateForLocations(commuters, (entry) => [Number(entry.lon), Number(entry.lat)], size, {
            pad: 0.1,
        });
        const view = getOverviewViewState(commuters, size);
        expect(view.longitude).toBeCloseTo(previous.longitude, 5);
        expect(view.latitude).toBeCloseTo(previous.latitude, 5);
        expect(view.zoom).toBeCloseTo(previous.zoom, 5);
    });

    it('ignores missing coordinates without introducing a false point at zero', () => {
        const withInvalid = [...nodes, node('missing', undefined, undefined), node('empty', '', null)];
        expect(getOverviewViewState(withInvalid, size)).toEqual(overview);
        expect(getOverviewViewState([], size)).toEqual(INITIAL_VIEW_STATE);
        expect(getOverviewViewState(nodes, [0, 600])).toEqual(INITIAL_VIEW_STATE);
    });

    it('returns finite views for a single location and valid polar coordinates', () => {
        for (const coordinates of [
            [5, 52],
            [0, 90],
            [0, -90],
        ]) {
            const view = getOverviewViewState([node('single', ...coordinates)], size);
            expect(Number.isFinite(view.longitude)).toBe(true);
            expect(Number.isFinite(view.latitude)).toBe(true);
            expect(Number.isFinite(view.zoom)).toBe(true);
            expect(Math.abs(view.latitude)).toBeLessThan(85.052);
        }
    });
});

describe('slide focus framing', () => {
    it('caps a point or a very short link relative to the full network', () => {
        const locations = [...nodes, node('nearby', 5.00001, 52.00001)];
        const point = getFocusViewState({ nodeIds: ['c'], links: [] }, locations, size, overview);
        const link = getFocusViewState(
            { nodeIds: [], links: [{ origin: 'c', dest: 'nearby', weight: 1 }] },
            locations,
            size,
            overview,
        );
        expect(point.zoom).toBeCloseTo(overview.zoom + MAX_FOCUS_ZOOM_IN, 10);
        expect(link.zoom).toBeCloseTo(point.zoom, 10);
        expect(point.longitude).toBeCloseTo(5, 8);
        expect(point.latitude).toBeCloseTo(52, 8);
    });

    it('keeps the relative cap on city-scale datasets whose overview is already above zoom 9', () => {
        const city = [node('a', -74.02, 40.7), node('b', -74, 40.72)];
        const cityOverview = getOverviewViewState(city, size);
        const view = getFocusViewState({ nodeIds: ['a'], links: [] }, city, size, cityOverview);
        expect(cityOverview.zoom).toBeGreaterThan(9);
        expect(view.zoom).toBeCloseTo(cityOverview.zoom + MAX_FOCUS_ZOOM_IN, 8);
        expect(view.zoom).toBeLessThanOrEqual(20);
    });

    it('places a capped subject at the usable center including the right toolbar allowance', () => {
        const view = getFocusViewState({ nodeIds: ['c'], links: [] }, nodes, size, overview, true);
        const viewport = new WebMercatorViewport({ width: size[0], height: size[1], ...view });
        const [x, y] = viewport.project([5, 52]);
        expect(x).toBeCloseTo(480, 6);
        expect(y).toBeCloseTo(300, 6);
    });

    it('includes link endpoints and can zoom out below the overview to retain the required pixel padding', () => {
        const view = getFocusViewState(
            { nodeIds: [], links: [{ origin: 'a', dest: 'b', weight: 1 }] },
            nodes,
            size,
            overview,
            true,
        );
        const viewport = new WebMercatorViewport({ width: size[0], height: size[1], ...view });
        for (const id of ['a', 'b']) {
            const point = nodes.find((entry) => entry.id === id)!;
            const [x, y] = viewport.project([point.lon, point.lat]);
            expect(x).toBeGreaterThanOrEqual(120 - 1e-6);
            expect(x).toBeLessThanOrEqual(840 + 1e-6);
            expect(y).toBeGreaterThanOrEqual(72 - 1e-6);
            expect(y).toBeLessThanOrEqual(528 + 1e-6);
        }
        expect(view.zoom).toBeLessThan(overview.zoom);
    });

    it('falls back to the exact initial view for empty or unreliable focus', () => {
        expect(getFocusViewState(undefined, nodes, size, overview)).toBe(overview);
        expect(getFocusViewState({ nodeIds: [], links: [] }, nodes, size, overview)).toBe(overview);
        expect(getFocusViewState({ nodeIds: ['missing'], links: [] }, nodes, size, overview)).toBe(overview);
        expect(
            getFocusViewState(
                { nodeIds: ['a'], links: [{ origin: 'a', dest: 'missing', weight: 1 }] },
                nodes,
                size,
                overview,
            ),
        ).toBe(overview);
        expect(getFocusViewState({ nodeIds: ['a'], links: [] }, nodes, [0, 600], overview)).toBe(overview);
        for (const invalid of [undefined, null, '', '  ', NaN, Infinity, false]) {
            expect(
                getFocusViewState({ nodeIds: ['invalid'], links: [] }, [node('invalid', invalid, 52)], size, overview),
            ).toBe(overview);
        }
        expect(getFocusViewState({ nodeIds: ['invalid'], links: [] }, [node('invalid', 181, 52)], size, overview)).toBe(
            overview,
        );
        expect(getFocusViewState({ nodeIds: ['invalid'], links: [] }, [node('invalid', 5, 91)], size, overview)).toBe(
            overview,
        );
    });

    it('preserves legitimate zero coordinates and numeric string input', () => {
        const view = getFocusViewState({ nodeIds: ['zero'], links: [] }, [node('zero', '0', 0)], size, overview);
        expect(view.longitude).toBeCloseTo(0, 8);
        expect(view.latitude).toBeCloseTo(0, 8);
        expect(view.zoom).toBeCloseTo(overview.zoom + MAX_FOCUS_ZOOM_IN, 8);
    });

    it('frames a short antimeridian crossing in one world copy', () => {
        const crossing = [node('west', 179.5, 10), node('east', -179.5, 10.5)];
        const global = getOverviewViewState(crossing, size);
        const focused = getFocusViewState({ nodeIds: ['west', 'east'], links: [] }, crossing, size, global);
        expect(Math.abs(focused.longitude)).toBeCloseTo(180, 6);
        expect(focused.zoom).toBeGreaterThan(7);
        const viewport = new WebMercatorViewport({ width: size[0], height: size[1], ...focused });
        const left = viewport.project([179.5, 10]);
        const right = viewport.project([180.5, 10.5]);
        expect(left[0]).toBeGreaterThanOrEqual(120 - 1e-6);
        expect(right[0]).toBeLessThanOrEqual(880 + 1e-6);
    });

    it('fits horizontal, vertical, colocated and very small canvas cases with finite zoom', () => {
        for (const second of [
            [6, 52],
            [5, 53],
            [5, 52],
        ]) {
            const locations = [node('a', 5, 52), node('b', ...second)];
            for (const viewportSize of [size, [60, 40] as [number, number]]) {
                const view = getFocusViewState(
                    { nodeIds: ['a', 'b'], links: [] },
                    locations,
                    viewportSize,
                    overview,
                    true,
                );
                expect(Number.isFinite(view.longitude)).toBe(true);
                expect(Number.isFinite(view.latitude)).toBe(true);
                expect(Number.isFinite(view.zoom)).toBe(true);
                expect(view.zoom).toBeLessThanOrEqual(overview.zoom + MAX_FOCUS_ZOOM_IN);
            }
        }
    });
});
