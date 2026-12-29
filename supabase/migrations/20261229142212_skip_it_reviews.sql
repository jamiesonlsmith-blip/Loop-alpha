-- Skip it is a distinct firsthand review, never a positive recommendation or a star rating.
alter table public.community_posts add column skip_title text,
  drop constraint community_posts_topic_check,
  drop constraint community_recommendation_source_format,
  add constraint community_posts_topic_check
    check (topic in ('Recommendation','Local find','Question','Group','Event','General','Skip it')),
  add constraint community_recommendation_source_format check (
    (rating_stars is null or (rating_stars between 1 and 5 and topic in ('Recommendation','Local find')))
    and (recommendation_key is null or (
      topic in ('Recommendation','Local find','Skip it') and char_length(recommendation_key) between 10 and 240
      and recommendation_key ~ '^(catalog:(movies|music):[^[:cntrl:]]+|place:[a-z]+:[A-Za-z0-9_.:-]+)$'
      and (recommendation_key not like 'catalog:%' or split_part(recommendation_key, ':', 2)=category)
    ))
  ),
  add constraint community_posts_skip_reason_check check (
    (topic<>'Skip it' and skip_title is null) or
    (topic='Skip it' and recommendation_key is not null and skip_title is not null
      and char_length(btrim(skip_title)) between 1 and 140 and char_length(btrim(content)) between 10 and 240)
  );

create unique index community_posts_one_skip_per_pick
  on public.community_posts(category,recommendation_key,user_id) where topic='Skip it';
create index community_posts_skip_recent
  on public.community_posts(category,recommendation_key,created_at desc) where topic='Skip it';
create policy "skip_posts_shared_community" on public.community_posts as restrictive
  for select to authenticated using (
    topic<>'Skip it' or user_id=(select auth.uid()) or (
      exists (select 1 from public.community_memberships m where m.user_id=(select auth.uid()) and m.category=community_posts.category)
      and not exists (select 1 from public.loop_blocks b where b.blocker_id=(select auth.uid()) and b.blocked_id=community_posts.user_id)
    )
  );

-- Only the verified API caller can request evidence; this never returns global comments.
create function public.loop_skip_evidence(p_uid uuid,p_items jsonb)
returns table(category text,item_key text,peer_count integer,mine boolean,reason text,author_name text)
language sql stable security invoker set search_path='' as $$
  with targets as (
    select distinct x->>'category' as category,x->>'key' as item_key from jsonb_array_elements(p_items) x
  ), visible as (
    select p.category,p.recommendation_key as item_key,p.content,p.author_name,p.created_at,p.id,p.user_id=p_uid as is_mine
    from targets t join public.community_posts p on p.category=t.category and p.recommendation_key=t.item_key and p.topic='Skip it'
    where p_uid is not null and (p.user_id=p_uid or (
      exists (select 1 from public.community_memberships a where a.user_id=p_uid and a.category=t.category)
      and exists (select 1 from public.community_memberships b where b.user_id=p.user_id and b.category=t.category)
      and not exists (select 1 from public.loop_blocks b
        where (b.blocker_id=p_uid and b.blocked_id=p.user_id) or (b.blocked_id=p_uid and b.blocker_id=p.user_id))
    ))
  )
  select v.category,v.item_key,count(*) filter (where not is_mine)::integer,bool_or(is_mine),
    (array_agg(v.content order by is_mine desc,created_at desc,id))[1],
    (array_agg(v.author_name order by is_mine desc,created_at desc,id))[1]
  from visible v group by v.category,v.item_key;
$$;
revoke all on function public.loop_skip_evidence(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.loop_skip_evidence(uuid,jsonb) to service_role;
