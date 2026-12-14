import { captionFields, type Copy } from './terminology';
import type { GraphView } from './graph-view';
import type { Entities, Mark, ResolvedPage, TourScene } from './scene';

export type Support = 'focus' | 'overview' | 'unsupported';
export interface PageQuery {
    readonly ids: readonly string[];
    readonly tourName?: string;
    readonly editing?: boolean;
    readonly candidateIds?: readonly string[];
    readonly legacyPath?: boolean;
    readonly groups?: { a: string[]; b: string[] };
    readonly hasMeaningfulLinkWeights?: boolean;
    readonly canExpandSlide?: boolean;
    readonly hasGeography?: boolean;
    readonly timeline?: { totalLinkCount: number; totalNodeCount: number };
}

export type Content = Omit<ResolvedPage, 'view'>;
export interface Family {
    readonly ids: readonly string[];
    resolve(id: string, view: GraphView, query: PageQuery): Content;
    eligible?(id: string, view: GraphView, query: PageQuery): boolean;
    support?(id: string): { geo: Support; network: Support };
}

const neutral: TourScene = {
    background: 'none',
    marks: [],
    focus: 'neutral',
    emphasis: { nodes: [], edges: [] },
    subject: 'overview',
    picking: 'none',
};

const overview: TourScene = { ...neutral, background: 'overview' };

export function unavailable(reason: Copy, background: 'none' | 'overview' = 'none'): Content {
    return { kind: 'unavailable', ...captionFields(reason), scene: background === 'overview' ? overview : neutral };
}

interface Evidence extends Partial<Entities> {
    key?: string;
    context?: Entities & { style: 'unit' | 'weighted' };
    emphasizedNodes?: readonly string[];
    emphasizedEdges?: readonly string[];
    nodeColors?: { emphasis: string; context: string };
    subject?: Entities;
    background?: TourScene['background'];
    style?: Mark['style'];
    neutral?: boolean;
}

/** Keep every original event, including parallel rows. The camera may frame a smaller subject. */
export function metric(view: GraphView, caption: Copy, options: Evidence = {}): Content {
    const { edges = [], nodes = [], emphasizedEdges = [], emphasizedNodes = [], style = 'unit' } = options;
    const endpoints = new Set(nodes);
    for (const id of edges) {
        const edge = view.edgeById.get(id);
        if (!edge) throw new Error('Unknown evidence edge: ' + id);
        endpoints.add(edge.origin);
        endpoints.add(edge.dest);
    }
    const evidence = { nodes: [...endpoints], edges };
    let paint: TourScene['paint'];
    if (options.nodeColors) {
        const { emphasis, context } = options.nodeColors;
        const highlighted = new Set(emphasizedNodes);
        paint = {
            nodeColors: Object.fromEntries(evidence.nodes.map((id) => [id, highlighted.has(id) ? emphasis : context])),
        };
    }
    const shown = style === 'outliers' && emphasizedNodes.length ? emphasizedNodes : nodes;
    const mark =
        style === 'nodes' || style === 'outliers'
            ? { nodes: shown.length ? shown : evidence.nodes, edges: [] }
            : evidence;
    const marks: Mark[] = [];
    if (options.context) marks.push({ key: 'context', role: 'context', ...options.context });
    marks.push({ key: options.key ?? 'metric', role: 'metric', style, ...mark });
    return {
        kind: 'ready',
        ...captionFields(caption),
        scene: {
            background: options.background ?? (style === 'weighted' ? 'weighted' : 'unit'),
            marks,
            focus: options.neutral ? 'neutral' : evidence,
            emphasis: { nodes: emphasizedNodes, edges: emphasizedEdges },
            paint,
            subject: options.subject ?? mark,
            picking: 'marks',
        },
    };
}
