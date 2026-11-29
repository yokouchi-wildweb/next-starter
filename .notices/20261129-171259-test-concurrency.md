# DOWNSTREAM NOTICE id:20261129-171259-test-concurrency
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-11-29T17:12:59+09:00
severity: info
checkpoint: test-concurrency
change: pnpm test passes --test-concurrency=<n> to node --test (scripts/runner/test/run.mjs testConcurrency, D372): n = max(1, min(max(CPUs - 1, 4), floor(usable memory × 0.5 / 0.75 GB))) — a many-core machine keeps node's default (CPUs - 1), a 2-core machine runs 4 files at once (before: 1, the start-ups queued), a small container is held to half its memory. One reader of the container memory limit, scripts/runner/machine.mjs (containerMemoryLimit, usableMemory), is read by next.config.core.ts localBuildWorkers too (same values)
why: on a 2-core machine node --test ran one file at a time and each start-up (about 0.4 s) queued: 582 s for the whole set vs 373 s with 4 at once (3.0 GB peak)
required_actions:
1. take in this segment (no step)
verify: a 2-core run of `pnpm test` passes as before
manual_steps: -
refs: scripts/runner/test/run.mjs (testConcurrency, TEST_MIN_CONCURRENCY, TEST_FILE_BYTES); scripts/runner/machine.mjs; scripts/runner/test/README.md Internals
notes: process isolation is kept (one process per file; --test-isolation=none is not used). A fork test that depended on files running one at a time on a 2-core machine (a shared temp file or port) may now fail there; give it its own temp dir / port. No DB change; rule keys: none renamed or removed
