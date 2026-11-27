import copy
from pathlib import Path
import sqlite3
import sys
import unittest
import uuid

sys.path.insert(0, str(Path(__file__).parent))
from apply_dj_bpm import apply_release, tempo_source


class DJReviewTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.row_factory = sqlite3.Row
        self.db.executescript((Path(__file__).parents[1]/'schema.sql').read_text())
        self.db.execute("INSERT INTO albums(id,title,artist) VALUES('a','Record','Artist')")
        self.db.execute("""INSERT INTO release_versions
            (id,album_id,discogs_release_id,title,artist,label,catalog_number,source,has_vinyl)
            VALUES('r','a',123,'Record','Artist','Label','CAT123','collection',1)""")
        self.release = dict(expected=dict(self.db.execute('SELECT * FROM release_versions').fetchone()),
            recover_missing_tracks=True, tracklist_sources=['https://label.example/record'],
            tracklist_review='Exact catalog and ordered mix list', tracks=[])
        for pos in ('A1', 'B1'):
            tid = str(uuid.uuid5(uuid.NAMESPACE_URL, 'groovebox:discogs-slot:123:'+pos))
            self.release['tracks'].append(dict(expected=dict(id=tid,album_id='a',release_id='r',
                title='Song ('+pos+' Mix)',artist='Artist',track_number=pos,duration_ms=300000),
                provider='decks',bpm=123,url='https://www.decks.de/track/record/code',
                source_title='Song ('+pos+' Mix)',source_artist='Artist',source_release_title='Record',
                catalog_number='CAT123',identity_review='Exact catalog, artist, position and named mix',
                retrieved_at='2026-11-27'))
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def test_recovery_probe_idempotence_and_no_official_tree(self):
        self.assertEqual(apply_release(self.db,self.release,True)['inserted'],2)
        self.assertEqual(self.db.execute('SELECT count(*) FROM tracks').fetchone()[0],0)
        self.assertEqual(apply_release(self.db,self.release)['written'],2)
        self.assertEqual(apply_release(self.db,self.release)['written'],0)
        self.assertEqual(self.db.execute('SELECT count(*) FROM search_fts').fetchone()[0],2)
        self.assertIsNone(self.db.execute("SELECT 1 FROM sqlite_master WHERE name='discogs_tracklists'").fetchone())

    def test_manual_null_numbers_local_and_known_are_preserved(self):
        apply_release(self.db,self.release)
        for bpm,source in [(None,'manual'),(125,'manual'),(None,'local:librosa'),
                           (125,'local:librosa'),(126,'external:decks')]:
            self.db.execute("UPDATE tracks SET bpm=?,bpm_source=?,bpm_provenance='original',bpm_updated_at='then'",(bpm,source))
            self.db.commit()
            before = [tuple(r) for r in self.db.execute('SELECT * FROM tracks ORDER BY id')]
            self.assertEqual(apply_release(self.db,self.release)['written'],0)
            self.assertEqual(before,[tuple(r) for r in self.db.execute('SELECT * FROM tracks ORDER BY id')])

    def test_changed_pressing_or_any_track_identity_aborts_whole_record(self):
        apply_release(self.db,self.release)
        self.db.execute('UPDATE tracks SET bpm=NULL,bpm_source=NULL');self.db.commit()
        for field,value in [('title','Other Mix'),('artist','Other Artist'),('duration_ms',301000),
                            ('release_id','other'),('track_number','C1')]:
            changed=copy.deepcopy(self.release);changed['tracks'][-1]['expected'][field]=value
            with self.assertRaises(ValueError):apply_release(self.db,changed)
            self.assertEqual(self.db.execute('SELECT count(*) FROM tracks WHERE bpm IS NOT NULL').fetchone()[0],0)
        for field,value in [('catalog_number','other'),('source','wantlist'),('has_vinyl',0),('discogs_release_id',456)]:
            changed=copy.deepcopy(self.release);changed['expected'][field]=value
            with self.assertRaises(ValueError):apply_release(self.db,changed)

    def test_occupied_or_partial_tracklist_is_never_repaired_by_guessing(self):
        self.db.execute("INSERT INTO tracks(id,release_id,title,artist,track_number) VALUES('curated','r','Other Mix','Artist','A1')")
        self.db.commit()
        with self.assertRaises(ValueError):apply_release(self.db,self.release)
        self.assertEqual(self.db.execute('SELECT count(*) FROM tracks').fetchone()[0],1)

    def test_validation_failure_rolls_back_recovery(self):
        bad=copy.deepcopy(self.release);bad['tracks'][-1]['url']='https://restricted.example/song'
        with self.assertRaises(ValueError):apply_release(self.db,bad)
        self.assertEqual(self.db.execute('SELECT count(*) FROM tracks').fetchone()[0],0)

    def test_existing_references_and_non_bpm_fields_survive(self):
        apply_release(self.db,self.release)
        tid=self.release['tracks'][0]['expected']['id']
        self.db.execute("UPDATE tracks SET bpm=NULL,bpm_source=NULL,isrc='keep',tidal_id='42'")
        self.db.execute("INSERT INTO playlists(id,name) VALUES('p','Set')")
        self.db.execute("INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES('p',?,1)",(tid,))
        self.db.execute("INSERT INTO audio_files(id,track_id,relpath,kind,source,format) VALUES('f',?,'keep.flac','track','cd','flac')",(tid,))
        self.db.commit()
        before={table:[tuple(r) for r in self.db.execute('SELECT * FROM '+table)]
                for table in ('playlist_tracks','audio_files','release_versions','albums')}
        self.assertEqual(apply_release(self.db,self.release)['written'],2)
        self.assertEqual(before,{table:[tuple(r) for r in self.db.execute('SELECT * FROM '+table)] for table in before})
        self.assertEqual(tuple(self.db.execute('SELECT isrc,tidal_id FROM tracks WHERE id=?',(tid,)).fetchone()),('keep','42'))

    def test_reccobeats_identity_duration_and_feature_consistency(self):
        e=copy.deepcopy(self.release['tracks'][0]);e.update(provider='reccobeats',
            url='https://api.reccobeats.com/v1/track/abc/audio-features',
            recording=dict(id='abc',isrc='TEST',durationMs=300500,
                           trackTitle=e['source_title'],artists=[dict(name='Artist')]),
            features=dict(id='abc',isrc='TEST',tempo=123))
        self.assertEqual(tempo_source(e),'external:reccobeats')
        for field,value in [('durationMs',310000),('id','other'),('isrc','other'),('trackTitle','Other Mix')]:
            bad=copy.deepcopy(e);bad['recording'][field]=value
            with self.assertRaises(ValueError):tempo_source(bad)
        for value in (True,float('nan'),float('inf'),401):
            bad=copy.deepcopy(e);bad['bpm']=value
            with self.assertRaises(ValueError):tempo_source(bad)

    def alias_entry(self):
        e=copy.deepcopy(self.release['tracks'][0])
        e['expected']['duration_ms']=None
        e.update(provider='reccobeats',url='https://api.reccobeats.com/v1/track/abc/audio-features',
            recording=dict(id='abc',isrc='TEST',durationMs=300500,
                           trackTitle=e['source_title'],artists=[dict(name='Artist')]),
            features=dict(id='abc',isrc='TEST',tempo=123))
        e['pressing_alias_review']=dict(basis='reviewed-pressing-alias',
            expected_release=copy.deepcopy(self.release['expected']),
            expected_track=copy.deepcopy(e['expected']),
            source_recording=dict(id='abc',isrc='TEST',title=e['source_title'],
                                  artist='Artist',duration_ms=300500),
            reasoning='Label and exact promo reference link the printed alias to the original recording.',
            references={role:dict(url='https://label.example/'+role,finding='Reviewed evidence')
                        for role in ('label','pressing','history','digital')})
        # The stored binding contains only the release fields checked in production.
        e['pressing_alias_review']['expected_release']={k:self.release['expected'][k]
            for k in ('id','album_id','discogs_release_id','title','artist','label','catalog_number','source','has_vinyl')}
        return e

    def test_un_timed_reviewed_alias_preserves_duration_and_manual_null(self):
        e=self.alias_entry();review=copy.deepcopy(self.release);review['tracks']=[e]
        self.assertEqual(apply_release(self.db,review)['written'],1)
        self.assertIsNone(self.db.execute('SELECT duration_ms FROM tracks').fetchone()[0])
        self.assertEqual(apply_release(self.db,review)['written'],0)
        self.db.execute("UPDATE tracks SET bpm=NULL,bpm_source='manual',bpm_provenance='keep',bpm_updated_at='then'")
        self.db.commit()
        before=tuple(self.db.execute('SELECT * FROM tracks').fetchone())
        self.assertEqual(apply_release(self.db,review)['written'],0)
        self.assertEqual(before,tuple(self.db.execute('SELECT * FROM tracks').fetchone()))

    def test_alias_review_cannot_be_reused_for_another_pressing_or_recording(self):
        e=self.alias_entry();release=self.release['expected']
        self.assertEqual(tempo_source(e,release),'external:reccobeats')
        for key in ('basis','expected_release','expected_track','source_recording','reasoning','references'):
            bad=copy.deepcopy(e);del bad['pressing_alias_review'][key]
            with self.assertRaises(ValueError):tempo_source(bad,release)
        with self.assertRaises(ValueError):tempo_source(e)
        for key in ('id','discogs_release_id','catalog_number'):
            other=copy.deepcopy(release);other[key]='another'
            with self.assertRaises(ValueError):tempo_source(e,other)
        bad=copy.deepcopy(e);bad['expected']['title']='Other Mix'
        with self.assertRaises(ValueError):tempo_source(bad,release)
        bad=copy.deepcopy(e);bad['recording']['id']='other';bad['features']['id']='other'
        bad['url']='https://api.reccobeats.com/v1/track/other/audio-features'
        with self.assertRaises(ValueError):tempo_source(bad,release)

    def test_alias_review_never_overrides_known_duration_mismatch(self):
        e=self.alias_entry();e['expected']['duration_ms']=310000
        e['pressing_alias_review']['expected_track']=copy.deepcopy(e['expected'])
        with self.assertRaises(ValueError):tempo_source(e,self.release['expected'])
        e=self.alias_entry();e['recording']['durationMs']=None
        e['pressing_alias_review']['source_recording']['duration_ms']=None
        with self.assertRaises(ValueError):tempo_source(e,self.release['expected'])


if __name__ == '__main__':
    unittest.main()
