import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('joined members attach real picks and only the asker can credit one valid answer', {
  skip:process.env.LOOP_PGLITE_MODULE?false:'Set LOOP_PGLITE_MODULE to a PGlite entry point'
},async()=>{
  const {PGlite}=await import(process.env.LOOP_PGLITE_MODULE);
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon;create role authenticated;create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create table public.community_posts(id uuid primary key,user_id uuid,category text,topic text,content text,author_name text,recommendation_key text,rating_stars int);
      create table public.community_memberships(user_id uuid,category text,primary key(user_id,category));
      create table public.loop_blocks(blocker_id uuid,blocked_id uuid,primary key(blocker_id,blocked_id));
      create table public.reputation_events(user_id uuid,event_type text,source_key text,category text,points int,unique(user_id,event_type,source_key));
      grant usage on schema public to service_role,authenticated,anon;
      grant select,insert,update,delete on all tables in schema public to service_role;
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261229125335_ask_your_loop.sql',import.meta.url),'utf8'));
    const ids=Array.from({length:9},(_,i)=>(i+1)+'1111111-1111-4111-8111-111111111111');
    const [asker,member,other,outsider,question,linked,otherQuestion,wrongCategory,restaurantQuestion]=ids;
    for(const id of [asker,member,other,outsider])await db.query('insert into auth.users values ($1)',[id]);
    for(const id of [asker,member,other])await db.query("insert into community_memberships values ($1,'movies'),($1,'restaurants')",[id]);
    await db.query("insert into community_posts(id,user_id,category,topic,content,author_name,ask_enabled) values ($1,$4,'movies','Question','Good thriller, not too long?','Asker',true),($2,$4,'movies','Question','Another question?','Asker',true),($3,$4,'restaurants','Question','Where should I eat?','Asker',true)",[question,otherQuestion,restaurantQuestion,asker]);
    await db.query("insert into community_posts(id,user_id,category,topic,content,author_name,rating_stars) values ($1,$3,'movies','Recommendation','A local member recommendation','Other',5),($2,$3,'restaurants','Recommendation','Somewhere to try','Other',5)",[linked,wrongCategory,other]);
    const call=async(uid,action,data)=>{
      await db.exec('set role service_role');
      try{return (await db.query('select public.loop_ask_action($1,$2,$3) as body',[uid,action,data])).rows[0].body;}
      finally{await db.exec('reset role');}
    };
    const attach={questionId:question,recommendationId:linked,note:'This one fits what you asked for.'};
    assert.equal((await call(asker,'answer',attach)).ok,false);
    assert.equal((await call(outsider,'answer',attach)).ok,false);
    assert.equal((await call(member,'answer',{...attach,recommendationId:wrongCategory})).ok,false);
    assert.equal((await call(member,'answer',{questionId:restaurantQuestion,catalogKey:'catalog:movies:set it up',catalogTitle:'Set It Up'})).ok,false);
    const first=await call(member,'answer',attach);
    assert.equal(first.ok,true);
    assert.equal((await call(member,'answer',attach)).ok,false);
    const next=await call(other,'answer',{questionId:question,catalogKey:'catalog:movies:the killer',catalogTitle:'The Killer'});
    assert.equal(next.ok,true);
    assert.equal((await call(outsider,'list',{ids:[question]})).questions.length,0);
    const thread=(await call(asker,'list',{ids:[question]})).questions[0];
    assert.equal(thread.answers.find(a=>a.id===first.id).source.rating_stars,5);
    assert.equal(thread.answers.find(a=>a.id===next.id).catalog_title,'The Killer');
    assert.equal((await call(member,'choose',{questionId:question,answerId:next.id})).ok,false);
    assert.equal((await call(asker,'choose',{questionId:otherQuestion,answerId:first.id})).ok,false);
    assert.equal((await call(asker,'choose',{questionId:question,answerId:first.id})).awarded,true);
    assert.equal((await call(asker,'choose',{questionId:question,answerId:first.id})).awarded,false);
    assert.equal((await call(asker,'choose',{questionId:question,answerId:next.id})).ok,false);
    assert.deepEqual((await db.query('select user_id,points from reputation_events')).rows,[{user_id:member,points:3}]);
    assert.equal((await call(other,'list',{ids:[question]})).questions[0].selected,first.id);
    await db.query('insert into loop_blocks values ($1,$2)',[other,member]);
    assert.equal((await call(other,'list',{ids:[question]})).questions[0].selected,null);
    await db.query('delete from community_posts where id=$1',[linked]);
    assert.equal((await call(asker,'list',{ids:[question]})).questions[0].chosen,true);
    assert.equal((await call(asker,'choose',{questionId:question,answerId:next.id})).ok,false);
    await db.exec('set role authenticated');
    await assert.rejects(()=>db.query('select * from public.loop_ask_answers'),/permission denied/);
    await assert.rejects(()=>db.query("select public.loop_ask_action($1,'list','{}')",[member]),/permission denied/);
  }finally{await db.close();}
});
