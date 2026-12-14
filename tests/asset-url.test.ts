import { afterEach, describe, expect, it, vi } from 'vitest';
import { assetUrl, appUrl } from '../src/asset-url';

afterEach(() => vi.unstubAllEnvs());

describe('deployment resource URLs', () => {
    it('keeps assets at the application prefix from either HTML entry', () => {
        vi.stubEnv('ASSET_PATH', '/network-narratives/');
        vi.stubEnv('APP_BASE_PATH', '/network-narratives/');
        const asset = assetUrl('assets/data/marie-boucher/marieboucher.csv');
        expect(new URL(asset, 'https://example.com/network-narratives/').pathname).toBe(
            '/network-narratives/assets/data/marie-boucher/marieboucher.csv',
        );
        expect(new URL(asset, 'https://example.com/network-narratives/tours/').pathname).toBe(
            '/network-narratives/assets/data/marie-boucher/marieboucher.csv',
        );
        expect(appUrl('tours/')).toBe('/network-narratives/tours/');
        expect(appUrl('')).toBe('/network-narratives/');
        expect(assetUrl('vistorian2')).toBe('/network-narratives/vistorian2');
    });

    it('keeps navigation on the application when assets use a CDN', () => {
        vi.stubEnv('ASSET_PATH', 'https://cdn.example.com/releases/v1/');
        vi.stubEnv('APP_BASE_PATH', '/network-narratives/');
        expect(assetUrl('assets/images/tour-network-overview.png')).toBe(
            'https://cdn.example.com/releases/v1/assets/images/tour-network-overview.png',
        );
        expect(appUrl('tours/')).toBe('/network-narratives/tours/');
    });

    it('defaults both entrypoints to the site root', () => {
        vi.stubEnv('ASSET_PATH', '');
        vi.stubEnv('APP_BASE_PATH', '');
        expect(assetUrl('assets/walkthroughs/network-overview.json')).toBe(
            '/assets/walkthroughs/network-overview.json',
        );
        expect(appUrl('tours/')).toBe('/tours/');
    });
});
