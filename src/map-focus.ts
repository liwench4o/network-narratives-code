import { WebMercatorViewport } from '@deck.gl/core';
import type { ViewState } from '@flowmap.gl/core';
import { geoBounds } from 'd3';
import { INITIAL_VIEW_STATE } from './constant';
import type { NodeItem } from './interfaces';
import type { MapFocus } from './slide-scene';

export const MAX_FOCUS_ZOOM_IN = 2.5;
const MAX_MAP_ZOOM = 20;
const MAX_MERCATOR_LATITUDE = 85.051129;
type Coordinate = [number, number];
type Bounds = [Coordinate, Coordinate];

function coordinateFor(node: NodeItem | undefined): Coordinate | undefined {
    if (!node) return undefined;
    const values: unknown[] = [node.lon, node.lat];
    if (values.some((value) => (typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === ''))
        return undefined;
    const [longitude, latitude] = values.map(Number);
    if (
        !Number.isFinite(longitude) ||
        !Number.isFinite(latitude) ||
        Math.abs(longitude) > 180 ||
        Math.abs(latitude) > 90
    )
        return undefined;
    return [longitude, Math.max(-MAX_MERCATOR_LATITUDE, Math.min(MAX_MERCATOR_LATITUDE, latitude))];
}

function boundsFor(coordinates: Coordinate[]): Bounds {
    const bounds = geoBounds({
        type: 'MultiPoint',
        coordinates,
    }) as Bounds;
    // d3 represents a short antimeridian crossing with east < west. The
    // Mercator fitter needs that same interval expressed in one world copy.
    if (bounds[1][0] < bounds[0][0]) bounds[1][0] += 360;
    return bounds;
}

function validSize(size: [number, number]): boolean {
    return size.every((value) => Number.isFinite(value) && value > 0);
}

function fitView(bounds: Bounds, size: [number, number], maxZoom: number): ViewState {
    const [width, height] = size;
    const fitted = new WebMercatorViewport({ width, height }).fitBounds(bounds, { maxZoom });
    const [longitude, latitude] = fitted.unproject([width / 2, height / 2]);
    return { longitude, latitude, zoom: Math.max(0, fitted.zoom), bearing: 0, pitch: 0 };
}

/** The initial full-network view, retaining the existing 10% geographic pad. */
export function getOverviewViewState(locations: NodeItem[], size: [number, number]): ViewState {
    const coordinates = locations.flatMap((node) => {
        const coordinate = coordinateFor(node);
        return coordinate ? [coordinate] : [];
    });
    if (!coordinates.length || !validSize(size)) return { ...INITIAL_VIEW_STATE };
    const [[west, south], [east, north]] = boundsFor(coordinates);
    if (west === east && south === north) {
        return { longitude: west, latitude: south, zoom: 8, bearing: 0, pitch: 0 };
    }
    const longitudePad = (east - west) * 0.1;
    const latitudePad = (north - south) * 0.1;
    return fitView(
        [
            [west - longitudePad, Math.max(-MAX_MERCATOR_LATITUDE, south - latitudePad)],
            [east + longitudePad, Math.min(MAX_MERCATOR_LATITUDE, north + latitudePad)],
        ],
        size,
        MAX_MAP_ZOOM,
    );
}

/** Fit the declared slide subject. Incomplete geometry uses the initial view. */
export function getFocusViewState(
    focus: MapFocus | undefined,
    locations: NodeItem[],
    size: [number, number],
    overview: ViewState,
    controlsVisible = false,
): ViewState {
    if (!focus || !validSize(size)) return overview;
    const nodeIds = new Set(focus.nodeIds);
    for (const link of focus.links) {
        if (!link) return overview;
        nodeIds.add(link.origin);
        nodeIds.add(link.dest);
    }
    if (!nodeIds.size) return overview;
    const byId = new Map(locations.map((node) => [node.id, node]));
    const coordinates: Coordinate[] = [];
    for (const id of nodeIds) {
        const coordinate = coordinateFor(byId.get(id));
        if (!coordinate) return overview;
        coordinates.push(coordinate);
    }

    const [width, height] = size;
    // Small embedded canvases still need a positive area inside the padding.
    const horizontalPad = Math.min(Math.max(48, width * 0.12), width * 0.25);
    const verticalPad = Math.min(Math.max(48, height * 0.12), height * 0.25);
    const rightPad = Math.min(horizontalPad + (controlsVisible ? 40 : 0), width * 0.4);
    const innerSize: [number, number] = [width - horizontalPad - rightPad, height - 2 * verticalPad];
    const maxZoom = Math.min(MAX_MAP_ZOOM, overview.zoom + MAX_FOCUS_ZOOM_IN);
    const bounds = boundsFor(coordinates);
    const [[west, south], [east, north]] = bounds;
    const centered =
        west === east && south === north
            ? { longitude: west, latitude: south, zoom: maxZoom, bearing: 0, pitch: 0 }
            : fitView(bounds, innerSize, maxZoom);
    // Position the subject at the padded area's center after applying the cap.
    // Applying an asymmetric fit offset before capping gives the wrong center.
    const viewport = new WebMercatorViewport({ width, height, ...centered });
    const [longitude, latitude] = viewport.unproject([
        width - horizontalPad - innerSize[0] / 2,
        height - verticalPad - innerSize[1] / 2,
    ]);
    return { ...centered, longitude, latitude };
}
