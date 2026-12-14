# Testing NetworkNarratives

Run `npm ci` from the repository root, then `npm run test:ci` for all Vitest
tests. The commands below select smaller groups. Follow the [example walkthrough](../README.md#reproduce-the-screenshot)
to compare the results with the interface. Tests use the bundled CSVs and
exercise both projections without contacting a tile provider.

## Research results

The [statistical unit tests](tour-statistical-units.test.ts) distinguish flow density
from events per 100 node pairs. The [Marie Boucher tests](marie-temporal-tour.test.ts)
check event counts against the [period boundaries](../src/temporal-metrics.ts).
The [commuter route tests](commuter-routes.test.ts) give ordered selections and expected paths.

```sh
npm run validate-tours
npm run test:ci -- tests/tour-adapter-parity.test.ts tests/legacy-tour-contract.test.ts
npm run test:ci -- tests/commuter-routes.test.ts tests/directional-metrics.test.ts tests/netherlands-caption-accuracy.test.ts
npm run test:ci -- tests/marie-boucher-adapter.test.ts tests/marie-temporal-tour.test.ts tests/tour-history.test.ts
npm run test:ci -- tests/tour-statistical-units.test.ts tests/tour-weight-observations.test.ts
```

If counts differ, [check the CSV hashes](../assets/data/README.md#verify-the-snapshot)
first. Preserve leading zeros, event IDs and row order. Compare the selected
population and direction, then check whether the page uses the current brush or
the history for the selected relationship types. Registry failures identify
the slide or template. Fix the source definition and the library together.

### Full commuter matrix

The [commuter matrix](commuters-map-contracts.test.ts) uses the full graph for
all main slides. By default, expensive optional whole-network rankings use
the first 80 municipalities and the flows between them. The full run below
uses all 388 municipalities for both projections on every page. It can take
longer than the default suite. The temporary directory keeps output outside
the repository.

```sh
audit_dir=$(mktemp -d)
COMMUTERS_AUDIT_OUTPUT="$audit_dir/layers.json" npm run test:ci -- tests/commuters-map-contracts.test.ts
node -p "require(process.argv[1]).length" "$audit_dir/layers.json"
```

The current matrix records 181 page cases twice, once for static layers and
once for interactive layers. Compare two full runs with `cmp` or inspect the
first differing tour, slide and layer. Identical graph inputs are frozen and
shared. The cold-cache check uses fresh arrays and separately replaces each
one to verify invalidation.

## Interactions and rendering

```sh
npm run test:ci -- tests/tour-index-reuse.test.ts tests/tour-graph-view.test.ts tests/tour-pair-facts.test.ts tests/tour-cache.test.ts
npm run test:ci -- tests/centrality-graph-lifecycle.test.ts tests/network-renderer-lifecycle.test.ts tests/geo-flow-preview.test.ts
npm run test:ci -- tests/map-selection-layers.test.ts tests/tour-geo-projection.test.ts tests/tour-network-projection.test.ts
npm run test:ci -- tests/app-direct-selection-mapping.test.ts tests/netpanorama-interaction-policy.test.ts tests/canvas-controls-style.test.ts
npm run test:ci -- tests/terminology*.test.ts tests/tour-projection.test.ts
```

For a cache failure, compare source-row visits, weight reads and algorithm
calls before and after a selection, time change or dataset replacement. For a
rendering failure, follow the original event IDs through the scene and then
the map layers or viewer commands. A missing [viewer marker](helpers/viewer-runtime.ts)
calls for reviewing the [pinned runtime](../public/vistorian2/PROVENANCE.md).
The terminology checks cover singulars and plurals, names and IDs, the dialog,
stored preferences and the displayed captions and legends.

## Release checks

```sh
npm run test:ci -- tests/antd-styles.test.ts tests/deferred-loading.test.ts
npm run test:release
npm run check:release
```

`test:release` runs the Node.js checks independently. The full release command
already includes these checks and Vitest. Run `npm run check:audit` separately
with registry access. For an install failure, review [the patch manifest](../scripts/legacy-security-patches.json).
For a build failure, check the asset prefix, source hashes and the entry gzip
totals in [deployment verification](../deploy/README.md#release-verification).
Use the [browser checklist](../deploy/README.md#browser-checks) to verify WebGL,
lazy resources and workers on a real host.

The project [TypeScript configuration](../tsconfig.json) checks `src/` and
`typings/`. Vitest executes the test files separately. Passing the release
checks does not imply a strict TypeScript check of every test fixture.
