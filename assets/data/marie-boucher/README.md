# Marie Boucher demo network

The bundled CSV is a normalized copy of the Vistorian 2.0 GitHub demo file
`public/data/UPLOADED_FILE_marieboucher.csv` at commit
`e1ca46d7ab90144c7f9fe3b7b96ed929c22bc124`. It contains 488 source rows (487
usable events; one source row has an empty receiver and is reported/skipped by
the adapter). The
normalization maps the GitHub fields `Name1, Place1, Name2, Place2, Content, Date`
to the tutorial names `Sender, Location_sender, Receiver, Location_recipient,
Qualification, Date`.

SHA-256 of the normalized file:
`7f24404801f48c3da5e39d8c5033344f54a93cb9da3642953a45cd6d50a2b606`

The original tutorial uses `DD/MM/YYYY`; the adapter validates that format and
converts it to the standard Vistorian legacy timestamp before import. Every row
remains an event link, so repeated pairs are not collapsed on the time axis or by
link type.

Sources: [Vistorian demo data](https://vistorian.github.io/data.html), [Vistorian
2.0 repository](https://github.com/vistorian/vistorian), and [loading data
tutorial](https://vistorian.github.io/tutorial/loading-data.html).
