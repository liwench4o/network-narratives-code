import { captionFields, systemCopy } from './terminology';
import type { LinkItem, NodeItem } from '../interfaces';
import type { TemporalGraphLike } from '../temporal-metrics';
import type { GraphView } from './graph-view';
import { semanticSelectionKind } from './selection-slides';
import { unavailable } from './family';
import type { ResolvedPage, SlideDefinition } from './scene';
import { createTourSession, type TourSession } from './session';

/** Each registered rank binds its parameters. Its only remaining input is the graph view. */
export function pageEvaluator<F>(definition: SlideDefinition<F>) {
    const pages = new WeakMap<GraphView, ResolvedPage>();
    return (view: GraphView): ResolvedPage => {
        const previous = pages.get(view);
        if (previous) return previous;
        const result = definition.resolve(view);
        const page: ResolvedPage =
            result.kind === 'ready'
                ? {
                      kind: 'ready',
                      view,
                      ...captionFields(definition.captionTemplate?.(result.fact) ?? definition.caption(result.fact)),
                      scene: definition.scene(result.fact),
                  }
                : { ...unavailable(systemCopy(result.reason)), view };
        pages.set(view, page);
        return page;
    };
}

// Public helpers outside App still receive raw arrays. Keep their session weakly owned by the source data.
type Source = 'flow' | 'events';
const sessions = new WeakMap<LinkItem[], Map<string, TourSession>>();
export function sourceSession(
    nodes: NodeItem[],
    edges: LinkItem[],
    directed: boolean,
    source: Source,
    graph?: TemporalGraphLike,
) {
    return createTourSession(
        nodes,
        edges,
        directed,
        source === 'events'
            ? { connectivity: 'incidentEvents', density: 'unorderedPairs', clustering: 'events', eventNetwork: true }
            : { connectivity: 'uniquePairs', density: 'orderedPairs', clustering: 'flow', eventNetwork: false },
        graph,
    );
}

/** Retain the default of the public map helpers when no dataset direction is supplied. */
export function standaloneDirection(slide: string) {
    return !semanticSelectionKind(slide) && !slide.startsWith('highest-closeness-centrality');
}

export function standaloneSession(nodes: NodeItem[], edges: LinkItem[], directed: boolean, source: Source = 'flow') {
    let scopes = sessions.get(edges);
    if (!scopes) sessions.set(edges, (scopes = new Map()));
    const key = source + directed;
    let session = scopes.get(key);
    if (!session || session.nodes !== nodes) {
        session = sourceSession(nodes, edges, directed, source);
        scopes.set(key, session);
    }
    return session;
}

export function standaloneView(
    nodes: NodeItem[],
    edges: LinkItem[],
    directed: boolean,
    range?: readonly [number, number],
    source: Source = 'flow',
) {
    return standaloneSession(nodes, edges, directed, source).view({ kind: 'visible', types: [], range });
}
