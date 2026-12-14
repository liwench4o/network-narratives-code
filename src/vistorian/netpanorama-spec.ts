import { CanonicalNetwork } from './canonical-network';

export interface NetPanoramaSpec {
    data: Array<{ name: string; values: Array<Record<string, unknown>> }>;
    network: Array<{
        name: string;
        parts: Array<Record<string, unknown>>;
        transform: Array<Record<string, unknown>>;
    }>;
}

function utcMilliseconds(value: string | undefined): number | undefined {
    if (!value) return undefined;
    const milliseconds = Date.parse(value);
    if (!Number.isFinite(milliseconds)) throw new Error(`Invalid link time: ${value}`);
    return milliseconds;
}

/**
 * Build the in-memory equivalent of Vistorian 2.0's link-table spec. The
 * viewer still receives the same data/network definitions as the upstream
 * Explorer, but no browser localStorage entry is required.
 */
export function toNetPanoramaSpec(network: CanonicalNetwork, template: 'nodelink' | 'nodelink-safe'): NetPanoramaSpec {
    if (template !== 'nodelink' && template !== 'nodelink-safe')
        throw new Error(`Unsupported NetPanorama template: ${template}`);

    const nodeRows = network.nodes.map((node) => ({
        id: node.id,
        name: node.label,
        _label: node.label,
        ...node.data,
    }));
    const linkRows = network.links.map((link) => ({
        id: link.id,
        source: link.source,
        target: link.target,
        directed: link.directed,
        linkType: link.linkType || '',
        Content: link.linkType || '',
        linkWeight: link.weight,
        ...link.data,
        // The canonical UTC date takes priority over imported metadata.
        _time: utcMilliseconds(link.time) ?? link.data?._time,
    }));

    return {
        data: [
            { name: 'nodes', values: nodeRows },
            { name: 'links', values: linkRows },
        ],
        network: [
            {
                name: 'network',
                parts: [
                    {
                        data: 'nodes',
                        yieldsNodes: [{ id_field: 'id', type: '_default_node_type', data: ['*'] }],
                    },
                    {
                        data: 'links',
                        yieldsLinks: [
                            {
                                source_id: { field: 'source' },
                                source_node_type: '_default_node_type',
                                target_id: { field: 'target' },
                                target_node_type: '_default_node_type',
                                addReverseLinks: false,
                                data: ['*'],
                            },
                        ],
                    },
                ],
                transform: [
                    { type: 'metric', metric: 'degree' },
                    { type: 'calculate', as: 'linkType', calculate: "datum.data['linkType']", for: 'links' },
                    { type: 'calculate', as: 'linkWeight', calculate: "datum.data['linkWeight']", for: 'links' },
                ],
            },
        ],
    };
}
