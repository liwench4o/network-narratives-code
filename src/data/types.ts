export type DataRow = Record<string, unknown>;

// Aliases are ordered from the preferred column to older export names.
type ColumnNames = readonly [string, ...string[]];

export interface EventListConfig {
    id: string;
    /** Override the dataset ID when existing viewer IDs use a different prefix. */
    idPrefix?: string;
    /** D3 UTC format, for example %d/%m/%Y. */
    dateFormat: string;
    columns: {
        source: ColumnNames;
        target: ColumnNames;
        date: ColumnNames;
        type?: ColumnNames;
        sourceLocation?: ColumnNames;
        targetLocation?: ColumnNames;
    };
}

export interface EventLink {
    id: string;
    source: string;
    target: string;
    type: string;
    directed: true;
    weight: 1;
    time: Date;
    sourceLocation?: string;
    targetLocation?: string;
}

export interface EventNetwork {
    id: string;
    nodes: { id: string; label: string }[];
    links: EventLink[];
    skippedRows: number[];
}
