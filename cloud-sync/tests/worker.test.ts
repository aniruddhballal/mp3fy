import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker,{type Database,type Statement} from '../src/worker';
import { SyncClient } from '../../shared/cloud-sync/client';
import { counterKey,type Counters,type LocalSyncState,aggregate } from '../../shared/cloud-sync/protocol';
const key='local-test-only-not-a-real-secret-0123456789abcdef';
function setup() {
  const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../migrations.sql',import.meta.url),'utf8'));
  class Prepared implements Statement {
    constructor(private sql:string,private values:unknown[]=[]){assert.ok(values.length<=100);}
    bind(...values:unknown[]){return new Prepared(this.sql,values);}
    async first<T>(){return (db.prepare(this.sql).get(...this.values as any[])??null) as T|null;}
    async all<T>(){return {results:db.prepare(this.sql).all(...this.values as any[]) as T[]};}
    async run(){return db.prepare(this.sql).run(...this.values as any[]);}
  }
  const adapter:Database={prepare:sql=>new Prepared(sql),batch:async statements=>{db.exec('BEGIN');try{for(const statement of statements)await statement.run();db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}}};
  const request=(async(input:any,init:any)=>worker.fetch(new Request(String(input),init),{DB:adapter,SYNC_ACCESS_KEY:key})) as typeof fetch;
  return {db,request,client:new SyncClient({url:'https://test.invalid',key},request)};
}
function counters(seconds:number,plays=1):Counters {const meta={kind:'track' as const,period:'all',id:'file:song.mp3',name:'Song',fileName:'song.mp3',artist:'Artist'};return {[counterKey(meta)]:{seconds,plays,meta}};}
const local=(id:string):LocalSyncState=>({version:1,deviceId:id,own:{},materialized:{},linked:false});
test('baseline is counted once, retry-safe counters combine across devices, and no imported totals echo back',async()=>{
 const {db,client,request}=setup();try{
  const a=local('ubuntu-device-0000001'),b=local('windows-device-000001');
  const seeded=await client.sync({...a,pendingSeed:{baseline:counters(100,5),androidAnchor:{}}},counters(100,5),'shared',true);
  assert.equal(Object.values(seeded.counters)[0].seconds,100);
  const linked=await client.sync(b,counters(100,5),'shared',false);
  const played=await client.sync({...linked.local,materialized:counters(100,5)},counters(130,6),'shared',false);
  assert.equal(Object.values(played.counters)[0].seconds,130);
  const retry=await client.sync({...played.local,materialized:counters(130,6)},counters(130,6),'shared',false);
  assert.equal(Object.values(retry.counters)[0].plays,6);
  const again=await client.sync({...seeded.local,materialized:counters(100,5)},counters(120,6),'shared',false);
  assert.equal(Object.values(again.counters)[0].seconds,150);
  assert.equal(Object.values(again.counters)[0].plays,7);
  const denied=await request('https://test.invalid/v1/state',{headers:{Authorization:'Bearer wrong'}});assert.equal(denied.status,401);
 }finally{db.close();}
});
test('incomplete seeds are hidden, ownership conflicts do not overwrite, and interrupted initialization resumes',async()=>{
 const {db,client,request}=setup();try{
  const id='ubuntu-device-0000001';
  const post=(path:string,body:unknown)=>request('https://test.invalid'+path,{method:'POST',headers:{Authorization:`Bearer ${key}`},body:JSON.stringify(body)});
  assert.equal((await post('/v1/seed',{deviceId:id,count:1})).status,200);
  assert.equal((await client.read()).ready,false);
  assert.equal((await post('/v1/seed',{deviceId:'windows-device-000001',count:1})).status,409);
  const result=await client.sync({...local(id),pendingSeed:{baseline:counters(100),androidAnchor:{}}},counters(120),'shared',true);
  assert.equal(Object.values(result.counters)[0].seconds,120);
  assert.equal((await post('/v1/counters',{deviceId:id,rows:[{key:'bad',value:{seconds:-1,plays:0}}]})).status,400);
 }finally{db.close();}
});
test('Android joins subtract the already-imported phone snapshot, and uploads are chunked within free-tier query limits',async()=>{
 const {db,client}=setup();try{
  await client.sync({...local('ubuntu-device-0000001'),pendingSeed:{baseline:counters(160,16),androidAnchor:counters(100,10)}},counters(160,16),'shared',true);
  const phone=await client.sync(local('android-device-000001'),counters(120,11),'android',false);
  assert.equal(Object.values(phone.counters)[0].seconds,180);assert.equal(Object.values(phone.counters)[0].plays,17);
  const many:Counters={};for(let i=0;i<600;i++){const c=Object.values(counters(i+1,0))[0];c.meta={...c.meta,id:`song-${i}`};many[counterKey(c.meta)]=c;}
  await client.upload('large-device-00000001',many);
  assert.equal(Object.keys((await client.read()).devices['large-device-00000001']).length,600);
 }finally{db.close();}
});
