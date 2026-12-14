import type { Terminology } from '../interfaces';
import type { EventListConfig } from './types';

interface Example {
    id: string;
    label: string;
    title: string;
    linkFileName: string;
    terminology?: Partial<Terminology>;
}

export type ExampleSource = Example &
    ({ format: 'flowmap'; nodeFileName: string } | ({ format: 'event-list' } & EventListConfig));

function flowmap(id: string, label: string, title: string, node: string, weight: string): ExampleSource {
    return {
        id,
        label,
        title,
        format: 'flowmap',
        terminology: { subgraph: 'region', node, link: 'flow', weight },
        nodeFileName: `locations-${id}.csv`,
        linkFileName: `flows-${id}.csv`,
    };
}

export const marieBoucher = {
    id: 'marie-boucher',
    label: 'Marie Boucher',
    title: 'Marie Boucher correspondence',
    format: 'event-list',
    terminology: { subgraph: 'group', node: 'person', link: 'event' },
    linkFileName: 'marieboucher.csv',
    idPrefix: 'marie',
    dateFormat: '%d/%m/%Y',
    columns: {
        source: ['Sender', 'Name1'],
        target: ['Receiver', 'Name2'],
        date: ['Date', 'Data'],
        type: ['Qualification', 'Content'],
        sourceLocation: ['Location_sender', 'Place1'],
        targetLocation: ['Location_receiver', 'Location_recipient', 'Place2'],
    },
} as const;

const commuters = flowmap(
    'commuters',
    'Netherlands Commuters',
    'Commuters in the Netherlands',
    'municipality',
    'commuter count',
);
export const defaultExampleDataset = { value: commuters.id, label: commuters.label };

export const exampleDatasets: readonly ExampleSource[] = [
    commuters,
    flowmap('relocation', 'Swiss Relocations', 'Relocations between Swiss cantons', 'canton', 'relocation count'),
    flowmap('migration', 'Sri Lanka Migration', 'Migration in Sri Lanka', 'district', 'migrant count'),
    flowmap('bike', 'London Bike Sharing', 'London bike sharing', 'station', 'trip count'),
    marieBoucher,
];
