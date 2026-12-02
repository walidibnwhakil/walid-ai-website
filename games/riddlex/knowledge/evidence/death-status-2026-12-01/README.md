# Source-backed Riddlex life-status batch

Source artifact: GitHub Actions run 46721298966, artifact 15526998888, generated 2026-12-01 from Wikidata direct P570 claims via QLever.

The intended batch is limited to 34 existing human IDs and 68 `alive`/`dead` packed-bit corrections across 28 existing shards. Each positive death-status correction has explicit `P31=Q5` and a past `P570` date in `changes.jsonl`. No source-unmatched rows are changed. The source scan is predicate-level evidence only, not complete factual verification; no birth-date changes or new queries are part of this batch.

The application workflow verifies per-shard SHA-256 checksums and permits differences only in the two life-status question bit positions for the matching records. It compares the before/after structural audit scope before producing the data commit.
