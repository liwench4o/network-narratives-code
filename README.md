# NetworkNarratives

NetworkNarratives is the research demo for the CHI 2023 paper
**NetworkNarratives: Data Tours for Visual Network Exploration and Analysis**.
A data tour guides you through a network one slide at a time. Each slide pairs
a finding with an interactive map or network diagram. At any point, select
a node or region to start a follow-up tour.

[**Live demo**](https://networknarratives.github.io/) · [ACM paper](https://dl.acm.org/doi/10.1145/3544548.3581452) · [Author PDF](https://www.pure.ed.ac.uk/ws/portalfiles/portal/457590010/LiEtalCHI2023NetworkNarrativesDataTours.pdf) · [Project page and video](https://wenchao.li/page-networknarratives.html) · [Quick start](#quick-start) · [Citation](#citation)

## Features

-   **Ten data tours.** Start with a network overview, explore communities, or find the most connected nodes.
-   **Interactive comparisons.** Select two nodes to see their shared neighbors and the paths between them. Select two groups to compare their size and connectivity.
-   **Five example networks.** Explore commuting, relocation, migration, and bike sharing on flow maps. Follow changes over time in the Marie Boucher correspondence network.
-   **Custom tours.** Bookmark slides, filter the outline by topic, and export a tour as JSON to use again.

## Repository structure

NetworkNarratives runs in the browser without a separate backend. It uses React,
TypeScript, deck.gl, Mapbox GL JS, and Vistorian. Webpack builds both the
Explorer and the Tours guide.

| Path                                                   | Description                                                                                                                       |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| [`src/components/`](src/components/)                   | [Explorer](src/components/App.tsx), [Tours guide](src/components/TourApp.tsx), and [tour editor](src/components/PanelEditor.tsx). |
| [`src/tour/`](src/tour/)                               | [Slide registry](src/tour/registry.ts), network calculations, and [adapters](src/tour/adapters/) for maps and network diagrams.   |
| [`src/data/`](src/data/)                               | Loaders for geographic flows and dated events.                                                                                    |
| [`assets/walkthroughs/`](assets/walkthroughs/)         | Tour templates, including [Network Overview](assets/walkthroughs/network-overview.json), and the slide library.                   |
| [`assets/data/`](assets/data/README.md)                | Example datasets, sources, record counts, and checksums.                                                                          |
| [`tests/`](tests/README.md) and [`scripts/`](scripts/) | Tests for research findings, user interactions, and production builds.                                                            |

## Quick start

### Prerequisites

-   Node.js 24.18.0 and npm 11.21.1, as specified in [`.nvmrc`](.nvmrc) and [`package.json`](package.json).
-   A desktop browser with WebGL support.
-   Internet access to install dependencies and load the optional basemap.

**Optional basemap.** You can explore all five datasets without a Mapbox token.
To see the background map in the screenshot, copy [`.env.example`](.env.example)
to `.env.local` in the repository root and set `MAPBOX_TOKEN` to a public token
beginning with `pk.`. Restart the server
after changing [Mapbox settings](deploy/README.md#mapbox).

### Install and start

Clone the repository, install the dependencies, and start the development server.

```sh
git clone https://github.com/liwench4o/network-narratives-code.git
cd network-narratives-code
npm ci
npm start
```

Open the [Explorer](http://localhost:8090/) to follow a tour or browse the
[Tours guide](http://localhost:8090/tours/) to see what each tour covers.
Set `OPEN_BROWSER=false` before `npm start` to skip the automatic browser launch.

### Reproduce the screenshot

1. In the Explorer, switch to **Full** mode if needed. Choose **Select example dataset** → **Netherlands Commuters** → **Confirm**.
2. In **Terminology customization**, choose **Use dataset terms** → **Confirm**. The Explorer now calls nodes _municipalities_ and links _flows_.
3. Choose **Network Overview** → **Click to start**. Click **Next slide** once to see **388 municipalities** and again to reach **Number of flows**, which reports **11,216 flows**.

![Network Overview showing the tour outline, a map of commuting flows in the Netherlands and a caption reporting 11,216 flows](snapshot.png)

Each flow represents travel from one municipality to another. To find the busiest
route, choose **Outline** → **Flow Information** → **Strongest flow**.
The map highlights **Zaanstad → Amsterdam**, with **21,700 commuters**.

### Explore a network over time

Switch to **Marie Boucher** and keep all relationship types and the full date
range. Changing datasets resets the tour to **None**. Choose **Network Overview**
→ **Click to start** to see **188 people** and **487 events**. Then start
**Temporal Exploration** to compare three periods spanning 59 recorded dates.
The periods contain 114, 253, and 120 events, respectively.

### Edit and reuse a tour

1. In the Explorer, select **Network Overview** and choose **Edit the tour**.
2. In **Tour Editor**, select a slide and choose **Remove**. To add a slide, select a topic, pick a slide, and choose **Add**.
3. Choose **Export** to save `edit-export.json`, then close the editor.
4. Choose **Import** in the sidebar, open the saved file, and select **Click to start**.

The **Edit example** button in the [Tours guide](http://localhost:8090/tours/)
opens a temporary JSON example. Changes there stay on that page.

## Build and development

Build the site and preview it locally.

```sh
npm run build-prod
npm run preview
```

The preview serves the [Explorer](http://localhost:8080/) and
[Tours guide](http://localhost:8080/tours/) from `dist/` on port 8080.

| Command                  | Description                                                       |
| ------------------------ | ----------------------------------------------------------------- |
| `npm run build-dev`      | Build a development version in `dist/` without starting a server. |
| `npm run validate-tours` | Check the tour catalog, templates, and slide registry.            |
| `npm run test:ci`        | Run the full application test suite.                              |
| `npm run typecheck`      | Check TypeScript types without writing files.                     |
| `npm run lint`           | Check source code with ESLint.                                    |
| `npm run format:check`   | Check formatting with Prettier.                                   |
| `npm run check:release`  | Run release checks, build the site, and verify the output.        |

During `npm ci`, the [postinstall script](scripts/apply-legacy-security-patches.mjs)
applies [color parser fixes](scripts/legacy-security-patches.json) to pinned dependencies.
See the [deployment guide](deploy/README.md) for build settings and [dependency checks](deploy/README.md#dependency-review).

## Citation

If you use NetworkNarratives in your research, please cite the CHI 2023 paper.

```bibtex
@inproceedings{Li:2023:NetworkNarratives,
  author    = {Li, Wenchao and Sch{\"o}ttler, Sarah and Scott-Brown, James and
               Wang, Yun and Chen, Siming and Qu, Huamin and Bach, Benjamin},
  title     = {{NetworkNarratives}: Data Tours for Visual Network Exploration and Analysis},
  booktitle = {Proceedings of the 2023 {CHI} Conference on Human Factors in Computing Systems},
  year      = {2023},
  publisher = {Association for Computing Machinery},
  series    = {CHI '23},
  articleno = {172},
  numpages  = {15},
  doi       = {10.1145/3544548.3581452},
  url       = {https://doi.org/10.1145/3544548.3581452}
}
```

If you report results from the software, also credit **NetworkNarratives contributors**
and record the version from [`package.json`](package.json) and the exact Git commit.

## Research software notice

This code has changed since the CHI 2023 study. The hosted demo may run a
different revision. Record the dataset, filters, and selections along with
the revision you used. The [research tests](tests/README.md#research-results)
check individual findings. The [full commuter matrix](tests/README.md#full-commuter-matrix)
checks every map slide with all 388 municipalities.

## License

The NetworkNarratives source code is licensed under the [Apache License 2.0](LICENSE).

Third-party dependencies, map services, the [embedded viewer](public/vistorian2/PROVENANCE.md#notices),
and the [example datasets](assets/data/README.md#version-and-reuse) have separate
terms. Check their licenses and attribution requirements before redistribution.
