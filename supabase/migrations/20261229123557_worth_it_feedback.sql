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
  skipped boolean not null default false,
  unique (user_id,category,item_key),
  check ((answered_at is null and worth_it is null and note is null and not skipped) or
    (answered_at is not null and ((worth_it is not null and not skipped) or (skipped and worth_it is null and note is null))))
);
create index loop_worth_it_due_idx on public.loop_worth_it_feedback(user_id,due_at) where answered_at is null;
create index loop_worth_it_yes_idx on public.loop_worth_it_feedback(category,item_key,user_id) where worth_it is true;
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
  marks text[];
begin
  if p_uid is null then return jsonb_build_object('ok',false); end if;
  if p_action='state' then
    select pg_catalog.to_jsonb(f) - 'note' - 'user_id' into answer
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
    return jsonb_build_object('ok',true,'counts',coalesce((
      select jsonb_agg(pg_catalog.to_jsonb(v)) from (
        select f.category,f.item_key,count(*)::int as total
        from public.loop_worth_it_feedback f
        join public.community_memberships own on own.user_id=p_uid and own.category=f.category
        join public.community_memberships peer on peer.user_id=f.user_id and peer.category=f.category
        where f.worth_it is true and f.user_id<>p_uid and
          exists (select 1 from jsonb_array_elements(p_data->'items') entry where entry->>'key'=f.item_key and entry->>'category'=f.category) and
          not exists (select 1 from public.loop_blocks b where
            (b.blocker_id=p_uid and b.blocked_id=f.user_id) or (b.blocker_id=f.user_id and b.blocked_id=p_uid))
        group by f.category,f.item_key
      ) v),'[]'::jsonb));
  elsif p_action not in ('queue','answer','snooze','skip') then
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
  if t.answered_at is not null and p_action='answer' and t.worth_it=(p_data->>'worthIt')::boolean then
    return jsonb_build_object('ok',true,'added',false); -- safe retry after the response is lost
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
  memo:=nullif(p_data->>'note','');
  update public.loop_worth_it_feedback set answered_at=now(),prompted_at=now(),worth_it=picked,note=memo where id=t.id;
  insert into public.reputation_events(user_id,event_type,source_key,category,points)
    values (p_uid,'interaction','worth-it:'||t.id::text,t.category,1)
    on conflict (user_id,event_type,source_key) do nothing;
  return jsonb_build_object('ok',true,'added',true);
end $$;

revoke all on function public.loop_worth_it_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.loop_worth_it_action(uuid,text,jsonb) to service_role;
