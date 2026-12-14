import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Run the distributed browser library with its real DynamicGraph indexing in Node.
const runtime = readFileSync(require.resolve('vistorian-core/lib/vistorian-core.js'), 'utf8');
const core = runInNewContext(runtime + '; vc', {
    window: { addEventListener() {} },
    localStorage: {},
    document: { createElement: () => ({ style: {} }), documentElement: { style: {} } },
    Date,
});
export const dynamicgraph = core.dynamicgraph;
