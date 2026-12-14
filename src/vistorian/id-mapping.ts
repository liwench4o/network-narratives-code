/** Explicit external-to-renderer ID mapping used by the direct renderer. */
export interface IdMapping {
    externalToInternal: Map<string, string>;
    internalToExternal: Map<string, string>;
}

export function createIdMapping(
    externalIds: readonly (string | number)[],
    internalIds: readonly (string | number)[],
): IdMapping {
    if (externalIds.length !== internalIds.length) {
        throw new Error(`Cannot map ${externalIds.length} external ids to ${internalIds.length} internal ids`);
    }
    const externalToInternal = new Map<string, string>();
    const internalToExternal = new Map<string, string>();
    externalIds.forEach((externalId, index) => {
        const external = String(externalId);
        const internal = String(internalIds[index]);
        if (externalToInternal.has(external) || internalToExternal.has(internal)) {
            throw new Error(`Duplicate network id in mapping: ${external} -> ${internal}`);
        }
        externalToInternal.set(external, internal);
        internalToExternal.set(internal, external);
    });
    return { externalToInternal, internalToExternal };
}

export function mapIds(ids: readonly (string | number)[], mapping: ReadonlyMap<string, string>): string[] {
    return ids.map((id) => mapping.get(String(id)) || String(id));
}
