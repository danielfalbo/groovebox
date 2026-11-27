#!/usr/bin/env python3
"""Apply the finite 2026-11-27 DJ pressing review, entirely offline.

Recovered rows remain unverified against Discogs. Never manufacture an official
release tree, rewrite an existing identity, or replace a protected/known tempo.
"""
import argparse
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3
from urllib.parse import urlsplit
import uuid

from tracklists import index_track


RELEASE_KEYS = ('id', 'album_id', 'discogs_release_id', 'title', 'artist',
                'label', 'catalog_number', 'source', 'has_vinyl')
TRACK_KEYS = ('id', 'album_id', 'release_id', 'title', 'artist',
              'track_number', 'duration_ms')


def same(row, expected, keys):
    return all(k in expected and row[k] == expected[k] for k in keys)


def reviewed_pressing_alias(entry, release):
    """A finite human review can anchor an un-timed promo to a recording.

    Bind the review to both local identities and the exact provider recording.
    This never relaxes a known duration mismatch or performs title aliasing.
    """
    proof = entry.get('pressing_alias_review', {})
    recording = entry['recording']
    source = dict(id=recording['id'], isrc=recording['isrc'],
                  title=entry['source_title'], artist=entry['source_artist'],
                  duration_ms=recording.get('durationMs'))
    if (release is None or proof.get('basis') != 'reviewed-pressing-alias'
            or proof.get('expected_release') != {k: release[k] for k in RELEASE_KEYS}
            or proof.get('expected_track') != entry['expected']
            or proof.get('source_recording') != source or not proof.get('reasoning')):
        return False
    # Each role is separately reviewed: original label, exact pressing listing,
    # release history and label-delivered digital recording metadata.
    refs = proof.get('references', {})
    for role in ('label', 'pressing', 'history', 'digital'):
        ref = refs.get(role, {})
        url = urlsplit(ref.get('url', ''))
        if url.scheme != 'https' or not url.netloc or not ref.get('finding'):
            return False
    return True


def tempo_source(entry, release=None):
    """Validate finite source evidence; no searches, fuzzy joins, or transfers."""
    bpm = entry.get('bpm')
    if type(bpm) not in (int, float) or not math.isfinite(bpm) or not 20 <= bpm <= 400:
        raise ValueError('invalid tempo')
    url = urlsplit(entry.get('url', ''))
    if url.scheme != 'https' or not entry.get('identity_review') or not entry.get('retrieved_at'):
        raise ValueError('missing source review')
    if not entry.get('source_title') or not entry.get('source_artist'):
        raise ValueError('missing full source identity')
    provider = entry.get('provider')
    if provider == 'decks' and url.netloc == 'www.decks.de' and url.path.startswith('/track/'):
        if not entry.get('catalog_number') or not entry.get('source_release_title'):
            raise ValueError('missing pressing evidence')
        return 'external:decks'
    if provider == 'reccobeats' and url.netloc == 'api.reccobeats.com':
        recording, features = entry['recording'], entry['features']
        if (url.path != f"/v1/track/{recording['id']}/audio-features"
                or recording['id'] != features['id'] or not recording.get('isrc')
                or recording['isrc'] != features.get('isrc')
                or bpm != features.get('tempo')
                or entry['source_title'] != recording['trackTitle']
                or entry['source_artist'] != ', '.join(a['name'] for a in recording['artists'])):
            raise ValueError('inconsistent recording evidence')
        local, remote = entry['expected']['duration_ms'], recording.get('durationMs')
        if type(remote) not in (int, float) or not math.isfinite(remote) or remote <= 0:
            raise ValueError('missing recording duration')
        if local is None:
            if not reviewed_pressing_alias(entry, release):
                raise ValueError('recording identity not corroborated')
        elif not local or abs(local-remote) > max(3000, local*.01):
            raise ValueError('recording duration not corroborated')
        return 'external:reccobeats'
    raise ValueError('unreviewed provider')


