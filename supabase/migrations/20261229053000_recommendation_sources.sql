-- Optional data for an author's own recommendation. Existing posts stay unrated.
-- The existing community_posts RLS still controls which users can read or insert.
alter table public.community_posts
  add column if not exists rating_stars smallint,
  add column if not exists recommendation_key text;

alter table public.community_posts
  add constraint community_recommendation_source_format check (
    (rating_stars is null or rating_stars between 1 and 5)
    and ((rating_stars is null and recommendation_key is null)
        or topic in ('Recommendation', 'Local find'))
    and (recommendation_key is null or (
      char_length(recommendation_key) between 10 and 240
      and recommendation_key ~ '^(catalog:(movies|music):[^[:cntrl:]]+|place:[a-z]+:[A-Za-z0-9_.:-]+)$'
      and (recommendation_key not like 'catalog:%' or
           split_part(recommendation_key, ':', 2) = category)
    ))
  );

create index if not exists community_posts_exact_recommendation
  on public.community_posts (recommendation_key, created_at desc)
  where recommendation_key is not null;
