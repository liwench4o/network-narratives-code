import { copy, plainText } from '../terminology';
import { buildCentralityGraph } from '../../vistorian/centrality-graph';
import type { GraphView } from '../graph-view';
import type { Entities, SlideDefinition } from '../scene';

const centrality = require('ngraph.centrality');
type Measure = 'closeness' | 'betweenness';
interface CentralityCache {
    graph?: ReturnType<typeof buildCentralityGraph>;
    closeness?: readonly ScoreRow[];
    betweenness?: readonly ScoreRow[];
}
const rankings = new WeakMap<GraphView, CentralityCache>();

export interface ScoreRow {
    readonly id: string;
    readonly score: number;
    readonly position: number;
    readonly rank: number;
    readonly tieCount: number;
}

export interface CentralityFact {
    readonly row: ScoreRow;
    readonly name: string;
    readonly directed: boolean;
    readonly evidence: Entities;
    readonly filtered: boolean;
}

function centralityRows(measure: Measure, view: GraphView): readonly ScoreRow[] {
    let entry = rankings.get(view);
    if (!entry) rankings.set(view, (entry = {}));
    const cached = entry[measure];
    if (cached) return cached;

    // Both algorithms read the same topology. Once both rankings exist only the scores are needed.
    const graph = (entry.graph ??= buildCentralityGraph(view.edges));
    const scores = centrality[measure](graph, view.directed);
    const sorted = Object.entries(scores)
        .map(([id, score]) => ({ id, score: Number(score) }))
        .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

    // Ties share the first position of their run as a rank, before any display rounding.
    const rows: ScoreRow[] = [];
    for (let first = 0; first < sorted.length; ) {
        let end = first + 1;
        while (end < sorted.length && sorted[end].score === sorted[first].score) end++;
        for (let i = first; i < end; i++) {
            rows.push({ ...sorted[i], position: i + 1, rank: first + 1, tieCount: end - first });
        }
        first = end;
    }
    entry[measure] = rows;
    if (entry.closeness && entry.betweenness) entry.graph = undefined;
    return rows;
}

export function closenessRows(view: GraphView) {
    return centralityRows('closeness', view);
}

function ordinal(rank: number) {
    const lastTwo = rank % 100;
    const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][rank % 10] || 'th';
    return rank + suffix;
}

function centralityCaption(measure: Measure, { row, name, directed, filtered }: CentralityFact) {
    const place = row.rank === 1 ? 'highest' : `${ordinal(row.rank)} highest`;
    let text = copy`${name} has the ${place} ${measure} centrality (${row.score.toFixed(2)}).`;
    if (row.tieCount > 1) text = copy`${text} ${row.tieCount} nodes are tied for this rank.`;
    if (measure === 'betweenness' && row.rank === 1) {
        text = copy`${text} This measures how often a node lies on shortest paths between other nodes.`;
    } else if (row.rank === 1 && row.score > 0) {
        const unit = directed ? copy`directed links` : copy`links`;
        text = copy`${text} Shortest paths to other reachable nodes use the fewest ${unit} on average.`;
    }
    if (filtered) text = copy`${text} This ranking uses the current filters.`;
    return text;
}

function centralityDefinition(measure: Measure, position: number): SlideDefinition<CentralityFact> {
    const eligible = (view: GraphView) =>
        Number.isInteger(position) && position > 0 && position <= view.connectedNodeCount;
    return {
        eligible,
        resolve(view) {
            if (!eligible(view)) {
                return { kind: 'unavailable', reason: `No node is available at this ${measure} centrality rank.` };
            }
            const row = centralityRows(measure, view)[position - 1];
            const edges = view.incident(row.id);
            const nodes = new Set([row.id]);
            for (const id of edges) {
                const edge = view.edgeById.get(id)!;
                nodes.add(edge.origin);
                nodes.add(edge.dest);
            }
            return {
                kind: 'ready',
                fact: {
                    row,
                    name: view.nodeById.get(row.id)!.name,
                    directed: view.directed,
                    filtered: view.filtered,
                    evidence: { nodes: [...nodes], edges },
                },
            };
        },
        caption: (fact) => plainText(centralityCaption(measure, fact)),
        captionTemplate: (fact) => centralityCaption(measure, fact),
        scene({ row, evidence }) {
            return {
                background: 'unit',
                focus: evidence,
                subject: evidence,
                emphasis: { nodes: [row.id], edges: [] },
                marks: [{ key: measure, role: 'metric', ...evidence }],
                picking: 'marks',
            };
        },
    };
}

export function closenessDefinition(position: number) {
    return centralityDefinition('closeness', position);
}

export function betweennessDefinition(position: number) {
    return centralityDefinition('betweenness', position);
}
