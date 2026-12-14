import { schemeGreys } from 'd3-scale-chromatic';
import type { BasicProps, Colors } from '@flowmap.gl/core';
import { DEFAULT_FLOW_COLOR_SCHEME } from '../../../constant';
import type { LinkItem, NodeItem, TourSelection } from '../../../interfaces';
import type { MapFocus } from '../../../slide-scene';
import { coordinates } from '../../families/geography';
import { semanticSelectionKind } from '../../focus';
import type { GraphView } from '../../graph-view';
import { resolveDefinition } from '../../registry';
import { selectionIds } from '../../request';
import { standaloneDirection, standaloneView } from '../../resolve-page';
import type { Entities, Mark, TourScene } from '../../scene';
import { clusterPalette } from '../cluster-palette';
import { selectionLayers } from './selection';

export type GeoMarkStyle = Pick<
    BasicProps,
    'maxLocationCircleSize' | 'maxFlowThickness' | 'flowMagnitudeExtent' | 'getFlowMagnitude'
>;

export interface GeoLayerPlan extends GeoMarkStyle {
    selectedLocationIds?: string[];
    id: string;
    locations: NodeItem[];
    flows: LinkItem[];
    colors: Colors;
    opacity: number;
    pickable: boolean;
    style: NonNullable<Mark['style']>;
    highlightedLocationId?: string;
}

export interface GeoPlan {
    mode: 'interactive' | 'static';
    /** Shared by layers covering every drawable location. */
    locations: NodeItem[];
    layers: GeoLayerPlan[];
    focus?: MapFocus;
    missingNodeIds: string[];
}

/** Direct map callers supply raw arrays. App already supplies the resolved page and its scope. */
export function standaloneGeoPage(
    name: string,
    nodes: NodeItem[],
    flows: LinkItem[],
    selectedIds: string[],
    selection: TourSelection | undefined,
    directed = standaloneDirection(name),
    editing?: boolean,
) {
    const ids = selectionIds(selection, selectedIds);
    const kind = semanticSelectionKind(name);
    const groups =
        selection?.kind === 'two-subgraphs'
            ? selection.groups
            : kind === 'two-subgraphs'
            ? { a: selectedIds, b: [] }
            : undefined;
    // Standalone map controls can receive the target slide before the pair is complete.
    const page = kind === 'two-nodes' && ids.length < 2 ? 'pair-selection' : name;
    return resolveDefinition(page)?.evaluate(standaloneView(nodes, flows, directed, undefined, 'flow'), {
        ids,
        groups,
        editing,
    });
}

const grey = { flows: { scheme: schemeGreys[schemeGreys.length - 1] as string[] } };

function geoBackground(locations: NodeItem[], flows: LinkItem[], style: 'unit' | 'weighted' = 'unit'): GeoLayerPlan {
    return { id: 'geo-flow-background-layer', style, locations, flows, colors: grey, opacity: 0.02, pickable: false };
}

export function geoOverview(locations: NodeItem[], flows: LinkItem[]): GeoLayerPlan {
    return {
        id: 'geo-flow-basic-layer',
        style: 'unit',
        locations,
        flows,
        colors: DEFAULT_FLOW_COLOR_SCHEME,
        opacity: 1,
        pickable: true,
    };
}

export type GeoData = ReturnType<typeof prepareGeography>;
const geography = new WeakMap<GraphView, GeoData>();

// Every position uses the same drawable rows, even if its subject changes.
function prepareGeography(view: GraphView) {
    const missing = new Set<string>();
    const order = new Map<string, number>();
    const locations = view.nodes.filter((node, rank) => {
        if (coordinates(node)) {
            order.set(node.id, rank);
            return true;
        }
        missing.add(node.id);
        return false;
    });
    const drawable = (edge: LinkItem) => !missing.has(edge.origin) && !missing.has(edge.dest);
    // Preserve input order for overlapping symbols without scanning the whole graph for each mark.
    function subset(ids: string[], mode: GeoPlan['mode']) {
        const selected = [...new Set(ids)].filter((id) => order.has(id));
        // FlowMap receives selection order separately from drawing order.
        const locations = [...selected]
            .sort((a, b) => order.get(a)! - order.get(b)!)
            .map((id) => view.nodeById.get(id)!);
        return { locations, selectedLocationIds: mode === 'interactive' && selected.length ? selected : undefined };
    }
    return { missing, locations, flows: view.edges.filter(drawable), drawable, subset };
}

