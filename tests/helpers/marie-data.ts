import { readFileSync } from 'node:fs';
import { csvParse } from 'd3';
import { parseEventRows } from '../../src/data/event-list-adapter';
import { marieBoucher } from '../../src/data/examples';

export function marieNetwork() {
    const file = new URL('../../assets/data/marie-boucher/marieboucher.csv', import.meta.url);
    return parseEventRows(marieBoucher, csvParse(readFileSync(file, 'utf8')), { skipInvalidRows: true });
}
