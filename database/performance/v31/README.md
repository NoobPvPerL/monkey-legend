# P3.10 latency overlay (engine 31, web-v0.1.20)

This is an optional, post-migration overlay, not a numbered rules migration.
Run as the same private-schema migration owner. Back up the database, stop
writes and wait for active games to finish before deployment. Never run the
revision-30 rollback on revision 31. Do not install after any newer engine.

1. Confirm the application release, schema 2 and healthy engine revision 31
   with `database/verify-p3-dadiwen.sql`. Check that the rule pack is v20,
   with 53 characters and 191 physical cards. If this is not true, stop.
2. Run **the whole file** `apply.sql` once as one transaction. It serializes
   catalog writers, stores pre-install function definitions in the private
   schema, installs the generated functions and validates cache and grants
   before committing. An identical re-apply only works with intact definitions;
   it never replaces the restore point. An unknown/corrupt installation,
   changed build or unexpected engine should be inspected, not forced.
3. Run `verify.sql` as owner. This read-only transaction fails on missing
   definitions, mismatched caches or unexpected privileges. Also re-run the
   original release verification, gateway smoke and actual client tests.
   A healthy database alone does not prove end-to-end latency.
4. On failure after commit, return the gateway to the previous compatible
   P3.10 build; run the whole `rollback.sql` as owner **before** another
   migration. Re-run original verification. Rollback replays the saved
   pre-install routine definitions and removes only lat31-owned objects;
   it does not downgrade the engine, change original game data or restore
   past catalog rows. Function drift blocks rollback; investigate or use
   the independent backup. Restore the backup if unrelated data changed.

Clean revision 31, a revision-30 overlay followed by 031, and a documented
stand-in for WorkBuddy's temporary accelerator are covered separately. The
old unversioned cache/trigger are neither consulted nor removed. A subsequent
catalog write may still invalidate that legacy cache as before. This patch's
private (version, bucket, item) entries rebuild in the catalog transaction.
Cache misses read live rules. Rows are isolated by version; common card and map
lookups avoid repeated decompression of complete profiles. No per-seat state
is cached here.

## Developer workflow

The generator uses the release profile, immutable migration 031's health
definition and `fragments/*.sql`. Use explicit function names, named arguments
and unique `lat31_` names for private helpers. Never edit emitted SQL by hand.

```sh
node tools/generate-performance-v31.mjs
node tools/generate-performance-v31.mjs --check
npx vitest run tests/p2/latency-v31-overlay.test.ts --maxWorkers=1
```

A new rules revision requires review and regeneration of the overlay, new
version guards and latency tests. Before any rules upgrade, remove the old
overlay while its own version guards still match. After applying the new
rules, apply the matching new overlay and check projected views, authority,
reconnect, the rollback path and 4-seat latency before release. Keep the
legacy revision-30 regression separate.

Release validation requires all four fragments: cache, targets, projector
and room. Only an isolated development checkout may use
`node tools/generate-performance-v31.mjs --dev-partial` for focused testing;
those outputs must never be submitted or deployed. There is no partial
mode for `--check`. The P3 package planner/assembler and independent extracted
source verification run this check for engine 31 onward. These static
checks neither install SQL nor substitute for a restored-database rehearsal.
Before rollout rehearse apply, verify, multiplayer tests and rollback on a
production-equivalent database copy with no active games. Obtain separate
operator approval for any production writes.