function layerId({ key, style, group }: Mark) {
    if (group !== undefined) {
        const prefix = key === 'regional-cluster' ? 'flow-map-subgraph' : 'flow-map';
        return `${prefix}-layer-cluster-${group}`;
    }
    if (key !== 'metric' && key !== 'closeness' && key !== 'betweenness') return `geo-flow-${key}-layer`;
    if (style === 'nodes') return 'geo-flow-basic-location-layer';
    if (style === 'outliers') return 'geo-flow-node-centrality-outlier-layer';
    if (style === 'weighted' || style === 'links') return 'geo-flow-basic-flow-layer';
    return 'geo-flow-basic-layer';
}

/** Resolve raw geometry once per page. Camera bounds are independent of the visible layers. */
export function projectGeo(scene: TourScene, view: GraphView, mode: GeoPlan['mode'], activeTourSlide = true): GeoPlan {
    let data = geography.get(view);
    if (!data) {
        data = prepareGeography(view);
        geography.set(view, data);
    }
    const { missing, locations, flows, drawable } = data;
    function geometry({ nodes, edges }: Entities): MapFocus {
        const ids = new Set(nodes.filter((id) => !missing.has(id) && view.nodeById.has(id)));
        const links: LinkItem[] = [];
        for (const id of edges) {
            const link = view.edgeById.get(id);
            if (!link || !drawable(link)) continue;
            ids.add(link.origin);
            ids.add(link.dest);
            links.push(link);
        }
        return { nodeIds: [...ids], links };
    }

    const subject = scene.subject === 'overview' ? undefined : scene.subject;
    const focus = subject && geometry(subject);
    const selection = selectionLayers(scene, view, data, mode, activeTourSlide);
    const layers = selection ?? [];
    const plan = {
        mode,
        locations,
        layers,
        focus: focus?.nodeIds.length ? focus : undefined,
        missingNodeIds: [...missing],
    };
    if (selection) return plan;
    // The map shows the whole scope even when the network singles out a time period or its leaders.
    if (scene.background === 'overview') {
        layers.push(geoBackground(locations, flows), geoOverview(locations, flows));
    } else if (scene.background !== 'none') {
        layers.push(geoBackground(locations, flows, scene.background));
    }
    // FlowMap can highlight a single point. Do not single out one endpoint of a featured edge or a tied set.
    const emphasis = scene.emphasis.nodes.length === 1 ? scene.emphasis.nodes[0] : undefined;
    const palette = scene.clusterOrder && clusterPalette(scene.clusterOrder);
    for (const mark of scene.marks) {
        const sameGeometry = subject && mark.nodes === subject.nodes && mark.edges === subject.edges;
        const { nodeIds, links } = sameGeometry && focus ? focus : geometry(mark);
        if (!nodeIds.length) continue;
        const context = mark.role === 'context';
        const tint = mark.group === undefined ? undefined : palette?.get(mark.group);
        const colors = tint
            ? { locationCircles: { inner: tint, incoming: tint, outgoing: tint } }
            : context
            ? grey
            : DEFAULT_FLOW_COLOR_SCHEME;
        layers.push({
            id: context ? 'geo-flow-background-layer' : layerId(mark),
            style: mark.style ?? 'unit',
            locations: nodeIds.map((id) => view.nodeById.get(id)!),
            flows: links,
            colors,
            opacity: context ? 0.02 : 1,
            pickable: !context && scene.picking === 'marks',
            highlightedLocationId: !context && emphasis && nodeIds.includes(emphasis) ? emphasis : undefined,
        });
    }
    return plan;
}
