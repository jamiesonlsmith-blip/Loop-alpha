import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('votes and shared reviews award one point each, enforce deduplication and scope visibility', {
  skip:process.env.LOOP_PGLITE_MODULE?false:'Set LOOP_PGLITE_MODULE to a PGlite entry point'
},async()=>{
  const {PGlite}=await import(process.env.LOOP_PGLITE_MODULE);
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon;create role authenticated;create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create table public.profiles(id uuid primary key);
      create table public.community_posts(id uuid primary key,user_id uuid,category text,topic text,recommendation_key text);
      create table public.community_memberships(user_id uuid,category text,primary key(user_id,category));
      create table public.loop_blocks(blocker_id uuid,blocked_id uuid,primary key(blocker_id,blocked_id));
      create table public.reputation_events(user_id uuid,event_type text check(event_type in ('interaction')),source_key text,category text,points int,unique(user_id,event_type,source_key));
      grant usage on schema public to service_role,authenticated,anon;
      grant select,insert,update,delete on all tables in schema public to service_role;
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261229123557_worth_it_feedback.sql',import.meta.url),'utf8'));
    const ids=[1,2,3,4,5].map(n=>n+'1111111-1111-4111-8111-111111111111');
    for(const id of ids){
      await db.query('insert into auth.users values ($1)',[id]);
      await db.query('insert into profiles values ($1)',[id]);
    }
    const call=async(a,action,data={})=>{
      await db.exec('set role service_role');
      try{return (await db.query('select public.loop_worth_it_action($1,$2,$3) as body',[a,action,data])).rows[0].body;}
      finally{await db.exec('reset role');}
    };
    const item={key:'catalog:movies:set it up',category:'movies',title:'Set It Up',tags:['romcom']};
    assert.equal((await call(ids[0],'queue',item)).ok,true);
    assert.equal((await call(ids[0],'queue',item)).ok,true);
    assert.equal((await call(ids[0],'state')).pending,null);
    const row=(await db.query('select id from public.loop_worth_it_feedback')).rows[0];
    assert.equal((await call(ids[0],'answer',{id:row.id,worthIt:true})).ok,false);
    await db.query("update public.loop_worth_it_feedback set due_at=now()-interval '1 minute'");
    assert.equal((await call(ids[0],'state')).pending.id,row.id);
    assert.equal((await call(ids[4],'answer',{id:row.id,worthIt:true})).ok,false);
    assert.equal((await call(ids[0],'answer',{id:row.id,worthIt:true,note:'private note'})).added,true);
    assert.equal((await call(ids[0],'answer',{id:row.id,worthIt:true,note:'retry'})).added,false);
    assert.equal((await call(ids[0],'answer',{id:row.id,worthIt:false})).ok,false);
    assert.equal((await db.query('select sum(points)::int as points from public.reputation_events')).rows[0].points,1);
    assert.deepEqual((await call(ids[0],'state')).votes,[{item_key:item.key,category:'movies',tags:['romcom'],worth_it:true}]);
    const counts=async id=>(await call(id,'counts',{items:[item]})).counts;
    assert.deepEqual(await counts(ids[1]),[]);
    for(const id of [ids[0],ids[1],ids[2]]) await db.query("insert into community_memberships values ($1,'movies')",[id]);
    assert.equal((await counts(ids[1]))[0].total,1);
    assert.deepEqual(await counts(ids[0]),[]);
    await db.query('insert into loop_blocks values ($1,$2)',[ids[0],ids[2]]);
    assert.deepEqual(await counts(ids[2]),[]);
    assert.deepEqual(await counts(ids[3]),[]);
    const notes=async id=>(await call(id,'counts',{items:[item]})).notes;
    await db.query("update public.loop_worth_it_feedback set note='old private note' where id=$1",[row.id]);
    assert.deepEqual(await notes(ids[1]),[]);
    assert.equal((await call(ids[1],'share-note',{id:row.id,note:'not my vote'})).ok,false);
    assert.equal((await call(ids[0],'share-note',{id:row.id,note:'Sharp dialogue'})).reviewPoint,true);
    assert.equal((await call(ids[0],'share-note',{id:row.id,note:'Sharp dialogue'})).reviewPoint,false);
    assert.deepEqual(await notes(ids[1]),[
      {category:'movies',item_key:item.key,worth_it:true,text:'Sharp dialogue',mine:false}
    ]);
    assert.equal((await notes(ids[0]))[0].id,row.id);
    assert.deepEqual(await notes(ids[2]),[]); // blocked in either direction
    assert.deepEqual(await notes(ids[3]),[]); // never joined
    assert.equal((await call(ids[1],'remove-note',{id:row.id})).ok,false);
    await db.query("delete from public.community_memberships where user_id=$1 and category='movies'",[ids[0]]);
    assert.deepEqual(await notes(ids[1]),[]); // author left the community
    assert.equal((await notes(ids[0]))[0].mine,true);
    assert.equal((await call(ids[0],'remove-note',{id:row.id})).ok,true);
    await db.query("insert into community_memberships values ($1,'movies')",[ids[0]]);
    assert.deepEqual(await notes(ids[1]),[]); // rejoining doesn't republish a removed note
    assert.equal((await call(ids[0],'share-note',{id:row.id,note:'Great banter instead'})).reviewPoint,false);
    assert.equal((await call(ids[1],'queue',item)).ok,true);
    await db.query("update public.loop_worth_it_feedback set due_at=now()-interval '1 minute' where user_id=$1",[ids[1]]);
    const second=(await call(ids[1],'state')).pending;
    assert.equal((await call(ids[1],'share-note',{id:second.id,note:'not yet answered'})).ok,false);
    assert.equal((await call(ids[1],'snooze',{id:second.id})).ok,true);
    assert.equal((await call(ids[1],'state')).pending,null);
    await db.query("update public.loop_worth_it_feedback set due_at=now()-interval '1 minute',prompted_at=now()-interval '25 hours' where user_id=$1",[ids[1]]);
    assert.equal((await call(ids[1],'answer',{id:second.id,worthIt:false})).added,true);
    assert.deepEqual(await counts(ids[0]),[]);
    assert.equal((await call(ids[1],'share-note',{id:second.id,note:'The pacing dragged for me'})).ok,true);
    assert.deepEqual((await notes(ids[0])).filter(note=>!note.mine),[
      {category:'movies',item_key:item.key,worth_it:false,text:'The pacing dragged for me',mine:false}
    ]);
    assert.equal((await db.query('select sum(points)::int as points from public.reputation_events')).rows[0].points,4);
    await db.exec('set role authenticated');
    await assert.rejects(()=>db.query('select note from public.loop_worth_it_feedback'),/permission denied/);
    await assert.rejects(()=>db.query("select public.loop_worth_it_action($1,'state','{}')",[ids[0]]),/permission denied/);
  } finally {await db.close();}
});
