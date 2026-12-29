-- First-party feedback only. Browser roles cannot read private activity or write trust events.
create table public.loop_worth_it_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_key text not null check (char_length(item_key) between 1 and 240),
  category text not null check (category in ('restaurants','parks','movies','music','retail','travel','auto','home-services','fun-games')),
  title text not null check (char_length(title) between 1 and 140),
  tags text[] not null default '{}' check (cardinality(tags)<=8),
  created_at timestamptz not null default now(),
  due_at timestamptz not null default now()+interval '24 hours',
  answered_at timestamptz,
  prompted_at timestamptz,
  worth_it boolean,
  note text check (char_length(note)<=140 and note !~ '[\r\n]'),
  shared_note text check (char_length(shared_note) between 1 and 140 and shared_note !~ '[\r\n]'),
  shared_at timestamptz,
  check ((shared_note is null and shared_at is null) or
    (shared_note is not null and shared_at is not null and worth_it is not null and answered_at is not null)),
  skipped boolean not null default false,
  unique (user_id,category,item_key),
  check ((answered_at is null and worth_it is null and note is null and not skipped) or
    (answered_at is not null and ((worth_it is not null and not skipped) or (skipped and worth_it is null and note is null))))
);
create index loop_worth_it_due_idx on public.loop_worth_it_feedback(user_id,due_at) where answered_at is null;
create index loop_worth_it_yes_idx on public.loop_worth_it_feedback(category,item_key,user_id) where worth_it is true;
create index loop_worth_it_notes_idx on public.loop_worth_it_feedback(category,item_key,worth_it,shared_at desc)
  where shared_note is not null;
alter table public.loop_worth_it_feedback enable row level security;
revoke all on public.loop_worth_it_feedback from public,anon,authenticated;
grant select,insert,update,delete on public.loop_worth_it_feedback to service_role;

