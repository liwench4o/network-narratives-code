import { vi } from 'vitest';
import type App from '../../src/components/App';
import type { LinkItem, NodeItem } from '../../src/interfaces';
import type { NetworkIds } from '../../src/tour/adapters/network/ids';
import type { CanonicalNetwork } from '../../src/vistorian/canonical-network';
import { DirectRenderer, type NetPanoramaSelection } from '../../src/vistorian/direct-renderer';

// Stop at the viewer's paint boundary. DirectRenderer still resolves the actual
// datum references, writes parameters in order and suppresses duplicate frames.
export function attachViewer<T extends NetPanoramaSelection>(renderer: DirectRenderer, network: T) {
    const empty = (): NetPanoramaSelection => ({ nodes: [], links: [] });
    const state = {
        network,
        selectedNodes: empty(),
        tourFocus: empty(),
        tourEmphasis: empty(),
        tourFocusActive: false,
        tourLinkContext: {} as { ids?: Record<string, boolean> },
        temporalInactiveNodes: {},
        selectionHaloColors: {},
        nodeClusterColors: {},
        time: undefined as [number, number] | undefined,
    };
    const setParam = vi.fn((name: string, value: unknown, _notify?: boolean) => {
        Object.assign(state, { [name]: value });
    });
    const viewer = { state, setParam };
    Object.assign(renderer, { viewer });
    return viewer;
}

/** Bind distinct analysis and viewer IDs through the same import checks as App. */
export async function mountTourViewer(app: App, nodes: NodeItem[], links: LinkItem[], directed: boolean) {
    const network: CanonicalNetwork = {
        id: 'test',
        directed,
        linkTypes: [...new Set(links.flatMap((link) => (link.type ? [link.type] : [])))],
        nodes: nodes.map(({ id, name }) => ({ id: 'node-' + id, label: name, data: {} })),
        links: links.map(({ id, origin, dest, weight, time, type }) => ({
            id: 'event-' + id,
            source: 'node-' + origin,
            target: 'node-' + dest,
            weight,
            directed,
            linkType: type,
            time: time?.toISOString(),
            data: {},
        })),
    };
    const instance = app as any;
    instance.bindDirectNetwork(network, nodes, links);
    const { nodes: nodeIds, edges: linkIds } = instance.networkIds as NetworkIds;
    const mount = vi.spyOn(DirectRenderer.prototype, 'mount').mockResolvedValue(undefined);
    try {
        await instance.mountDirectRenderer(network);
        const renderer: DirectRenderer = instance.directRenderer;
        return { ...attachViewer(renderer, network), renderer, nodeIds, linkIds };
    } finally {
        mount.mockRestore();
    }
}
