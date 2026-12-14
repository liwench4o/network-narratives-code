const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

function mapboxConfig(env = process.env, file = join(__dirname, '..', '.env.local')) {
    // Read only the two public map settings. Local files must never change the build output directory.
    const local = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
    const token = (env.MAPBOX_TOKEN ?? local.MAPBOX_TOKEN ?? '').trim();
    const style = (env.MAPBOX_STYLE ?? local.MAPBOX_STYLE ?? '').trim();
    if (token && !token.startsWith('pk.')) throw new Error('MAPBOX_TOKEN must be a public token (pk.).');
    return { token, style };
}

function normalizePrefix(value, name, allowOrigin) {
    const prefix = value || '/';
    if (prefix.trim() !== prefix || /[?#\\\s]/.test(prefix)) {
        throw new Error(`${name} must be a root-relative path or an HTTPS URL without query or fragment`);
    }
    let pathname = prefix;
    if (allowOrigin && prefix.startsWith('https://')) {
        const url = new URL(prefix);
        if (url.username || url.password) throw new Error(`${name} must not contain credentials`);
        const pathStart = prefix.indexOf('/', 'https://'.length);
        pathname = pathStart < 0 ? '/' : prefix.slice(pathStart);
    } else if (!prefix.startsWith('/') || prefix.startsWith('//')) {
        throw new Error(`${name} must start with a single slash${allowOrigin ? ' or https://' : ''}`);
    }
    if (pathname.includes('//') || pathname.split('/').some((part) => ['.', '..'].includes(decodeURIComponent(part)))) {
        throw new Error(`${name} must not contain duplicate separators or relative path segments`);
    }
    return prefix.endsWith('/') ? prefix : `${prefix}/`;
}

function deploymentPaths(env = process.env) {
    const appDefault = env.ASSET_PATH?.startsWith('/') ? env.ASSET_PATH : '/';
    const appBasePath = normalizePrefix(env.APP_BASE_PATH || appDefault, 'APP_BASE_PATH', false);
    const assetPath = normalizePrefix(env.ASSET_PATH || appBasePath, 'ASSET_PATH', true);
    return { appBasePath, assetPath };
}

module.exports = { deploymentPaths, mapboxConfig };
