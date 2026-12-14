import type { CaptionFields, Copy } from './terminology';
import type { TourSelection } from '../interfaces';
import type { PathHighlight } from '../path-slide-focus';
import type { TourFocus } from './focus';
import type { GroupLayer } from './families/groups';
import type { Partition } from './families/partition';
import type { GraphView } from './graph-view';

export interface LegendItem {
    readonly label: string;
    readonly labelTemplate?: Copy;
    readonly color: string;
    readonly line?: boolean;
}

export interface Entities {
    readonly nodes: readonly string[];
    readonly edges: readonly string[];
}

export interface Mark extends Entities {
    readonly key: string;
    readonly role: 'metric' | 'context';
    readonly style?: 'unit' | 'weighted' | 'nodes' | 'links' | 'outliers';
    readonly group?: string;
}

/** The subject can include evidence drawn in the background. Only emphasis names the winner. */
export interface TourScene {
    readonly time?: {
        readonly kind: 'set';
        readonly range: readonly [number, number];
        readonly inactive: readonly string[];
    };
    readonly selection?: TourSelection;
    readonly legend?: readonly LegendItem[];
    readonly contextEdges?: readonly string[];
    readonly paint?: Pick<TourFocus, 'nodeColors' | 'nodeOpacities' | 'linkColors' | 'linkOpacities' | 'linkMode'>;
    readonly route?: {
        id: string;
        ids: string[];
        edgeIds: string[];
        highlights: PathHighlight[];
        candidateIds?: string[];
        candidateEdgeIds?: string[];
    };
    readonly comparison?:
        | { kind: 'pair'; id: string; ids: string[]; focus: TourFocus }
        | { kind: 'groups'; id: string; layers: GroupLayer[] };
    readonly clusterOrder?: readonly string[];
    readonly clusterByNode?: ReadonlyMap<string, string>;
    /** Keep the active partition separate from the nodes faded by the current filters. */
    readonly community?: {
        readonly partition: Partition;
        readonly inactive: readonly string[];
    };
    readonly background: 'unit' | 'overview' | 'weighted' | 'none';
    readonly marks: readonly Mark[];
    readonly focus: 'neutral' | Entities;
    readonly emphasis: Entities;
    readonly subject: 'overview' | Entities;
    readonly picking: 'marks' | 'none';
}

export type Outcome<F> = { kind: 'ready'; fact: F } | { kind: 'unavailable'; reason: string };

export interface SlideDefinition<F> {
    eligible(view: GraphView): boolean;
    resolve(view: GraphView): Outcome<F>;
    caption(fact: F): string;
    captionTemplate?(fact: F): Copy;
    scene(fact: F): TourScene;
}

export interface ResolvedPage extends CaptionFields {
    readonly kind: 'ready' | 'unavailable';
    readonly view: GraphView;
    readonly scene: TourScene;
}
