import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
    resolve: {
        alias: {
            // netclustering 0.0.4 publishes a missing main entry but includes
            // the real ESM implementation under this filename.
            netclustering: fileURLToPath(
                new URL('./node_modules/netclustering/dist/netclustering.esm.js', import.meta.url),
            ),
        },
    },
    test: {
        environment: 'node',
        include: ['tests/**/*.test.ts'],
    },
});
