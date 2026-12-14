/** Build-time validated prefix, independent of the current HTML directory. */
export function assetUrl(relativePath: string): string {
    return `${process.env.ASSET_PATH || '/'}${relativePath}`;
}

/** Navigation stays on the application origin even when assets use a CDN. */
export function appUrl(relativePath: string): string {
    return `${process.env.APP_BASE_PATH || '/'}${relativePath}`;
}
