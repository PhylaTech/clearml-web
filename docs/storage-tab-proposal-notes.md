# Storage tab: notes for the upstream proposal

The Storage tab reads `organization.get_storage_stats` (see the clearml-server change that adds it).
It is the cheap first step: one endpoint, one page, no schema change. The Tasks table also has an optional, read-only
Storage column built on the same endpoint (next section). What was deliberately not built is the stored, sortable
version of that column, described under "What a sortable column would need", so it can be raised in the upstream issue.

## The Storage column in the Tasks table

An optional column, hidden by default, enabled from the table's column picker (Customize columns). It shows the total
size of a task, metrics plus artifacts, in the same units as the Storage tab. The tooltip splits it into metrics and
artifacts. Screenshots: `docs/screenshots/tasks-storage-column*.png` and `tasks-column-picker*.png`.

How it works:

- The column is an ordinary `ISmCol` in `INITIAL_EXPERIMENT_TABLE_COLS`, hidden by default through
  `hiddenTableCols`, so visibility, order and the `columns=` URL parameter use the existing mechanisms.
- Its getter is empty, so the column id is not sent in `only_fields` to `tasks.get_all_ex`.
- The Tasks page calls `organization.get_storage_stats` with the ids of the loaded rows (`ids`, at most 1000 per
  request), only while the column is shown. Rows that arrive later, from scrolling or refreshing, are requested in the
  same way, ids that were already answered are not requested again, and hiding the column drops the cached sizes. The
  request does not block the table: rows show a placeholder until it returns, and `n/a` if it fails.
- A task the endpoint reports in `missing_ids`, or does not return at all, has nothing stored and shows a muted `-`. There is no estimate or
  truncated case, every row is either exact (to the apportionment described below) or empty.
- The column is not sortable and not filterable. The server can only sort `tasks.get_all_ex` on stored task fields, and
  sorting the loaded page on the client would give a wrong order for the whole table.
- Sizes are the same apportioned numbers as the Storage tab, computed when the endpoint last refreshed its short lived
  cache. A task's bytes are its share of the size of the company wide event index, so they can move by a few bytes
  (a 0.01 KB step in the display) between loads whenever anything is written to or merged in the index, also by
  other projects, while the event counts stay exact.
- Against a server without `organization.get_storage_stats` the column shows `n/a` and the Storage tab says that storage
  usage is not available on this server; nothing else in the app is affected.

## What a sortable column would need

The Tasks table is fed by `tasks.get_all_ex`, which reads the task document in MongoDB and supports `only_fields`,
sorting (`order_by`) and filtering on stored fields. A size column therefore needs the size to be a stored field on
the task, for example:

- `stats.storage.metrics_bytes`
- `stats.storage.artifacts_bytes`
- `stats.storage.total_bytes`
- `stats.storage.updated` (when the metrics part was last computed)

On the web side that is one `ISmCol` per field (`getter: 'stats.storage.total_bytes'`, `sortable: true`) plus a
filesize formatter. Sorting and the custom-column picker come for free once the field is returned and sortable on the
server, because the existing column model already maps a column id to a getter and an `order_by` field.

## Where the numbers would be maintained

- Artifact bytes: exact and cheap. `content_size` is already stored per artifact, so the total can be updated in the
  same write that adds or edits artifacts (`tasks.add_or_update_artifacts`, `tasks.edit`).
- Metrics bytes: only Elasticsearch knows them, and only per index, not per task. Two options:
  1. Counters on write. `events.add_batch` already updates the task (last iteration, last metrics). It could add the
     document count per event type, and an estimated byte size per batch. Counts are exact. Bytes are an estimate of
     the payload, not the stored size, and deletes and compaction are not reflected unless every delete path also
     decrements.
  2. A periodic job, in the style of `jobs/async_urls_delete`, that runs the same aggregations as the endpoint and
     writes `stats.storage` for tasks whose counts changed. Bytes are apportioned from real index sizes, the figure is
     consistent with the Storage tab, and nothing sits on the ingest path. The cost is staleness, bounded by the job
     interval, which is why `stats.storage.updated` is stored.

## Tradeoffs

- Write amplification: counters touch MongoDB on every event batch of every running task. That is the hot path of the
  server. The periodic job avoids it but does a full aggregation pass over the event indices each run.
- Consistency: stored values can disagree with the live endpoint until the next refresh. The column header should say
  so, or show the `updated` time in a tooltip.
- Schema and migration: a new embedded document on `Task`, a Mongo migration or lazy default, an index if sorting
  must be fast on large workspaces, and entries in the `get_all_ex` field whitelist.
- Scope: models store events in the same indices, so a Models column needs the same treatment on the model document.
- Accuracy: per task bytes stay an apportionment (documents or plot length share of the index size), not a
  measurement. The tab and any column should keep saying that.

Recommendation: ship the endpoint and tab first, then the periodic job and the stored fields, and only add ingest-path
counters if staleness turns out to matter to users.
