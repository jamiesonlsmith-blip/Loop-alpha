import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('database prevents duplicate negative posts and only counts eligible peers and firsthand own reviews',{
  skip:process.env.LOOP_PGLITE_MODULE?false:'Set LOOP_PGLITE_MODULE to a PGlite entry point'
},async()=>{
 const {PGlite}=await import(process.env.LOOP_PGLITE_MODULE);
 const db=new PGlite();
 try{
   await db.exec(`
     create role anon;create role authenticated;create role service_role bypassrls;
     create schema auth;
     create table auth.users(id uuid primary key);
     create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
     create table public.loop_blocks(blocker_id uuid,blocked_id uuid,primary key(blocker_id,blocked_id));
     alter table public.loop_blocks enable row level security;
     create policy blocks_own on public.loop_blocks for select to authenticated using(blocker_id=(select auth.uid()));
     grant usage on schema public,auth to service_role,authenticated,anon;
     grant select on public.loop_blocks to service_role,authenticated;
   `);
   for(const file of ['supabase-communities.sql','supabase/migrations/20261229053000_recommendation_sources.sql','supabase/migrations/20261229142212_skip_it_reviews.sql'])
     await db.exec(await readFile(new URL('../'+file,import.meta.url),'utf8'));
   await db.exec('grant select on public.community_posts,public.community_memberships to service_role');
   const ids=Array.from({length:6},(_,i)=>(i+1)+'1111111-1111-4111-8111-111111111111');
   const [viewer,a,b,c,outsider,blocked]=ids;
   for(const id of ids)await db.query('insert into auth.users values($1)',[id]);
   for(const id of [viewer,a,b,c,blocked])await db.query("insert into community_memberships(user_id,category) values($1,'movies')",[id]);
   await db.query('insert into loop_blocks values($1,$2)',[blocked,viewer]);
   const key='catalog:movies:dark';
   const add=(id,topic='Skip it',reason='The pacing was too slow for me',title='Dark',rating=null,keyArg=key)=>db.query(
     "insert into community_posts(user_id,author_name,category,topic,content,skip_title,rating_stars,recommendation_key) values ($1,'Member','movies',$2,$3,$4,$5,$6)",[id,topic,reason,title,rating,keyArg]);
   await add(a);await add(b);await add(c);await add(blocked);
   await add(outsider); // fixture of a former member; API must ignore it
   await add(a,'Recommendation','A separate positive recommendation',null,5);
   await assert.rejects(()=>add(a),/community_posts_one_skip_per_pick/);
   await assert.rejects(()=>add(viewer,'Skip it','Too short','Dark'),/constraint/);
   await assert.rejects(()=>add(viewer,'Skip it','A reason with enough characters','Dark',2),/community_recommendation_source_format/);
   await assert.rejects(()=>add(viewer,'Skip it','A reason with enough characters','Dark',null,null),/community_posts_skip_reason_check/);
   const rows=async id=>{await db.exec('set role service_role');try{return (await db.query(
      'select * from public.loop_skip_evidence($1,$2)',[id,JSON.stringify([{category:'movies',key}])])).rows;
     }finally{await db.exec('reset role');}};
   const peer=(await rows(viewer))[0];
   assert.equal(peer.peer_count,3);assert.equal(peer.mine,false);
   assert.equal(peer.reason,'The pacing was too slow for me');
   assert.deepEqual((await rows(outsider)).map(x=>[x.peer_count,x.mine]),[[0,true]]);
   await add(viewer);
   assert.equal((await rows(viewer))[0].mine,true);
   await db.query('delete from community_posts where user_id=$1 and topic=\'Skip it\'',[a]);
   assert.equal((await rows(viewer))[0].peer_count,2);
   await db.exec('set role authenticated');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[outsider]);
   const visible=(await db.query("select user_id from community_posts where topic='Skip it'")).rows;
   assert.deepEqual(visible,[{user_id:outsider}]);
   await assert.rejects(()=>db.query("select * from public.loop_skip_evidence($1,'[]')",[viewer]),/permission denied/);
 }finally{await db.close();}
});
