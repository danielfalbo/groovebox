# Opus III — OP-3 Fine Day follow-up, 2026-11-27

**Saved 125.007 BPM to the one owned OP-3 track (release 182427, side A).**
This is the exact ReccoBeats estimate returned; GetSongBPM corroborates 125 BPM.
The recording match is a reviewed metadata inference supporting the original
full recording, not a measured beat grid or an audio comparison of the promo.
No duration, title, artist, label, year, streaming ID or ISRC was backfilled.

This supersedes only the Opus III unknown in the
[earlier nine-record review](BPM-DJ-RESEARCH-2026-11-27.md). Its other records
were outside this follow-up. That scope now has **37/39 known slots**.

[Finite importer evidence](bpm-opus-followup-reviewed-2026-11-27.json),
[research ledger](bpm-opus-followup-searches-2026-11-27.json), and
[live preservation results](bpm-opus-followup-results-2026-11-27.json).

## Pressing and recording identity

The local pressing is **Fine Day / Opus III / OP-3 / Not On Label**, one-sided
45rpm promo; its existing track ID is `dd95cba8-b864-5f47-b22b-22c6e38d0a7e`.
The canonical album's misleading title, Fine Day XXIV, was not used as evidence.

The positive identity chain is:

1. The exact [Eil OP3 pressing listing](https://eil.com/shop/moreinfo.asp?catalogid=6304)
   identifies the single-sided Strictly Upfront advance promo as the single
   from **Mind Fruit**. Its [original label photo](https://images.eil.com/large_image/OPUS%5FIII_FINE%2BDAY-6304.jpg)
   visibly prints the artist, shortened title and Strictly Upfront designation;
   it names no remix or edit. The
   [independent OP-3 auction](https://www.popsike.com/OPUS-III-Fine-Day-UK-1track-promo-12-1992-NR-MINT/384684582259.html)
   supplies the hyphenated catalog and same label design/text. Both photos were
   inspected. The catalog is established by the listings, not legible runout text.
2. [Contemporary Music Week reporting](https://worldradiohistory.com/UK/Music-Week/1992/MW-1992-02-15.pdf)
   (Andy Beevers, 15 February 1992, RM Update p.3 / printed p.17) describes
   Kirsty's re-recorded vocal, the early white-label response and subsequent PWL
   release. This connects the early promo history to the original single; it
   does not itself specify OP-3 or a duration. The primary article was read via
   its indexed text; direct web PDF access returned 403 and was not bypassed.
3. [Label-delivered Mind Fruit metadata](https://www.qobuz.com/us-en/album/mind-fruit-opus-iii/0745099006563)
   identifies the original track 1 as **It's a Fine Day, 5:30**, PWL 1992.
   ReccoBeats' documented album lookup links the selected recording to the
   same Mind Fruit UPC **745099006563**, EastWest U.K., 1992.
4. [ReccoBeats features for that full recording](https://api.reccobeats.com/v1/track/6ea72a8d-4cd0-4096-972d-bc33b720d249/audio-features)
   return **tempo 125.007**, ISRC **GBAHS0104705**. Its identity metadata says
   **It's a Fine Day / Opus III / 330,533 ms**. The
   [public indexed GetSongBPM song](https://getsongbpm.com/song/it-s-a-fine-day/KO3Dx)
   and [album](https://getsongbpm.com/album/mind-fruit/L2OW) list that full album
   track at **125 BPM / 5:28**. Agreement is corroboration; independence of their
   underlying estimates is not established.

Together, exact promo/label context and the explicit promo-to-album reference
support the original full recording under its shortened title. No evidence found
assigns a named remix to OP-3. This is stronger than bare artist/title similarity,
but does not prove identical mastering or playback speed on the owned copy.
Its physical duration remains **NULL**. Requiring an unavailable timed label
when positive pressing/recording references exist would discard that evidence.

The [pressing discography](https://www.chartsurfer.de/artist/opus-iii/it-s-a-fine-day-song_fffuc.html)
also places OP-3 under It's A Fine Day. It lists 1991, whereas the two sellers
say 1992; this discrepancy remains unresolved and no date changed. The prior
A versus auction A1 position discrepancy likewise remains documented.
Eil's PWL categorization did not replace the local Not On Label field.

## Searches and exclusions

Web search covered **Fine Day**, **Its a Fine Day**, straight/curly-apostrophe
**It's / It’s a Fine Day**, **Opus III / Opus 3**, OP-3/OP3/OP 3, release 182427,
one-sided promo, Strictly Upfront and original/full/named mix variants. The shell
Bing helper was not used. Many heavily quoted catalog queries were unhelpful;
broader promo/full and Eil discography searches exposed the decisive reference.

One bounded [ReccoBeats search](https://api.reccobeats.com/v1/track/search?searchText=Fine+Day&artist=Opus+III&size=50)
returned all **26 matches in its single page**, including title punctuation and
Opus 3 credits. The **218,893 ms / GBAHS1200477** short recordings, despite some
bare titles, were rejected. The 2024 XXIV recording, its Extended Mix, Skrillex /
Boys Noize Anthem, The UniKorns recording and live mashup were also excluded.
No feature lookup was needed for those different recordings. This result is
complete for this query response, not proof of catalog or internet completeness.

decks searches found XXIV and a compilation reference, but no exact OP-3 tempo
reference. No decks product value was substituted. One Discogs web release read
returned 403; no retry, API request, full sync or official completeness claim.
No restricted Beatport, Tunebat, SongBPM or other restricted-provider metadata
was collected through pages, index snippets, alternate endpoints or mirrors.

ReccoBeats' [terms](https://reccobeats.com/docs/documentation/terms-of-service),
[rate guidance](https://reccobeats.com/docs/documentation/rate-limiting),
[search](https://reccobeats.com/docs/apis/search-tracks) and
[album API](https://reccobeats.com/docs/apis/get-track-album) were reviewed.
Three successful metadata requests were made: search, selected features, selected
recording's albums. No key/account, audio, preview, analysis or upload was used.
Raw responses and reference images remain in the ignored follow-up cache.

## Guarded application and verification

The existing `scripts/apply_dj_bpm.py` finite offline workflow now accepts a
**separately reviewed pressing-alias proof only when local duration is NULL**.
The proof must bind the full expected pressing, full expected local track and
exact provider recording/ISRC/duration, with separately reviewed label, pressing,
history and digital references. Existing duration mismatches still fail.
There is no automatic title/catalog aliasing or general missing-duration bypass.

SQLite backup was captured first at
`.bpm-cache/opus-followup-2026-11-27/pre-opus-followup.db`.
Probe, disposable-snapshot import, repeat import and full preservation comparison
passed before the live import. Live result: **one BPM update, zero inserts**;
repeat probe: **zero writes**. The live album API exposes 125.007 without restart.

- All **557 prior BPM/provenance/timestamp tuples** are unchanged, including
  **48 local-analysis** and **64 manual numeric** rows. Production had zero
  manual NULLs; tests specifically verify protection of that case.
- Every other track field and every other table, including albums, pressings,
  playlists, memberships, audio links, official trees and FTS, is identical to
  the snapshot. SQLite integrity is **ok**. The same **13 pre-existing foreign-key
  violations** remain, with zero new ones; unrelated state was left untouched.
- **42 Python tests and Go tests passed.** New checks exercise the bound alias
  proof, cross-pressing/recording reuse rejection, known-duration mismatch
  rejection, duration preservation, idempotence and manual NULL protection.
- Current partial counts: **558 stored BPM rows**, **422/1,047 owned vinyl slots**,
  **488/1,150 all owned slots**. No claim of complete enrichment.

No service restart, audio download, new credential, commit or push occurred.

```sh
timeout 30s python3 -m unittest discover -s scripts -p 'test_*.py'
timeout 60s go test ./...
timeout 20s python3 scripts/apply_dj_bpm.py --evidence docs/bpm-opus-followup-reviewed-2026-11-27.json --report .bpm-cache/opus-followup-2026-11-27/recheck.json --probe
```
