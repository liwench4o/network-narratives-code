import { readFileSync } from 'node:fs';
import { csvParse } from 'd3';
import { parseFlowmapRows } from '../../src/data/flowmap-adapter';

const csv = (file: string) =>
    csvParse(readFileSync(new URL(`../../assets/data/commuters/${file}-commuters.csv`, import.meta.url), 'utf8'));

export const { nodes: locations, links: flows } = parseFlowmapRows(csv('locations'), csv('flows'));
