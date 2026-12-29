-- Ask is a distinct Question format. Older questions and ordinary replies are unchanged.
alter table public.community_posts add column ask_enabled boolean not null default false,
  add constraint loop_ask_requires_question check (not ask_enabled or topic='Question');

create table public.loop_ask_answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  recommendation_id uuid references public.community_posts(id) on delete cascade,
  catalog_key text check (catalog_key like 'catalog:movies:%' and char_length(catalog_key)<=240),
  catalog_title text check (char_length(catalog_title) between 1 and 140),
  note text not null default '' check (char_length(note)<=240),
  created_at timestamptz not null default now(),
  unique(question_id,user_id),
  check ((recommendation_id is not null and catalog_key is null and catalog_title is null) or
    (recommendation_id is null and catalog_key is not null and catalog_title is not null))
);
create table public.loop_ask_choices (
  question_id uuid primary key references public.community_posts(id) on delete cascade,
  answer_id uuid references public.loop_ask_answers(id) on delete set null,
  created_at timestamptz not null default now()
);
create index loop_ask_answer_rec_idx on public.loop_ask_answers(recommendation_id) where recommendation_id is not null;
create index loop_ask_choice_answer_idx on public.loop_ask_choices(answer_id) where answer_id is not null;
alter table public.loop_ask_answers enable row level security;
alter table public.loop_ask_choices enable row level security;
revoke all on public.loop_ask_answers, public.loop_ask_choices from public,anon,authenticated;
grant select,insert on public.loop_ask_answers, public.loop_ask_choices to service_role;

create function public.loop_ask_action(p_uid uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  q public.community_posts%rowtype;
  picked public.loop_ask_answers%rowtype;
  rec public.community_posts%rowtype;
  rec_id uuid;
  result jsonb;
begin
  if p_uid is null then return jsonb_build_object('ok',false); end if;
  if p_action='list' then
    with requested as (
      select distinct jsonb_array_elements_text(p_data->'ids')::uuid as id
    ), visible as (
      select p.id,p.category,p.user_id from requested r
      join public.community_posts p on p.id=r.id and p.ask_enabled
      join public.community_memberships m on m.user_id=p_uid and m.category=p.category
      where not exists (select 1 from public.loop_blocks b
        where (b.blocker_id=p_uid and b.blocked_id=p.user_id) or (b.blocker_id=p.user_id and b.blocked_id=p_uid))
    ), grouped as (
      select v.id,c.question_id is not null as chosen,case when a.rows @> jsonb_build_array(jsonb_build_object('id',c.answer_id)) then c.answer_id end as selected,
        coalesce(a.rows,'[]'::jsonb) as answers
      from visible v left join public.loop_ask_choices c on c.question_id=v.id
      left join lateral (
        select jsonb_agg(jsonb_build_object('id',d.id,'user_id',d.user_id,'note',d.note,
          'catalog_key',d.catalog_key,'catalog_title',d.catalog_title,
          'source',case when d.source_id is not null then jsonb_build_object(
            'id',d.source_id,'user_id',d.source_user,'author_name',d.author_name,'category',v.category,
            'topic',d.topic,'content',d.content,'recommendation_key',d.recommendation_key,'rating_stars',d.rating_stars) end))
          as rows from (
          select a.*,r.id as source_id,r.user_id as source_user,r.author_name,r.topic,r.content,r.recommendation_key,r.rating_stars
          from public.loop_ask_answers a left join public.community_posts r on r.id=a.recommendation_id
          where a.question_id=v.id and not exists (select 1 from public.loop_blocks b where
            (b.blocker_id=p_uid and b.blocked_id in (a.user_id,r.user_id)) or
            (b.blocked_id=p_uid and b.blocker_id in (a.user_id,r.user_id)))
          order by (a.id=c.answer_id) desc nulls last,a.created_at desc,a.id limit 30
        ) d
      ) a on true
    )
    select jsonb_build_object('ok',true,'questions',coalesce((select jsonb_agg(to_jsonb(grouped)) from grouped),'[]'::jsonb))
      into result;
    return result;
  end if;

  if p_action not in ('answer','choose') then return jsonb_build_object('ok',false); end if;
  select * into q from public.community_posts where id=(p_data->>'questionId')::uuid and ask_enabled for update;
  if not found or not exists (select 1 from public.community_memberships where user_id=p_uid and category=q.category) then
    return jsonb_build_object('ok',false);
  end if;
  if p_action='answer' then
    if p_uid=q.user_id or exists(select 1 from public.loop_ask_choices where question_id=q.id) or
      exists(select 1 from public.loop_blocks b where
        (b.blocker_id=p_uid and b.blocked_id=q.user_id) or (b.blocker_id=q.user_id and b.blocked_id=p_uid)) then
      return jsonb_build_object('ok',false);
    end if;
    rec_id:=(p_data->>'recommendationId')::uuid;
    if rec_id is not null then
      select * into rec from public.community_posts r where r.id=rec_id and r.category=q.category
        and r.topic in ('Recommendation','Local find') and not r.ask_enabled
        and not exists (select 1 from public.loop_blocks b where
          (b.blocker_id in (p_uid,q.user_id) and b.blocked_id=r.user_id) or
          (b.blocker_id=r.user_id and b.blocked_id in (p_uid,q.user_id)));
      if not found then return jsonb_build_object('ok',false); end if;
    elsif q.category<>'movies' or p_data->>'catalogKey' is null or p_data->>'catalogTitle' is null then
      return jsonb_build_object('ok',false);
    end if;
    insert into public.loop_ask_answers(question_id,user_id,recommendation_id,catalog_key,catalog_title,note)
      values (q.id,p_uid,rec_id,p_data->>'catalogKey',p_data->>'catalogTitle',coalesce(p_data->>'note',''))
      on conflict (question_id,user_id) do nothing returning * into picked;
    return jsonb_build_object('ok',found,'id',picked.id);
  end if;

  if q.user_id<>p_uid then return jsonb_build_object('ok',false); end if;
  select * into picked from public.loop_ask_answers where id=(p_data->>'answerId')::uuid and question_id=q.id and user_id<>p_uid;
  if not found or not exists (select 1 from public.community_memberships where user_id=picked.user_id and category=q.category)
    or exists (select 1 from public.loop_blocks b where
      (b.blocker_id=p_uid and b.blocked_id=picked.user_id) or (b.blocker_id=picked.user_id and b.blocked_id=p_uid)) then
    return jsonb_build_object('ok',false);
  end if;
  insert into public.loop_ask_choices(question_id,answer_id) values(q.id,picked.id) on conflict do nothing;
  if not found then
    return jsonb_build_object('ok',exists(select 1 from public.loop_ask_choices where question_id=q.id and answer_id=picked.id),'awarded',false);
  end if;
  insert into public.reputation_events(user_id,event_type,source_key,category,points)
    values(picked.user_id,'interaction','ask-picked:'||q.id::text,q.category,3)
    on conflict (user_id,event_type,source_key) do nothing;
  return jsonb_build_object('ok',true,'awarded',found);
end $$;
revoke all on function public.loop_ask_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.loop_ask_action(uuid,text,jsonb) to service_role;
