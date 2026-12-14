import type { Flow } from '@flowmap.gl/core';

export interface CustomObject {
    [key: string]: any;
}

export interface Walkthrough {
    name: string;
    title: string;
    abstract: string;
    walkthrough: string;
    walkthroughType: string;
    selectionRequirement?: TourSelectionRequirement;
    children: Section[];
}

export interface Section {
    name: string;
    title: string;
    walkthrough: string;
    sectionType: string;
    /** Optional limits on TF-IDF recommendations. Sources use tour/section keys. */
    moreAbout?: {
        sources?: string[];
        allow?: string[];
        exclude?: string[];
        /** Insert all members in order or skip this group. */
        groups?: string[][];
    };
    children: Slide[];
}

export type SlideRequirement =
    | 'nodes'
    | 'links'
    | 'directed-links'
    | 'meaningful-link-weights'
    | 'time'
    | 'node-geography'
    | 'density'
    | 'degree'
    | 'clusterable';

export const canonicalSlideTopics = [
    'geography',
    'statistics',
    'weight',
    'density',
    'connectivity',
    'outliers',
    'node-neighbors',
    'overview',
    'nodes',
    'links',
    'temporal',
] as const;

export type SlideTopic = typeof canonicalSlideTopics[number];

export interface Slide {
    name: string;
    title: string;
    walkthrough: string;
    scope: string;
    linkType: string;
    weightType: string;
    topic: SlideTopic[];
    text: string;
    extensible: boolean;
    /** Ordered library IDs. An explicit empty list disables legacy extensions. */
    moreAbout?: string[];
    extension: string | null;
    requires?: SlideRequirement[];
    return?: string;
    children?: Slide[];
}

export interface WalkthroughListItem {
    name: string;
    title: string;
    type: string;
    abstract: string;
    selectionRequirement?: TourSelectionRequirement;
}

export type TourSelectionRequirement = 'dataset' | 'one-node' | 'two-nodes' | 'graph' | 'two-subgraphs' | 'path';

/**
 * The normalized selection state shared by data-tour metrics, text, and
 * visual adapters.  Keeping the shape explicit prevents each tour from
 * interpreting the current array of highlighted IDs differently.
 */
export type TourSelection =
    | { kind: 'none'; nodeIds: [] }
    | { kind: 'one-node'; nodeIds: [string] }
    | { kind: 'subgraph'; nodeIds: string[] }
    | { kind: 'two-nodes'; nodeIds: [string, string] }
    | { kind: 'two-subgraphs'; groups: { a: string[]; b: string[] } }
    | { kind: 'path'; nodeIds: string[] };

export interface TourContext {
    tourName?: string;
    hasMeaningfulLinkWeights?: boolean;
    canExpandSlide?: boolean;
    selection: TourSelection;
    isVistorian: boolean;
    hasGeography: boolean;
    hasTimeInfo: boolean;
    /** The dataset's single source of truth for path and adjacency direction. */
    directed?: boolean;
}

export interface TreeWidgetData {
    key: string;
    title: JSX.Element;
    selectable?: boolean;
    visited?: boolean;
    children?: TreeWidgetData[];
}

export interface LinkItem {
    _lid?: number;
    id?: string;
    origin: string;
    dest: string;
    weight: number;
    type?: string;
    time?: Date;
    color?: string;
}

export interface NodeItem {
    _nid: number;
    id: string;
    name: string;
    time?: Date;
    lon?: number;
    lat?: number;
    cluster?: string;
}

export const enum HighlightType {
    LOCATION = 'location',
    FLOW = 'flow',
}

export interface LocationHighlight {
    type: HighlightType.LOCATION;
    locationId: string;
}

export interface FlowHighlight {
    type: HighlightType.FLOW;
    flow: Flow;
}

export type Highlight = LocationHighlight | FlowHighlight;

export const termKeys = ['network', 'subgraph', 'node', 'link', 'weight'] as const;
export type TermKey = typeof termKeys[number];

export type Terminology = Record<TermKey, string> & {
    plurals?: Partial<Record<TermKey, string>>;
};