def apply_release(db, release, probe=False):
    """One short transaction rechecks the whole pressing before any mutation."""
    expected = release['expected']
    db.execute('BEGIN IMMEDIATE')
    try:
        actual = db.execute('SELECT * FROM release_versions WHERE id=?', (expected['id'],)).fetchone()
        if (actual is None or not same(actual, expected, RELEASE_KEYS)
                or actual['source'] != 'collection' or actual['has_vinyl'] != 1):
            raise ValueError('owned pressing identity changed')
        entries = release['tracks']
        wanted = {e['expected']['id']: e for e in entries}
        if len(wanted) != len(entries):
            raise ValueError('duplicate reviewed track ID')
        slots = [e['expected']['track_number'] for e in entries]
        if len(set(slots)) != len(slots) or not all(slots):
            raise ValueError('missing or duplicate reviewed position')
        rows = {r['id']: r for r in db.execute('SELECT * FROM tracks WHERE release_id=?', (expected['id'],))}
        recover = release.get('recover_missing_tracks', False)
        if set(rows) != set(wanted) and not (recover and not rows):
            raise ValueError('owned track set changed; review required')
        for entry in entries:
            track = entry['expected']
            if track['release_id'] != expected['id'] or track['album_id'] != expected['album_id']:
                raise ValueError('track association differs from reviewed pressing')
            if track['id'] in rows:
                if not same(rows[track['id']], track, TRACK_KEYS):
                    raise ValueError('recording identity changed')
            else:
                stable = str(uuid.uuid5(uuid.NAMESPACE_URL,
                    f"groovebox:discogs-slot:{expected['discogs_release_id']}:{track['track_number']}"))
                if track['id'] != stable or db.execute('SELECT 1 FROM tracks WHERE id=?', (stable,)).fetchone():
                    raise ValueError('recovered track ID conflict')
                if not release.get('tracklist_sources') or not release.get('tracklist_review'):
                    raise ValueError('missing reviewed tracklist evidence')
            if entry.get('bpm') is not None:
                tempo_source(entry, expected)
            elif not entry.get('unknown_reason'):
                raise ValueError('unexplained unknown tempo')
        inserted = written = 0
        for entry in entries:
            track = entry['expected']
            if track['id'] not in rows:
                inserted += 1
                db.execute('INSERT INTO tracks(id,album_id,release_id,title,artist,track_number,duration_ms) VALUES(?,?,?,?,?,?,?)',
                           tuple(track[k] for k in TRACK_KEYS))
                index_track(db, track['id'], track['title'], track['artist'])
            if entry.get('bpm') is None:
                continue
            source = tempo_source(entry, expected)
            evidence = dict(entry, confidence='Full recording identity reviewed; provider tempo estimate, not a verified beat grid')
            written += db.execute("""UPDATE tracks SET bpm=?,bpm_source=?,bpm_provenance=?,bpm_updated_at=?
                WHERE id=? AND bpm IS NULL AND COALESCE(bpm_source,'')!='manual'
                AND COALESCE(bpm_source,'') NOT LIKE 'local:%'""",
                (entry['bpm'], source, json.dumps(evidence, ensure_ascii=False),
                 datetime.now(timezone.utc).isoformat(), track['id'])).rowcount
        if probe:
            db.rollback()
        else:
            db.commit()
        return dict(discogs_release_id=expected['discogs_release_id'], inserted=inserted, written=written)
    except BaseException:
        db.rollback()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', default='music.db')
    parser.add_argument('--evidence', default='docs/bpm-dj-reviewed-2026-11-27.json')
    parser.add_argument('--report', default='.bpm-cache/research-2026-11-27/import.json')
    parser.add_argument('--probe', action='store_true')
    args = parser.parse_args()
    data = json.loads(Path(args.evidence).read_text())
    db = sqlite3.connect(f'file:{Path(args.db).resolve()}?mode=rw', uri=True, timeout=5)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    records = [apply_release(db, r, args.probe) for r in data['releases']]
    report = dict(probe=args.probe, inserted=sum(r['inserted'] for r in records),
                  written=sum(r['written'] for r in records), records=records)
    Path(args.report).write_text(json.dumps(report, indent=2)+'\n')
    print(json.dumps(report))
    db.close()


if __name__ == '__main__':
    main()
