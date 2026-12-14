/** Registration, standalone defaults and legend roles share the same page names. */
export const pairSlides = [
    'pair-selection',
    'node-distance',
    'direct-connection',
    'shortest-path-summary',
    'shortest-path-minimum-weight',
    'shortest-path-count',
    'common-neighbors',
    ...['a', 'b'].flatMap((side) =>
        ['summary', 'degree', 'ranking', 'in-out-balance'].map((metric) => 'node-' + side + '-' + metric),
    ),
    ...[1, 2, 3].map((rank) => 'alternative-path-' + rank),
];

export const groupSlides = [
    'subgraph-selection',
    'average-link-weight-comparison',
    'average-node-degree-comparison',
    ...['a', 'b'].flatMap((side) =>
        ['number-of-nodes', 'number-of-links', 'most-connected-node', 'link-weight-outlier-top'].map(
            (metric) => metric + '-' + side,
        ),
    ),
    ...['link-number', 'involved-nodes', 'total-link-weight', 'strongest-link'].map(
        (metric) => 'inter-subgraph-' + metric,
    ),
];

export const routeSlides = [
    'path-node-count',
    'path-strongest-link',
    'path-weakest-link',
    'path-average-weight-comparison',
    ...['a', 'b'].flatMap((token) =>
        ['name', 'degree', 'outside-neighbors', 'next-link'].map((kind) => 'path-node-' + token + '-' + kind),
    ),
];

export function pathStop(slideName: string) {
    const match = /^path-node-(a|b|\d+)-(name|degree|outside-neighbors|next-link)$/.exec(slideName);
    if (!match) return undefined;
    const token = match[1];
    return { token, index: token === 'a' ? 0 : token === 'b' ? 1 : Number(token), kind: match[2] };
}

const pairs = new Set(pairSlides);
const groups = new Set(groupSlides);
const routes = new Set(routeSlides);

export function isPairSlide(slide: string): boolean {
    return pairs.has(slide);
}

export function semanticSelectionKind(slide: string): 'two-nodes' | 'two-subgraphs' | 'path' | undefined {
    if (isPairSlide(slide)) return 'two-nodes';
    if (groups.has(slide)) return 'two-subgraphs';
    if (routes.has(slide) || pathStop(slide)) return 'path';
    return undefined;
}
