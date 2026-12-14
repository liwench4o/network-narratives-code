export interface NodeSchema {
    id: number;
    label: number;
    location: number;
    nodeType: number;
    time: number;
    shape?: number;
    color?: number;
    name: string;
    [key: string]: number | string | undefined;
}

export interface LinkSchema {
    id: number;
    source: number;
    target: number;
    weight?: number;
    linkType: number;
    directed: number;
    time: number;
    name: string;
    [key: string]: number | string | undefined;
}

export interface LocationSchema {
    id: number;
    label: number;
    geoname: number;
    latitude: number;
    longitude: number;
    x: number;
    y: number;
    z: number;
    radius: number;
    name: string;
    [key: string]: number | string | undefined;
}

export interface DataSet {
    name: string;
    nodeTable: any[][];
    linkTable: any[][];
    nodeSchema: NodeSchema;
    linkSchema: LinkSchema;
    locationTable?: any[][];
    locationSchema?: LocationSchema;
    selections: any[];
    timeFormat?: string;
    directed: boolean;
    [key: string]: any;
}
