import distance from '@turf/distance';
import { format } from 'd3';
import type { LinkItem, NodeItem, TourContext } from './interfaces';
import { pairAnalysis, type PairInput, type PairRoute, type WeightedPath } from './path-metrics';
import { pathStop } from './path-slide-focus';
import { directionalLinkCounts } from './tour/families/connectivity';
import { routeFacts } from './tour/families/route';
import type { PageQuery } from './tour/family';
import type { GraphView } from './tour/graph-view';
import { standaloneView } from './tour/resolve-page';
import { copy, noun, plainText, type Copy } from './tour/terminology';

const number = format(',');
const mean = format(',.2f');

function ends(a: string, b: string, directed: boolean) {
    return directed ? `from ${a} to ${b}` : `between ${a} and ${b}`;
}

function linkWeight(value: number | undefined, weighted: boolean) {
    return weighted && value !== undefined ? copy` Its weight is ${number(value)}.` : '';
}

function geographicDistance(find: (id: string) => NodeItem | undefined, a: string, b: string): Copy {
    const position = (id: string) => {
        const { lat, lon } = find(id) ?? {};
        if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
        return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : undefined;
    };
    const from = position(a);
    const to = position(b);
    return from && to ? copy` The nodes are ${mean(distance(from, to))} km apart.` : '';
}

function ordinal(rank: number) {
    const lastTwo = rank % 100;
    const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][rank % 10] || 'th';
    return number(rank) + suffix;
}

function via(nameOf: (id: string) => string, path: WeightedPath, primary?: WeightedPath) {
    const stops = path.nodeIds.slice(1, -1);
    if (stops.length > 3) {
        const firstDifferent = stops.find((id, i) => id !== primary?.nodeIds[i + 1]);
        return nameOf(firstDifferent ?? stops[0]);
    }
    const names = stops.map(nameOf);
    if (names.length < 3) return names.join(' and ');
    return `${names[0]}, ${names[1]} and ${names[2]}`;
}

function linkCount(count: number) {
    return copy`${number(count)} ${noun('link', count)}`;
}

function otherPaths(count: number) {
    if (count === 1) return ' There are no other paths.';
    if (count === 2) return ' There is one other path.';
    return '';
}

function routeWeightText({ path, weights: { complete, varied } }: PairRoute, includeMinimum: boolean) {
    if (!complete) return '';
    const total = number(path.totalWeight);
    if (!varied && path.hopCount > 1) {
        return copy` Each link has a weight of ${number(path.minimumWeight)}, for a total of ${total}.`;
    }
    const minimum = includeMinimum ? copy` The lowest link weight is ${number(path.minimumWeight)}.` : '';
    return copy` Its total weight is ${total}.${minimum}`;
}

export function describePairSlide(
    slide: string,
    nodes: readonly NodeItem[],
    links: readonly LinkItem[],
    ids: readonly string[],
    directed: boolean,
    context?: Partial<Pick<TourContext, 'tourName' | 'hasGeography' | 'hasMeaningfulLinkWeights' | 'canExpandSlide'>>,
): string | undefined {
    return describePair(slide, { nodes, edges: links, directed }, { ...context, ids });
}

export function describePair(slide: string, graph: PairInput, context: PageQuery): string | undefined {
    const caption = describePairCopy(slide, graph, context);
    return caption === undefined ? undefined : plainText(caption);
}