-- Existing interaction ledger: reserve a UUID-backed source prefix that the public
-- reputation endpoint cannot submit. The answer and event commit together.
create function public.loop_worth_it_action(p_uid uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  t public.loop_worth_it_feedback%rowtype;
  tapped_post public.community_posts%rowtype;
  k text:=p_data->>'key';
  cat text:=p_data->>'category';
  label text:=pg_catalog.btrim(p_data->>'title');
  picked boolean;
  memo text;
  answer jsonb;
  can_share boolean;
  review_point boolean;
  marks text[];
begin
  if p_uid is null then return jsonb_build_object('ok',false); end if;
  if p_action='state' then
    select jsonb_build_object('id',f.id,'title',f.title,'category',f.category,'item_key',f.item_key,'tags',f.tags)
      into answer
      from public.loop_worth_it_feedback f
      where f.user_id=p_uid and f.answered_at is null and f.due_at<=now() and f.created_at>=now()-interval '30 days'
        and not exists (select 1 from public.loop_worth_it_feedback a where a.user_id=p_uid and a.prompted_at>now()-interval '24 hours')
      order by f.due_at,f.id limit 1;
    return jsonb_build_object('ok',true,'pending',answer,'votes',coalesce((
      select jsonb_agg(pg_catalog.to_jsonb(v)) from
        (select item_key,category,tags,worth_it from public.loop_worth_it_feedback
          where user_id=p_uid and worth_it is not null order by answered_at desc limit 100) v
      ),'[]'::jsonb));
  elsif p_action='counts' then
    with requested as (
      select distinct entry->>'key' as item_key,entry->>'category' as category
      from jsonb_array_elements(p_data->'items') entry
    ), matches as (
      select f.*
      from requested r join public.loop_worth_it_feedback f on f.item_key=r.item_key and f.category=r.category
      where f.worth_it is not null and (f.user_id=p_uid or (
        exists (select 1 from public.community_memberships own where own.user_id=p_uid and own.category=f.category) and
        exists (select 1 from public.community_memberships peer where peer.user_id=f.user_id and peer.category=f.category) and
        not exists (select 1 from public.loop_blocks b where
          (b.blocker_id=p_uid and b.blocked_id=f.user_id) or (b.blocker_id=f.user_id and b.blocked_id=p_uid))
      ))
    ), totals as (
      select category,item_key,count(*)::int as total from matches
      where worth_it is true and user_id<>p_uid group by category,item_key
    ), recent as (
      select category,item_key,worth_it,shared_note,shared_at,id,user_id=p_uid as mine,
        row_number() over (partition by category,item_key,worth_it,(user_id=p_uid) order by shared_at desc,id) as rn
      from matches where shared_note is not null
    )
    select jsonb_build_object(
      'ok',true,
      'counts',coalesce((select jsonb_agg(pg_catalog.to_jsonb(totals)) from totals),'[]'::jsonb),
      'notes',coalesce((select jsonb_agg(
        jsonb_build_object('category',category,'item_key',item_key,'worth_it',worth_it,
          'text',shared_note,'mine',mine)||case when mine then jsonb_build_object('id',id) else '{}'::jsonb end
        order by mine desc,worth_it desc,shared_at desc)
        from recent where rn=1),'[]'::jsonb)
    ) into answer;
    return answer;
  elsif p_action not in ('queue','answer','snooze','skip','share-note','remove-note') then
    return jsonb_build_object('ok',false);
  end if;

  -- Serialize changes for this account, including queue limits and one prompt a day.
  perform 1 from public.profiles where id=p_uid for update;
  if not found then return jsonb_build_object('ok',false); end if;
  if p_action='queue' then
    if cat is null or cat not in ('restaurants','parks','movies','music','retail','travel','auto','home-services','fun-games')
      or k is null or char_length(k)>240 or label is null or char_length(label) not between 1 and 140 then
      return jsonb_build_object('ok',false);
    end if;
    if p_data ? 'postId' then
      select * into tapped_post from public.community_posts where id=(p_data->>'postId')::uuid;
      if not found or tapped_post.user_id=p_uid or tapped_post.category<>cat or
        tapped_post.topic not in ('Recommendation','Local find') or
        k<>coalesce(tapped_post.recommendation_key,'post:'||tapped_post.id::text) or
        exists (select 1 from public.loop_blocks b where
          (b.blocker_id=p_uid and b.blocked_id=tapped_post.user_id) or (b.blocker_id=tapped_post.user_id and b.blocked_id=p_uid)) then
        return jsonb_build_object('ok',false);
      end if;
    elsif k not like ('catalog:'||cat||':%') and k not like 'place:%' then
      return jsonb_build_object('ok',false);
    end if;
    delete from public.loop_worth_it_feedback where user_id=p_uid and answered_at is null and created_at<now()-interval '30 days';
    if (select count(*) from public.loop_worth_it_feedback where user_id=p_uid and created_at>now()-interval '24 hours')>=12 then
      return jsonb_build_object('ok',true);
    end if;
    marks:=array(select jsonb_array_elements_text(p_data->'tags') limit 8);
    insert into public.loop_worth_it_feedback(user_id,item_key,category,title,tags) values(p_uid,k,cat,label,marks)
      on conflict (user_id,category,item_key) do nothing;
    return jsonb_build_object('ok',true);
  end if;
  select * into t from public.loop_worth_it_feedback where user_id=p_uid and id=(p_data->>'id')::uuid;
  if not found then return jsonb_build_object('ok',false); end if;
  if p_action='remove-note' then
    update public.loop_worth_it_feedback set shared_note=null,shared_at=null where id=t.id;
    return jsonb_build_object('ok',true);
  end if;
  can_share:=exists(select 1 from public.community_memberships where user_id=p_uid and category=t.category);
  if p_action='share-note' then
    memo:=nullif(pg_catalog.btrim(p_data->>'note'),'');
    if not can_share or t.worth_it is null or t.answered_at is null or
      t.answered_at<now()-interval '24 hours' or memo is null or char_length(memo)>140 or memo ~ '[\r\n]' then
      return jsonb_build_object('ok',false);
    end if;
    if t.shared_note=memo then return jsonb_build_object('ok',true,'reviewPoint',false); end if;
    if t.shared_note is not null then return jsonb_build_object('ok',false); end if;
    update public.loop_worth_it_feedback set shared_note=memo,shared_at=now() where id=t.id;
    insert into public.reputation_events(user_id,event_type,source_key,category,points)
      values(p_uid,'interaction','worth-it-review:'||t.id::text,t.category,1)
      on conflict (user_id,event_type,source_key) do nothing
      returning true into review_point;
    return jsonb_build_object('ok',true,'reviewPoint',coalesce(review_point,false));
  end if;
  if t.answered_at is not null and p_action='answer' and t.worth_it=(p_data->>'worthIt')::boolean then
    return jsonb_build_object('ok',true,'added',false,'canShare',can_share); -- safe retry after the response is lost
  end if;
  if t.answered_at is not null or t.due_at>now() or t.created_at<now()-interval '30 days' or exists (
    select 1 from public.loop_worth_it_feedback a where a.user_id=p_uid and a.prompted_at>now()-interval '24 hours'
  ) then return jsonb_build_object('ok',false); end if;
  if p_action='snooze' then
    update public.loop_worth_it_feedback set due_at=now()+interval '24 hours',prompted_at=now() where id=t.id;
    return jsonb_build_object('ok',true);
  elsif p_action='skip' then
    update public.loop_worth_it_feedback set skipped=true,answered_at=now(),prompted_at=now() where id=t.id;
    return jsonb_build_object('ok',true);
  end if;
  picked:=(p_data->>'worthIt')::boolean;
  if picked is null then return jsonb_build_object('ok',false); end if;
  update public.loop_worth_it_feedback set answered_at=now(),prompted_at=now(),worth_it=picked where id=t.id;
  insert into public.reputation_events(user_id,event_type,source_key,category,points)
    values (p_uid,'interaction','worth-it:'||t.id::text,t.category,1)
    on conflict (user_id,event_type,source_key) do nothing;
  return jsonb_build_object('ok',true,'added',true,'canShare',can_share);
end $$;

revoke all on function public.loop_worth_it_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.loop_worth_it_action(uuid,text,jsonb) to service_role;
