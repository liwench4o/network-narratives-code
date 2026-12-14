import { csv } from 'd3';
import { assetUrl } from '../asset-url';
import { toCanonicalNetwork } from '../vistorian/canonical-network';
import { convertVistorianLinkData, convertVistorianNodeData, toVistorianDataSet } from '../vistorian/dataset';
import { parseEventRows } from './event-list-adapter';
import type { ExampleSource } from './examples';
import { parseFlowmapRows } from './flowmap-adapter';

export async function loadExampleData(source: ExampleSource) {
    const read = (file: string) => csv(assetUrl(`assets/data/${source.id}/${file}`));
    if (source.format === 'flowmap') {
        const [locations, flows] = await Promise.all([read(source.nodeFileName), read(source.linkFileName)]);
        return { format: source.format, ...parseFlowmapRows(locations, flows) };
    }

    // Both consumers must see exactly the same valid rows in the same order.
    const events = parseEventRows(source, await read(source.linkFileName), { skipInvalidRows: true });
    if (!events.links.length) {
        throw new Error(
            `${source.label} has no valid events. Check the source, target and date columns in ${source.linkFileName}.`,
        );
    }
    const dataset = toVistorianDataSet(events);
    return {
        format: source.format,
        dataset,
        network: toCanonicalNetwork(events),
        nodes: convertVistorianNodeData(dataset),
        links: convertVistorianLinkData(dataset),
    };
}
