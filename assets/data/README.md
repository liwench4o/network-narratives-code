# Example networks

The [example catalog](../../src/data/examples.ts) and [loader](../../src/data/load-example.ts)
use the nine CSVs below. Counts exclude header rows and describe the full graph before
filtering. Each map has one location file and one flow file, listed in that order.

| Example | CSV files | Input rows | Nodes | Directed links | Sum of weights |
| --- | --- | ---: | ---: | ---: | ---: |
| Netherlands Commuters | [Locations](commuters/locations-commuters.csv) · [Flows](commuters/flows-commuters.csv) | 388 + 11,216 | 388 | 11,216 | 4,371,400 |
| Swiss Relocations | [Locations](relocation/locations-relocation.csv) · [Flows](relocation/flows-relocation.csv) | 26 + 676 | 26 | 676 | 521,510 |
| Sri Lanka Migration | [Locations](migration/locations-migration.csv) · [Flows](migration/flows-migration.csv) | 25 + 600 | 25 | 600 | 3,954,684 |
| London Bike Sharing | [Locations](bike/locations-bike.csv) · [Flows](bike/flows-bike.csv) | 786 + 10,000 | 786 | 10,000 | 1,483,868 |
| Marie Boucher | [Correspondence](marie-boucher/marieboucher.csv) | 488 | 188 | 487 | 487 |

## Map sources and differences

