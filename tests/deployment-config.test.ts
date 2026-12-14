import { describe, expect, it, onTestFinished } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { deploymentPaths, mapboxConfig } = require('../config/deployment.cjs');

describe('Mapbox build configuration', () => {
    it('uses only the local map settings and gives each explicit environment variable priority', () => {
        const root = mkdtempSync(join(tmpdir(), 'nn-mapbox-'));
        onTestFinished(() => rmSync(root, { recursive: true, force: true }));
        const file = join(root, '.env.local');
        expect(mapboxConfig({}, file)).toEqual({ token: '', style: '' });
        writeFileSync(file, 'MAPBOX_TOKEN="pk.local"\nMAPBOX_STYLE=mapbox://styles/example/light\nBUILD_DIR=other');
        expect(mapboxConfig({}, file)).toEqual({ token: 'pk.local', style: 'mapbox://styles/example/light' });
        expect(mapboxConfig({ MAPBOX_TOKEN: 'pk.ci' }, file)).toEqual({
            token: 'pk.ci',
            style: 'mapbox://styles/example/light',
        });
        expect(mapboxConfig({ MAPBOX_TOKEN: '', MAPBOX_STYLE: 'custom' }, file)).toEqual({
            token: '',
            style: 'custom',
        });
    });

    it('rejects secret tokens before bundling without printing the value', () => {
        expect(() => mapboxConfig({ MAPBOX_TOKEN: 'sk.private' })).toThrow(
            /^MAPBOX_TOKEN must be a public token \(pk\.\)\.$/,
        );
    });
});

describe('build deployment prefix validation', () => {
    it('normalizes a subdirectory and uses it for navigation by default', () => {
        expect(deploymentPaths({ ASSET_PATH: '/network-narratives' })).toEqual({
            assetPath: '/network-narratives/',
            appBasePath: '/network-narratives/',
        });
    });

    it('supports an independent CDN without navigating away from the app', () => {
        expect(deploymentPaths({ ASSET_PATH: 'https://cdn.example.com/v1', APP_BASE_PATH: '/app' })).toEqual({
            assetPath: 'https://cdn.example.com/v1/',
            appBasePath: '/app/',
        });
        expect(deploymentPaths({ ASSET_PATH: 'https://cdn.example.com' }).appBasePath).toBe('/');
    });

    it.each([
        './app',
        'app/',
        '//other.example/',
        '/app?query',
        '/app#fragment',
        '/app/../other',
        '/app//other',
        'javascript:alert(1)',
    ])('rejects ambiguous asset prefixes: %s', (ASSET_PATH) => expect(() => deploymentPaths({ ASSET_PATH })).toThrow());

    it('rejects cross-origin navigation and credential-bearing asset URLs', () => {
        expect(() => deploymentPaths({ APP_BASE_PATH: 'https://other.example/' })).toThrow();
        expect(() => deploymentPaths({ ASSET_PATH: 'https://user:pass@cdn.example/' })).toThrow();
    });
});