export function describePairCopy(slide: string, graph: PairInput, context: PageQuery): Copy | undefined {
    const [a, b] = context.ids;
    const { directed } = graph;
    if (!a || !b) return copy`Select two nodes to compare them.`;
    const routes = context.tourName === 'possible-paths-between-two-nodes';
    const weighted = context.hasMeaningfulLinkWeights !== false;
    const pair = pairAnalysis(graph, a, b);
    const nameOf = (id: string) => pair.node(id)?.name || id;
    const source = nameOf(a);
    const target = nameOf(b);
    const between = ends(source, target, directed);
    const noRoute = directed ? `No directed path leads ${between}.` : `No path connects ${source} and ${target}.`;
    const km = () => (context.hasGeography ? geographicDistance(pair.node, a, b) : '');
    switch (slide) {
        case 'node-a-degree':
        case 'node-b-degree':
        case 'node-a-summary':
        case 'node-b-summary':
        case 'node-a-ranking':
        case 'node-b-ranking': {
            const first = slide.startsWith('node-a-');
            const node = first ? source : target;
            const { degree, rank, tied, hasLoop } = first ? pair.source : pair.target;
            const ranking = tied ? `is tied for ${ordinal(rank)} place` : `ranks ${ordinal(rank)}`;
            if (slide.endsWith('-ranking')) return copy`${node} ${ranking} in the network by degree.`;
            const summary = slide.endsWith('-summary');
            const compare = !first && !summary;
            const role = summary ? (first ? copy`, the starting node,` : ', the destination,') : '';
            // A self-loop contributes two to degree but is only one link.
            const loops = hasLoop || (compare && pair.source.hasLoop);
            const amount = loops ? `a degree of ${number(degree)}` : linkCount(degree);
            const other = compare ? `, compared with ${number(pair.source.degree)} for ${source}` : '';
            const text = copy`${node}${role} ${ranking} in the network with ${amount}${other}.`;
            const note = loops
                ? copy` A link from a node to itself counts twice.`
                : directed && first && !summary
                ? copy` This includes both incoming and outgoing links.`
                : '';
            return copy`${text}${note}${summary && !first ? km() : ''}`;
        }
        case 'node-a-in-out-balance':
        case 'node-b-in-out-balance': {
            const first = slide === 'node-a-in-out-balance';
            const { incoming, outgoing } = first ? pair.source : pair.target;
            const balance = directionalLinkCounts(incoming, outgoing, 'balance');
            return copy`${first ? source : target} has ${balance}.`;
        }
        case 'common-neighbors': {
            const count = pair.common.length;
            if (!count) return `${source} and ${target} have no common neighbors.`;
            return copy`${source} and ${target} share ${number(count)} ${count === 1 ? 'neighbor' : 'neighbors'}${
                directed ? copy`, counting links in either direction` : ''
            }.`;
        }
        case 'direct-connection': {
            const { direct } = pair;
            if (!direct.length) {
                const text = pair.paths.length ? copy`There is no direct link ${between}.` : noRoute;
                return copy`${text}${routes ? '' : km()}`;
            }
            let text: Copy;
            if (direct.length > 1) {
                const subject = copy`${number(direct.length)} direct links ${between}`;
                text = routes
                    ? copy`The ${subject} count as one path because they connect the same two nodes.`
                    : copy`There are ${subject}.`;
            } else {
                text = routes
                    ? copy`The shortest path ${between} uses just one link.`
                    : directed
                    ? copy`A direct link runs ${between}.`
                    : copy`A direct link connects ${source} and ${target}.`;
                if (weighted) text = copy`${text}${linkWeight(pair.directWeight, true)}`;
            }
            return copy`${text}${routes ? otherPaths(pair.paths.length) : km()}`;
        }
        case 'node-distance': {
            const path = pair.paths[0];
            return path ? copy`${source} is ${path.hopCount} ${noun('link', path.hopCount)} from ${target}.` : noRoute;
        }
        case 'shortest-path-count': {
            const { count, hopCount } = pair.union;
            if (!count) return noRoute;
            if (count === 1) return copy`The only shortest path ${between} uses ${linkCount(hopCount)}.`;
            return copy`There are ${number(count)} shortest paths ${between}. Each uses ${linkCount(hopCount)}.`;
        }
        case 'shortest-path-summary': {
            const path = pair.paths[0];
            if (!path) return noRoute;
            const subject = pair.count === 1 ? 'The shortest path' : 'One of the shortest paths';
            const size = copy`${number(path.nodeIds.length)} nodes and ${linkCount(path.hopCount)}`;
            const text =
                routes && path.hopCount > 1
                    ? copy`${subject} goes through ${via(nameOf, path)}. It has ${size}.`
                    : copy`${subject} ${between} has ${size}.`;
            const weights = weighted ? routeWeightText(pair.route()!, routes) : '';
            return copy`${text}${weights}${routes ? otherPaths(pair.paths.length) : ''}`;
        }
        case 'shortest-path-minimum-weight': {
            const route = pair.route();
            if (!route) return noRoute;
            const {
                path,
                weights: { minimum, ties },
            } = route;
            if (!weighted || !minimum) return copy`No path weight is available.`;
            const edge = ends(nameOf(minimum.origin), nameOf(minimum.dest), directed);
            const rank = ties > 1 ? copy`is one of ${number(ties)} links tied for` : 'has';
            return copy`The link ${edge} ${rank} the lowest weight on this path (${number(
                path.minimumWeight,
            )}). The average link weight is ${mean(path.averageWeight)}.`;
        }
        case 'alternative-path-1':
        case 'alternative-path-2':
        case 'alternative-path-3': {
            const index = Number(slide.slice(-1));
            const primary = pair.paths[0];
            const path = pair.paths[index];
            if (!path) return copy`No additional path exists between the selected nodes.`;
            const delta = path.hopCount - primary.hopCount;
            const through = via(nameOf, path, primary);
            const size = linkCount(path.hopCount);
            let text = delta
                ? copy`The path through ${through} uses ${size}, ${number(delta)} more than the shortest path.`
                : copy`The path through ${through} also uses ${size}, so it is just as short.`;
            if (weighted) text = copy`${text}${routeWeightText(pair.route(index)!, true)}`;
            if (index === 1 && pair.paths.length > 2 && context.canExpandSlide !== false) {
                text = copy`${text} Select More about to see ${
                    pair.paths.length === 3 ? 'one other path' : 'two other paths'
                }.`;
            }
            return text;
        }
    }
    return undefined;
}

