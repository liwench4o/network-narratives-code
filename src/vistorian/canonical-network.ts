import type { EventNetwork } from '../data/types';

export interface CanonicalNode {
    id: string;
    label: string;
    data: Record<string, unknown>;
}

export interface CanonicalLink {
    id: string;
    source: string;
    target: string;
    directed: boolean;
    weight: number;
    time?: string;
    linkType?: string;
    data: Record<string, unknown>;
}

export interface CanonicalNetwork {
    id: string;
    directed: boolean;
    nodes: CanonicalNode[];
    links: CanonicalLink[];
    time?: {
        field: '_time';
        values: string[];
        min: string;
        max: string;
    };
    linkTypes: string[];
}

export function toCanonicalNetwork(network: EventNetwork): CanonicalNetwork {
    const links: CanonicalLink[] = network.links.map((link) => ({
        id: link.id,
        source: link.source,
        target: link.target,
        directed: link.directed,
        weight: link.weight,
        time: link.time.toISOString(),
        linkType: link.type,
        data: {
            id: link.id,
            linkType: link.type,
            Content: link.type,
            linkWeight: link.weight,
            sourceLocation: link.sourceLocation || '',
            targetLocation: link.targetLocation || '',
        },
    }));
    const nodes: CanonicalNode[] = network.nodes.map((node) => ({
        id: node.id,
        label: node.label,
        data: { id: node.id, label: node.label },
    }));
    const values = Array.from(
        new Set(links.map((link) => link.time).filter((value): value is string => Boolean(value))),
    ).sort();

    return {
        id: network.id,
        directed: true,
        nodes,
        links,
        ...(values.length
            ? { time: { field: '_time' as const, values, min: values[0], max: values[values.length - 1] } }
            : {}),
        linkTypes: Array.from(new Set(links.map((link) => link.linkType || ''))).sort(),
    };
}
