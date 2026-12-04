import assert from 'node:assert/strict';
import test from 'node:test';
import {desktopCounters,countersToDesktop} from '../src/cloud/codec';
import {EMPTY_WRAPPED_STATE,recordListening,totalWrappedSeconds} from '../src/wrapped/wrappedState';
import {androidCounters,countersToAndroid} from '../../shared/cloud-sync/android';
import {createHash} from 'node:crypto';
const track={path:'/music/Album/Artist - Song.mp3',title:'Song',artist:'Artist',album:'Album',trackNumber:'1',uri:'',artworkUri:null};
test('canonical history retains counts, periods and folder totals across desktop paths and repeated conversions',()=>{
 const wrapped=recordListening(EMPTY_WRAPPED_STATE,track,40,'2026-12-04',true,{id:'/music/Album',name:'Album',kind:'folder'});
 const current={selectedFolderPath:'/music/Album',selectedFolderPaths:['/music/Album'],cachedTracks:[track],playlists:[],playback:null,wrapped};
 const first=desktopCounters(wrapped,[track]);const restored=countersToDesktop(first,current);
 assert.equal(totalWrappedSeconds(restored),40);assert.equal(restored.trackTotals[track.path].plays,1);
 assert.deepEqual(desktopCounters(restored,[track]),first);
 const elsewhere={...current,cachedTracks:[{...track,path:'E:\\music\\Album\\Artist - Song.mp3'}],selectedFolderPaths:['E:\\music\\Album']};
 const windows=countersToDesktop(first,elsewhere);assert.equal(Object.values(windows.trackTotals)[0].plays,1);assert.deepEqual(desktopCounters(windows,elsewhere.cachedTracks),first);
});
test('Android materialization preserves native totals and carries desktop album/folder metadata without credential data',async()=>{
 const state=recordListening(EMPTY_WRAPPED_STATE,track,45.125,'2026-12-04',true,{id:'/music/Album',name:'Album',kind:'folder'});
 const first=desktopCounters(state,[track]);const raw=await countersToAndroid(first,async file=>createHash('sha256').update(file).digest('hex'));
 const restored=androidCounters(raw);assert.deepEqual(restored,first);
 assert.ok(!raw.includes('deviceId'));assert.ok(!raw.includes('Authorization'));
});
