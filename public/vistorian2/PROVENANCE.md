# Vistorian embedded resources

The viewer runtime and node-link template are maintained as repository-local artifacts. They are loaded through the configured asset prefix, which can be on the application origin or an independent CDN.

## Historical import record

The following information is preserved from this project's existing provenance note. It was not independently reverified against the upstream repository during this remediation:

- Repository: https://github.com/vistorian/vistorian
- Recorded revision: `e1ca46d7ab90144c7f9fe3b7b96ed929c22bc124`
- Recorded commit date and subject: `2025-08-01`, `wafflenode update`
- Recorded runtime SHA-256: `c4aa6b5bf29b4eefd99610dd66d8208387c95c2478f98280a65715a4cc57f91c`
- No upstream template SHA-256 was recorded.

These historical identifiers do not describe the current local files byte for byte. The runtime and template include project-specific changes; their full modification history has not been reconstructed here. This provenance work did not regenerate them from the recorded upstream revision.

## Current local snapshot

[`source-manifest.json`](source-manifest.json) records the current SHA-256 and byte count of `lib/netpanorama-template-viewer/index.js` and `templates/nodelink.json`. It identifies these local source bytes and preserves the historical record separately. Other files in this directory are not pinned by that two-resource source manifest.

Before building, run `node scripts/release-provenance.mjs verify` from the repository root. An intentional edit to either resource requires review and an explicit update of its source-manifest identity. The verifier never updates source hashes automatically and does not require a Git checkout or network access.

After building, run `node scripts/release-provenance.mjs write`. It rechecks the source manifest and writes `release-provenance.json` into the selected `BUILD_DIR` (default `dist`). The sidecar records the source and built resource identities separately, all distribution file hashes, the lockfile identity, and observed Node/npm/Webpack/TypeScript versions. The runtime output can differ from its source because Webpack/Terser may transform JavaScript. The distribution digest excludes the sidecar itself.

The recorded hashes identify observed files; they do not prove reproducibility from upstream or certify that every historical modification has been documented. The tool-version digest identifies the version metadata, not executable binaries.

## Notices

The prior provenance note stated that no license file accompanied these public build artifacts in the pinned upstream commit. That statement is retained as a historical record and was not independently reverified here. Preserve existing upstream notices and any notices accompanying future replacement distributions; this note does not establish license status.
