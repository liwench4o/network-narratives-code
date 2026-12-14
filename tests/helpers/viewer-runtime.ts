import { readFileSync } from 'node:fs';

// The pinned viewer exports its browser mount only. Exercise its real selection and zoom
// implementation without initializing the DOM, layout engine or drawing libraries.
const runtime = readFileSync(
    new URL('../../public/vistorian2/lib/netpanorama-template-viewer/index.js', import.meta.url),
    'utf8',
);

function section(startMarker: string, endMarker: string) {
    const start = runtime.indexOf(startMarker);
    const end = runtime.indexOf(endMarker, start + startMarker.length);
    if (start < 0 || end <= start + startMarker.length) {
        throw new Error(`Missing or out-of-order viewer markers: ${startMarker} … ${endMarker}`);
    }
    return runtime.slice(start, end);
}

export const { View, parseZoomSpec } = new Function(`
    const ${section('parseZoomSpec = ', ', parsePanSpec = ')};
    const ${section('parsePanSpec = ', ', scaleLayoutToBounds = ')};
    ${section('function calculateZoomTransform(', '\nconst vegaZoomConst')}
    ${section('class GraphgraView {', '\nfunction initialize(e)')}
    return { View: GraphgraView, parseZoomSpec };
`)();
