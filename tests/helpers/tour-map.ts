import GeoFlow from '../../src/components/GeoFlow';
import type { LinkItem, NodeItem, TourSelection } from '../../src/interfaces';
import { createGeoLayers } from '../../src/tour/adapters/geo/layers';
import { projectGeo, standaloneGeoPage } from '../../src/tour/adapters/geo/plan';

/** Resolve the same source rows as GeoFlow and exercise the real, non-interactive projection. */
export function staticMapLayers(
    slide: string,
    nodes: NodeItem[],
    links: LinkItem[],
    selectedIds: string[] = [],
    selection?: TourSelection,
    directed?: boolean,
) {
    const page = standaloneGeoPage(slide, nodes, links, selectedIds, selection, directed);
    return page ? createGeoLayers(projectGeo(page.scene, page.view, 'static')) : [];
}

/** Exercise the interactive slide renderer without mounting Mapbox or DeckGL. */
export function tourMap(nodes: NodeItem[], links: LinkItem[], directed = true) {
    return (slideName: string, selection: TourSelection = { kind: 'none', nodeIds: [] }) => {
        const selectedIds =
            selection.kind === 'two-subgraphs' ? [...selection.groups.a, ...selection.groups.b] : selection.nodeIds;
        const map = new GeoFlow({
            locations: nodes,
            flows: links,
            selectedLocationIds: selectedIds,
            tourSelection: selection,
            slideName,
            activeTourSlide: true,
            directed,
            mapDrawingControlVisible: false,
            onNodeSelectionChange() {},
        });
        return map.getSlideScene(slideName, nodes, links, selectedIds, selection, directed);
    };
}
