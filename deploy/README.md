# Deploy NetworkNarratives

Run commands from the repository root. For a local production preview use a
fresh installation, build the site and serve it over HTTP.
Configure [Mapbox](#mapbox) before building if you want a basemap.

```sh
npm ci
npm run build-prod
npm run preview
```

The preview serves `dist/` on the local machine with caching disabled. Open
[the explorer](http://localhost:8080/) and [Tours](http://localhost:8080/tours/).
Serve both HTML files with `assets/`, `vistorian2/`, workers and chunks. Opening
the HTML through `file://` breaks resource loading. For development, `npm start`
uses port 8090. `npm run build-dev` builds the development files without a server.

## Toolchain and environment

Use Node 24.18.0 (`.nvmrc`) and npm 11.21.1 (`packageManager`). npm 11.16 or
newer in the 11.x line is also supported. Install build dependencies with `npm ci`.
Only the complete output directory is needed by the static production host.

The existing `react-map-gl-draw` integration uses React 17 and react-map-gl 6.
Its published peer metadata still requests React 16/map-gl 5. The package-specific
`overrides` retain the application's tested versions without disabling peer
checks for every dependency. Keep `@turf/area` as a direct dependency while using
`@nebula.gl/edit-modes` 0.21.1. Its area measurement module imports that package
at startup without declaring it. Verify selection and drawing after a clean install.

## Mapbox

For a new checkout, run this command from the repository root to create the
local settings file without overwriting an existing one.

```sh
cp -n .env.example .env.local
```

Set `MAPBOX_TOKEN` in `.env.local` to a public token beginning with `pk.`. The
optional `MAPBOX_STYLE` defaults to `mapbox://styles/mapbox/light-v10`.
For a [URL-restricted token](https://docs.mapbox.com/accounts/guides/tokens/#url-restrictions),
allow `http://localhost:8090/` for `npm start` and `http://localhost:8080/`
for `npm run preview`. Open those URLs in the browser. Mapbox does not accept
IP addresses such as `127.0.0.1` in the allowed list. Use a separate token
restricted to `https://networknarratives.github.io/` for the hosted demo.

Webpack reads only these two settings from `.env.local`. Shell and CI values
take priority, including an explicitly empty token. Restart `npm start` or
rerun `npm run build-prod` after changing them. Supply deployment paths and
`BUILD_DIR` through the shell or CI.

Only [`.env.example`](../.env.example) belongs in Git. Deploy the contents of
`dist/` without environment files. Anyone can read the public token in the
built JavaScript. Never use a secret token. The browser needs internet access
for Mapbox styles and tiles. With no token, the data layers render without
a basemap.

The [verification workflow](../.github/workflows/production.yml) uses the optional
`MAPBOX_TOKEN` repository secret for the public token on pushes and manual runs.
Pull requests build without the token. Set the `MAPBOX_STYLE` repository variable
to override the default. The workflow only verifies the build.

Before distributing a build, review the [dependency checks](#dependency-review),
[dataset sources and reuse](../assets/data/README.md#version-and-reuse) and
[viewer notices](../public/vistorian2/PROVENANCE.md#notices).
Files under `assets/` are copied to publicly served paths.
The five tour diagrams in `assets/images` retain their original PNG bytes.

## Deployment paths

The default build is mounted at `/`. For a subdirectory, build and then mount
the **whole** output directory at the same prefix.

```sh
APP_BASE_PATH=/network-narratives/ npm run build-prod
```

`ASSET_PATH` defaults to `APP_BASE_PATH`. It can be an independent HTTPS CDN URL.
Navigation stays at `APP_BASE_PATH` on the application origin. If only a root-relative
`ASSET_PATH` is supplied, it also becomes the application prefix. Trailing slashes
are normalized. Relative prefixes, query strings and fragments are rejected.

```sh
APP_BASE_PATH=/network-narratives/ ASSET_PATH=https://cdn.example.com/releases/v1/ npm run build-prod
BUILD_DIR=/tmp/network-narratives-build npm run build-prod
```

The CDN must allow cross-origin requests for JavaScript modules and fetched
CSV/JSON files, and provide the correct MIME types.
Validate workers and CSP on the target origin. `BUILD_DIR` selects the output
directory. Webpack cleans that directory, so use a dedicated build folder.

For the example prefix, serve the explorer at `/network-narratives/` and Tours at
`/network-narratives/tours/`. The preview command mounts `dist` at the root.
Use a host that mounts the output at the selected prefix for subdirectory tests.

## Caching and releases

Generated JS/CSS filenames include a content hash. Those files may use
`Cache-Control: public, max-age=31536000, immutable`. HTML and stable URLs
(workers, viewer, templates, CSV/JSON and copied images) must revalidate with
`Cache-Control: no-cache` until they have their own release-versioned URLs.
See [the Nginx example](nginx.conf) for a root-mounted deployment. For a
subdirectory, place the output beneath the web root at that path and adapt the
hashed-asset location to include the prefix. Do not redirect missing JS to HTML.

Upload a complete new release before switching the served HTML. Keep old hashed
JS/CSS available at their original URLs for existing tabs' delayed imports. A
symlink switch alone does not retain them. Stable external runtime/templates must
remain backward compatible, or be deployed beneath a versioned asset prefix with
the previous prefix retained. Enable gzip/Brotli at the production host and verify
actual headers, MIME types, `/tours/`, and 404 responses. Use `npm start` only for development.

Run `npm run check:release` before releasing. The [release checks](#release-verification)
include the renderer, templates, production build and size budgets.

To roll back, restore the previous HTML and matching stable assets together.
Keep both sets of hashed chunks reachable until old sessions have drained.
Confirm that the restored entry points load their lazy resources.

## Release verification

Run `npm run check:release` after installation. It runs non-mutating lint,
release-script/security regressions, patch/source identity checks, TypeScript,
all application tests, tour validation, one production build, output provenance
and asset/size checks. Existing formatting warnings remain visible. Lint errors
fail the gate. `npm run lint:fix` is the explicit opt-in command that changes files.

The GitHub workflow runs both `/` and `/network-narratives/` builds. Each job
installs from the lockfile and performs one complete release gate. On success it
saves both HTML entries, their resources, a size report, audit results and
`dist/release-provenance.json`. It verifies artifacts without deploying them.

Production Webpack warns when an entry exceeds 1.75 MiB of uncompressed JS/CSS or
a generated JS/CSS file exceeds 3 MiB. The single-file limit covers lazy chunks
(including the 2.70 MiB Monaco editor) and workers. Copied data, diagrams and the
standalone viewer are checked separately for presence in the release. Each tour
diagram must match the source PNG byte for byte. The viewer has a source identity check.

`npm run check:artifacts` fails if either HTML entry exceeds its gzip budget in
`scripts/release-budgets.json`. Each budget allows 10% growth over the recorded
production build. The measurement covers direct JS/CSS references and excludes
lazy chunks, images, data and Mapbox traffic. Use `node scripts/check-release.mjs --json`
to inspect an existing build. To save the same report during release verification,
run `RELEASE_REPORT_PATH=release-report.json npm run check:release`. Use a new filename
in an existing directory outside the build output. Relative paths start at the repository root.

Each entry imports the Ant Design v4 `style/css` modules for its own components
before application overrides. Update the relevant imports in `src/index.tsx` or
`src/tours/index.tsx` when adding components. Vistorian Core loads after a valid
event list is read. The empty canvas and geographic datasets do not require it.

To reproduce the two offline jobs locally, use separate output directories.

```sh
APP_BASE_PATH=/ ASSET_PATH=/ BUILD_DIR=dist/root npm run check:release
APP_BASE_PATH=/network-narratives/ ASSET_PATH=/network-narratives/ BUILD_DIR=dist/prefix npm run check:release
```

## Dependency review

The [workflow](../.github/workflows/production.yml) runs `npm run check:audit`
separately from the offline release checks. The [audit script](../scripts/audit-gate.mjs)
compares the live npm report with the [advisory baseline](../scripts/audit-baseline.json).
New advisories, higher severity, critical findings, incomplete reports and an
expired review block the release check. The deadline is 00:00 UTC on `reviewBefore`.

Use `npm explain <package>` to identify the affected dependency paths. Check the
[patch manifest](../scripts/legacy-security-patches.json) and run `npm run check:patches`
to verify the installed files. Record the mitigation and test results for each
remaining advisory before updating the baseline or its review date.

### Review on 2026-12-14

The lockfile update reduced the live npm report from 11 distinct advisories to
two. Both still appear as high severity because npm checks published versions.
The five affected package entries include parents that depend on these libraries.
The next review is due before 2027-01-14 at 00:00 UTC.

-   [d3-color](https://github.com/advisories/GHSA-36jr-mh4h-2g58).
    D3 5 and Flowmap use versions 1.4.1 and 2.0.0. Installation applies the
    [upstream parser fix](https://github.com/d3/d3-color/pull/100) to the five
    nested copies and checks the embedded parser in Vistorian Core. The direct
    dependency already uses 3.1.0.
-   [three](https://github.com/advisories/GHSA-fq6p-x6j3-cmmq).
    Vistorian Core 0.1.5 depends on Three.js 0.100.0. Installation backports
    the [upstream color fix](https://github.com/mrdoob/three.js/pull/21143)
    to its source and distribution files.

For both entries, `npm run check:patches` verified the installed file hashes.
The [security tests](../scripts/security/security-patches.test.mjs) passed
the color behavior and timing checks and detected the unpatched copies.
Keep installation scripts enabled. Review the fixes again if the dependency
paths, bundled parsers, or published versions change.

The [package overrides](../package.json) select `css-what` 8.1.0 for both CSS
consumers and `uuid` 11.1.1 for the drawing library. Updating `flat-cache` and
`fmin` removes the old Glob and Rollup dependency paths. The TypeScript ESLint
update brings in Minimatch 11.0.13. The [Webpack test](../scripts/dependency-overrides.test.mjs)
checks G2Plot's imports from the UMD build shipped by `fmin` 0.0.4.

## Browser checks

Check the empty homepage, geographic and Marie Boucher datasets, a tour, dataset
histogram, Tours images and editor/worker activation. Check that the centered
button opens the same dataset picker as the sidebar. With a token, verify that
the empty canvas and flow map load the online basemap. Without one, check that
neither view requests Mapbox assets. Flow layers, charts and the editor should
load only when used.
Repeat these checks at the actual deployment prefix and validate server/CDN headers.

The embedded viewer/template's current local identities are documented in
[PROVENANCE.md](../public/vistorian2/PROVENANCE.md). Intentional edits require an
explicit reviewed manifest update. Checks never silently accept changed source.
