import type { TemporalGraphLike, TemporalSummary } from '../../temporal-metrics';
import { unavailable, type Family } from '../family';
import type { GraphView } from '../graph-view';
import type { TourScene } from '../scene';
import { captionFields, plainText, type Copy } from '../terminology';
import * as captions from './temporal-captions';

interface TemporalSlide {
    readonly period?: 'initial' | number | 'mostDensePeriod' | 'leastDensePeriod';
    readonly leaders?: boolean;
    eligible?(summary: TemporalSummary): boolean;
    caption(summary: TemporalSummary, graph: TemporalGraphLike, inTour: boolean): Copy;
}

const slides: Record<string, TemporalSlide> = {
    'temporal-time-span': { caption: (s, _, tour) => captions.timeSpan(s, tour) },
    'temporal-node-link-number': { caption: (s, _, tour) => captions.nodeLinkNumber(s, tour) },
    'temporal-most-connected-node-top-three': {
        leaders: true,
        eligible: (s) => s.topConnectedNodeIds.length > 0,
        caption: captions.topThree,
    },
    'temporal-initial-link-number': {
        period: 'initial',
        eligible: (s) => s.periods.length > 1 && s.periods[0].observationCount > 1 && s.initialLinkCount > 0,
        caption: (s, _, tour) => captions.periodLinks(s, 0, 'initial', tour),
    },
    'temporal-connected-node-trend': {
        eligible: (s) => s.periods.length > 1,
        caption: (s, _, tour) => captions.trend(s, 'connected nodes', tour),
    },
    'temporal-network-density-trend': {
        eligible: (s) => s.periods.filter((p) => p.nodeCount >= 2).length >= 2,
        caption: (s, _, tour) => captions.trend(s, 'density', tour),
    },
};
for (const [period, label] of ['first', 'second', 'third'].entries()) {
    const eligible = (s: TemporalSummary) => s.periods.length > 1 && !!s.periods[period];
    slides['temporal-node-link-' + label] = {
        period,
        eligible,
        caption: (s, _, tour) => captions.periodLinks(s, period, label, tour),
    };
    slides['temporal-most-connected-node-' + label] = {
        period,
        leaders: true,
        eligible: (s) => eligible(s) && s.periods[period].mostCentralNodeId !== undefined,
        caption: (s, graph, tour) => captions.periodCentralNode(s, graph, period, tour),
    };
}
for (const rank of ['most', 'least']) {
    slides['temporal-' + rank + '-dense-period'] = {
        period: rank === 'most' ? 'mostDensePeriod' : 'leastDensePeriod',
        eligible: (s) => s.mostDensePeriod !== s.leastDensePeriod,
        caption: (s, _, tour) => captions.extremePeriod(s, rank === 'most', tour),
    };
}

export function temporalEligible(summary: TemporalSummary | undefined, id: string): boolean {
    if (!summary?.periods.length) return false;
    if (id === 'average-degree-centrality') return true;
    const slide = slides[id];
    return !!slide && (slide.eligible?.(summary) ?? true);
}

export function temporalCaption(id: string, summary: TemporalSummary, graph: TemporalGraphLike, inTour: boolean) {
    return plainText(slides[id].caption(summary, graph, inTour));
}

/** A slide sets the viewer window without changing the history used by subsequent slides. */
export function temporalScene(summary: TemporalSummary, page: { slide: string; view: GraphView }): TourScene {
    const { view } = page;
    const { period: key, leaders } = slides[page.slide];
    const initial = key === 'initial';
    const period =
        key === undefined || initial ? undefined : summary.periods[typeof key === 'number' ? key : summary[key]];
    const scene: TourScene = {
        background: 'overview',
        subject: 'overview',
        marks: [],
        picking: 'none',
        focus: 'neutral',
        emphasis: { nodes: [], edges: [] },
        time: {
            kind: 'set',
            range: [
                period?.startUnix ?? +summary.startDate,
                initial ? +summary.startDate : period?.endUnix ?? +summary.endDate,
            ],
            inactive: initial ? summary.initialInactiveNodeIds : period?.inactiveNodeIds ?? [],
        },
    };
    if (!leaders) return scene;

    const centers = period?.mostCentralNodeIds ?? summary.topConnectedNodeIds;
    const active = period?.linkIds ?? summary.linkIds;
    const neighbors = new Set(centers);
    const incident = new Set<string>();
    for (const center of centers) {
        for (const id of view.incident(center)) incident.add(id);
    }
    const inPeriod = (id: string) => active.has(view.temporalId(view.edgeById.get(id)!));
    const sourceOrder = (a: string, b: string) => view.sourceOrder(a) - view.sourceOrder(b);
    const edges = [...incident].filter(inPeriod).sort(sourceOrder);
    for (const id of edges) {
        const { origin, dest } = view.edgeById.get(id)!;
        neighbors.add(origin);
        neighbors.add(dest);
    }
    // A link between two neighbors may precede both links that identify them.
    // Visit each original direction once, including self-loops and parallel events.
    const contextEdges = [...edges];
    for (const origin of neighbors) {
        for (const id of view.outgoing(origin)) {
            if (!incident.has(id) && neighbors.has(view.edgeById.get(id)!.dest) && inPeriod(id)) contextEdges.push(id);
        }
    }
    contextEdges.sort(sourceOrder);
    return { ...scene, focus: { nodes: [...neighbors], edges }, emphasis: { nodes: centers, edges: [] }, contextEdges };
}

export const temporal: Family = {
    ids: Object.keys(slides),
    support: (id) => ({ geo: 'overview', network: slides[id].leaders ? 'focus' : 'overview' }),
    eligible: (id, view) => temporalEligible(view.history, id),
    resolve(id, view) {
        const { history, temporalGraph } = view;
        if (!history?.periods.length || !temporalGraph)
            return unavailable('There are no recorded observations in this view.', 'overview');
        if (!temporalEligible(history, id))
            return unavailable('This page is unavailable for the recorded periods.', 'overview');
        return {
            kind: 'ready',
            ...captionFields(slides[id].caption(history, temporalGraph, true)),
            scene: temporalScene(history, { slide: id, view }),
        };
    },
};