function compareMeans(route: number | undefined, network: number | undefined) {
    if (route === undefined || network === undefined || !Number.isFinite(route) || !Number.isFinite(network))
        return copy`No path weight is available.`;
    const summary = copy`The average link weight is ${mean(route)} on this path and ${mean(
        network,
    )} across the network.`;
    if (network <= 0) return summary;
    if (route === network) return copy`${summary} The averages are equal.`;
    const difference = (100 * Math.abs(route - network)) / network;
    return copy`${summary} The path average is ${mean(difference)}% ${route > network ? 'higher' : 'lower'}.`;
}

export function describeFollowPathSlide(
    slide: string,
    nodes: NodeItem[],
    links: LinkItem[],
    ids: string[],
    directed: boolean,
    context?: TourContext,
): string | undefined {
    return (
        routeCaption(slide, standaloneView(nodes, links, directed), {
            ids,
            legacyPath: !context,
            hasMeaningfulLinkWeights: context?.hasMeaningfulLinkWeights,
        }) || undefined
    );
}

export function routeCaption(slide: string, view: GraphView, query: PageQuery): string {
    return plainText(routeCaptionCopy(slide, view, query));
}

export function routeCaptionCopy(slide: string, view: GraphView, query: PageQuery): Copy {
    const { ids, legacyPath } = query;
    const { directed } = view;
    const weighted = query.hasMeaningfulLinkWeights !== false;
    const route = routeFacts(view, ids);
    const name = (id: string) => view.nodeById.get(id)?.name || id;
    const invalid = copy`Select consecutive nodes connected by links to define a path.`;
    const step = pathStop(slide);
    if (step) {
        const { index, kind, token } = step;
        const id = ids[index];
        if (!id) return copy`Select more connected nodes to continue this path.`;
        const current = name(id);
        if (kind === 'name') {
            if (token === 'a') return `The path starts at ${current}.`;
            return `${current} is stop ${index + 1} of ${ids.length}.`;
        }
        if (kind === 'next-link') {
            if (index + 1 >= ids.length) return copy`This is the final node in the selected path.`;
            const next = ids[index + 1];
            if (!route.valid) {
                if (view.between(id, next).length) return invalid;
                if (legacyPath && token === 'b') return copy`No next link connects these path nodes.`;
                return copy`No link connects ${current} to ${name(next)}.`;
            }
            const weight = view.weight(route.edgeIds[index]);
            if (legacyPath && token === 'b')
                return weight === undefined
                    ? copy`No weight is available for the next path link.`
                    : copy`The next path link has weight ${number(weight)}.`;
            const edge = ends(current, name(next), directed);
            return copy`The next link ${directed ? 'goes' : 'is'} ${edge}.${linkWeight(weight, weighted)}`;
        }
        const stop = route.stop(index);
        if (!stop) return invalid;
        if (kind === 'degree') {
            const position = !index
                ? 'the first stop'
                : index === ids.length - 1
                ? 'the last stop'
                : `stop ${index + 1} of ${ids.length}`;
            const { degree, hasLoop } = stop;
            if (hasLoop) {
                return copy`${current} is ${position}. Its degree across the network is ${number(
                    degree,
                )}. A link from a node to itself counts twice.`;
            }
            return copy`${current} is ${position} and has ${linkCount(degree)} across the network.`;
        }
        if (kind === 'outside-neighbors') {
            const count = stop.outsideNodeIds.length;
            if (!count) return `${current} has no neighbors outside this path.`;
            return `${current} has ${number(count)} ${count === 1 ? 'neighbor' : 'neighbors'} outside this path.`;
        }
    }

    if (!route.valid) return invalid;
    switch (slide) {
        case 'path-node-count':
            return copy`The path from ${name(ids[0])} to ${name(ids[ids.length - 1])} contains ${number(
                ids.length,
            )} nodes and ${linkCount(route.edgeIds.length)}.`;
        case 'path-average-weight-comparison':
            return weighted ? compareMeans(route.mean, route.networkMean) : copy`No path weight is available.`;
        case 'path-strongest-link':
        case 'path-weakest-link': {
            const strongest = slide === 'path-strongest-link';
            const extreme = strongest ? route.strongest : route.weakest;
            if (!weighted || !extreme) return copy`No path weight is available.`;
            const { link, weight, ties } = extreme;
            const adjective = strongest ? 'strongest' : 'weakest';
            const subject = ties > 1 ? copy`One of the ${adjective} links` : copy`The ${adjective} link`;
            const edge = ends(name(link.origin), name(link.dest), directed);
            return copy`${subject} on the path ${directed ? 'runs' : 'is'} ${edge}. Its weight is ${number(weight)}.`;
        }
    }
    return '';
}
