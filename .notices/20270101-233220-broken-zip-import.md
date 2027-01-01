# DOWNSTREAM NOTICE id:20270101-233220-broken-zip-import
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261026-152333-shared-shelf.4r | commit:- (this commit)
date: 2027-01-01T23:32:20+09:00
severity: info
checkpoint: broken-zip-import
change: (1) admin CSV / ZIP import (lib dataMigration): the whole ZIP is checked before the first write (JSZip checkCRC32, every data.csv present); a damaged ZIP writes no row and uploads no image, and the screen shows 「ZIP を確かめています」 meanwhile | (2) a file that cannot be read later ends as the failed chunk; the result screen lists the chunks already written | (3) a chunk whose answer was lost (cut connection, time-out, 502 / 504 of a relay) may be in the database: new optional ChunkResult.maybeWritten, shown as 「入っているかもしれないもの」 | (4) the advice for importing again is corrected: rows with an id never double, rows without an id are inserted again | (5) POST /api/data-migration/import answers INVALID_ZIP with the same sentence for a damaged entry or a cut file
why: damage in a later chunk was found only after the earlier chunks were written, the screen then said only that the import failed, and damage in an uncompressed part went into the database as wrong values
required_actions: none
verify: `pnpm test src/lib/dataMigration/components src/lib/dataMigration/import/parseZip.test.ts` passes
manual_steps: -
refs: src/lib/dataMigration/README.md (先に確かめる, 失敗したとき), .claude/rules/items/lib/dataMigration.md (dm_zip_first, dm_reimport)
notes: onImportSuccess also runs when the stopped chunk may have been written | the check takes about 2 s at 300 MB and 4 s at 600 MB; a ZIP with many thousands of small files needs more memory and can freeze the page for some seconds (numbers in the README) | tell your admins: after 「入っているかもしれないもの」, look at the list before importing rows without an id again | no repo below replaces or imports these screens on 2027-01-01