On 2026-12-14 we compared these CSVs with the spreadsheets linked from the
[FlowmapBlue gallery](https://www.flowmap.blue/gallery). Each workbook's `properties`
sheet identifies the source and period below. All four `flows` sheets match the local
row order, endpoints and numeric counts after renaming `count` to `weight` and reading
integer-valued station IDs without a decimal suffix. Preserve leading zeros in Dutch IDs.

- **Netherlands, 2016.** The [commuter workbook](https://docs.google.com/spreadsheets/d/1Oe3zM219uSfJ3sjdRT90SAK2kU3xIvzdcCW6cwTsAuc/edit)
  credits [Statistics Netherlands, table 83628NED](https://opendata.cbs.nl/#/CBS/nl/dataset/83628NED/table?dl=F076).
  All municipality IDs, names and coordinates match. Municipality `1948` has no recorded flows.
- **Switzerland, 2016.** The [relocation workbook](https://docs.google.com/spreadsheets/d/15kwLB4baXZ7jpip8q0JjgR6zDoS5Gt3gMLCTUAboQxk/edit)
  credits the [Federal Statistical Office, asset 3222163](https://www.bfs.admin.ch/bfs/de/home/statistiken/bevoelkerung/migration-integration/binnenwanderung.assetdetail.3222163.html).
  Coordinates match at ten significant digits. The CSV spells four canton names differently
  (`GE` Genve, `GR` Graubunden/Grigioni, `NE` Neuchtel, `ZH` Zurich). Join by ID.
  The matrix includes all 26 within-canton flows and 30 zero-weight entries.
- **Sri Lanka, 2012 census.** The [migration workbook](https://docs.google.com/spreadsheets/d/1hABEXaTDudWS-rHtKLw658RWVMnovoHpy1mWRo49WJk/edit)
  credits LankaSIS table `DT_POP_INT_185` and describes previous and current districts of
  residence. The CSV matches 25 district rows and omits the unused `Another Country` row.
- **London, 2017.** The [bike workbook](https://docs.google.com/spreadsheets/d/1Z6dVVFFrdooHIs8xnJ_O7eM5bhS5KscCi7G_k0jUNDI/edit)
  credits the Greater London Authority. The [published map](https://www.flowmap.blue/1Z6dVVFFrdooHIs8xnJ_O7eM5bhS5KscCi7G_k0jUNDI)
  retains the 10,000 busiest station pairs. Their weights sum to 1,483,868 hires.
  Coordinates match at ten significant digits. There are 513 same-station links and
  31 stations without a link in this subset.

The [flow adapter](../../src/data/flowmap-adapter.ts) reads `id,name,lat,lon` and
`origin,dest,weight`. It retains isolated locations, drops links with unknown endpoints
and sums finite weights per ordered pair. A pair with no measured weight keeps its
link with weight `NaN`. In these four snapshots all endpoints resolve, all coordinates
and weights are finite and every ordered pair is unique. Self-loops and zero-weight
rows count as links. For example,
the [density calculation](../../src/tour/density.ts) gives 676 / (26 × 25) = 104%
for the Swiss matrix because the denominator excludes self-pairs.

## Marie Boucher correspondence

The [pinned Vistorian export](https://github.com/vistorian/vistorian/blob/e1ca46d7ab90144c7f9fe3b7b96ed929c22bc124/public/data/UPLOADED_FILE_marieboucher.csv)
contains a JSON array despite its `.csv` suffix. Its SHA-256 is
`6c9221157b2ff3509e95532dd60c0d80240a29301b350a1d987a1b6b3ed52b5e`.
Selecting `Name1,Place1,Name2,Place2,Content,Date` in that order, preserving all rows
and writing a UTF-8 CSV with CRLF line endings and the header
`Sender,Location_sender,Receiver,Location_recipient,Qualification,Date` reproduces
the bundled bytes. See the [source note](marie-boucher/README.md) and
[Vistorian field descriptions](https://vistorian.github.io/tutorial/loading-data.html).

The [event adapter](../../src/data/event-list-adapter.ts) trims labels, merges exact
name matches and parses `DD/MM/YYYY` dates in UTC. Row 178, counting the header as row 1,
has no receiver and is skipped. The 487 retained events cover 345 ordered pairs and
59 dates from 1660-12-13 to 1692-06-03. Each event has weight one. Among these events,
83 lack a sender location, 87 lack a recipient location and 17 lack a qualification.
Names identify nodes, so two people with the same label would share one node.

## Version and reuse

The commit IDs below refer to the original development repository and predate
this repository. Commit `6021e51` introduced the Dutch and London rows and
`af3172a` renamed the count column. Commit `e970436` added the Swiss example and
replaced a different migration network with the Sri Lanka files. Commit `bebe55a`
added the normalized Marie Boucher CSV. The [CHI 2023 paper](https://doi.org/10.1145/3544548.3581452)
cites the Dutch workbook in reference 25 and describes the Sri Lanka and London
networks in its study. The paper calls the Sri Lanka nodes cities. We use the
workbook's district terminology.

The original acquisition dates, exact spreadsheet revisions used for import and
dataset redistribution permissions are undocumented. The comparisons above establish
which values match the public examples. Before redistributing, verify the source
edition, licence and attribution requirements with each provider and retain a dated
copy of the terms.

## Verify the snapshot

From this directory, run `grep -E '^[0-9a-f]{64}[[:space:]]' README.md | shasum -a 256 -c -`.
The hashes cover raw bytes, including line endings.

```text
85bd124c1628adf9eac2421844da78105a01e96bc9cf92542bb13f83a989b7e1  bike/flows-bike.csv
513f04f3f5b2ad4a97ef76ddd98364b92945e4e0eb97aa2c44a932ca8dfc87f5  bike/locations-bike.csv
2f4f48ed1f36d3688c42bf9c009a68cd3a4910a989efe95c9b507955517d4779  commuters/flows-commuters.csv
524f717bbb3c07f8278f41f9ee537acf728bcdfbcb24b0808567bac713d3804a  commuters/locations-commuters.csv
7f24404801f48c3da5e39d8c5033344f54a93cb9da3642953a45cd6d50a2b606  marie-boucher/marieboucher.csv
9223d81d227bdb65bd0675d5b37b3cad43b171655fbc1d776ce57d051bf69efa  migration/flows-migration.csv
291aa8126fa6d4ef505e70b43cc20a36e8cf94f1d5b5514592a52ee26849c8b7  migration/locations-migration.csv
0ada7e7508be5098b33d57b2f7dc61bca9ccf0010f5889bcaad669da8e716ffd  relocation/flows-relocation.csv
1d01c28bc24653c4b327d7f1d1e36430c42118b6f535be84787f494768da3e44  relocation/locations-relocation.csv
```
