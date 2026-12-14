import FlowMapLayer, { type Props } from '@flowmap.gl/core';
import { LayerExtension } from '@deck.gl/core';
import {
    getFlowDestId,
    getFlowMagnitude,
    getFlowOriginId,
    getLocationCentroid,
    getLocationId,
} from '../../../geo-flow-util';
import { HighlightType, type Highlight, type LinkItem } from '../../../interfaces';
import type { GeoLayerPlan, GeoPlan } from './plan';

type Interaction = Pick<Props, 'onClick' | 'onHover'> & { highlight?: Highlight };
const base = {
    showTotals: false,
    showLocationAreas: false,
    maxLocationCircleSize: 4,
    getFlowMagnitude,
    getFlowOriginId,
    getFlowDestId,
    getLocationId,
    getLocationCentroid,
};

const unit = { ...base, maxLocationCircleSize: 2, maxFlowThickness: 1, getFlowMagnitude: () => 1 };
const points = { ...base, maxFlowThickness: 0 };

// Only hovered layers need an index. Their immutable row arrays own it across DeckGL redraws.
function membership<Row, Key>(keyOf: (row: Row) => Key) {
    const indexes = new WeakMap<Row[], Set<Key>>();
    return (rows: Row[], key: Key) => {
        let index = indexes.get(rows);
        if (!index) {
            index = new Set<Key>();
            for (const row of rows) index.add(keyOf(row));
            indexes.set(rows, index);
        }
        return index.has(key);
    };
}
const hasLocation = membership(getLocationId);
const hasFlow = membership((flow: LinkItem) => flow);

// The same immutable plan is reused on hover and on camera changes. Ignore transparent
// picking layers and keep the outermost visible disc, including halos and self-loop rings.
type EndpointOffsets = (link: LinkItem) => [number, number];
const planOffsets = new WeakMap<GeoPlan, EndpointOffsets>();
function endpointOffsets(plan: GeoPlan): EndpointOffsets {
    const cached = planOffsets.get(plan);
    if (cached) return cached;
    let commonRadius = 0;
    const radii = new Map<string, number>();
    for (const layer of plan.layers) {
        if (layer.opacity <= 0) continue;
        const radius = layer.maxLocationCircleSize ?? (layer.style === 'unit' ? unit : base).maxLocationCircleSize;
        if (radius <= commonRadius) continue;
        // Whole-network backgrounds have a uniform radius. Avoid rescanning all nodes on every page.
        if (layer.locations === plan.locations) {
            commonRadius = radius;
            continue;
        }
        for (const node of layer.locations) {
            if (radius > (radii.get(node.id) ?? 0)) radii.set(node.id, radius);
        }
    }
    const inset = (id: string) => Math.max(commonRadius, radii.get(id) ?? 0) + 1;
    const offsets: EndpointOffsets = (link) => [inset(link.origin), inset(link.dest)];
    planOffsets.set(plan, offsets);
    return offsets;
}

export function createGeoLayers(plan: GeoPlan, interaction?: Interaction): FlowMapLayer[] {
    const offsets = endpointOffsets(plan);
    return plan.layers.map((layer) => createGeoLayer(layer, plan.mode === 'static' ? undefined : interaction, offsets));
}

// FlowMap 7 limits both insets to 20% of the projected length. On short links that
// puts the arrow inside the disc. Fit the head and its outline to the remaining
// span in the vertex shader, preserving the lateral separation of reciprocal links.
class FlowEndpointClip extends LayerExtension {
    static extensionName = 'FlowEndpointClip';

    getShaders() {
        return {
            inject: {
                'vs:#main-end': `
                    float span = lengthCommon - startOffsetCommon - endOffsetCommon;
                    if (span <= 0.0) {
                        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
                    } else {
                        float head = clamp(instanceThickness * limitedOffsetDistances.y + normalsCommon.y, -0.8 * span, 0.0);
                        float inset = mix(startOffsetCommon, head - endOffsetCommon, sourceOrTarget);
                        offset_commonspace.xy += flowlineDir * (inset - dot(offsetCommon.xy, flowlineDir));
                        gl_Position = project_common_position_to_clipspace(position_commonspace + offset_commonspace);
                    }
                `,
            },
        };
    }
}

const clip = new FlowEndpointClip();

function lineOffsets(id: string, getEndpointOffsets: EndpointOffsets) {
    const lines = {
        getEndpointOffsets,
        updateTriggers: { getEndpointOffsets: [getEndpointOffsets] },
        extensions: [clip],
    };
    return {
        _subLayerProps: {
            [id + ':::FLOWS']: lines,
            [id + ':::FLOWS_HIGHLIGHTED']: lines,
        },
    };
}

export function createGeoLayer(
    { style, ...layer }: GeoLayerPlan,
    interaction?: Interaction,
    getEndpointOffsets?: EndpointOffsets,
): FlowMapLayer {
    const props = style === 'unit' ? unit : style === 'nodes' || style === 'outliers' ? points : base;
    const offsets =
        getEndpointOffsets && layer.opacity > 0 && layer.flows.length > 0 && lineOffsets(layer.id, getEndpointOffsets);
    if (!layer.pickable || !interaction) return new FlowMapLayer({ ...props, ...layer, ...offsets });
    const { onClick, onHover, highlight } = interaction;
    // Navigation can precede pointer leave. FlowMap would draw even a stale highlightedFlow.
    const location =
        highlight?.type === HighlightType.LOCATION && hasLocation(layer.locations, highlight.locationId)
            ? highlight.locationId
            : undefined;
    const flow =
        highlight?.type === HighlightType.FLOW && hasFlow(layer.flows, highlight.flow) ? highlight.flow : undefined;
    return new FlowMapLayer({
        ...props,
        ...layer,
        ...offsets,
        onClick,
        onHover,
        highlightedLocationId: flow ? undefined : location ?? layer.highlightedLocationId,
        highlightedFlow: flow,
    });
}
