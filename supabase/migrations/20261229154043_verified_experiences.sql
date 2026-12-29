-- Private review queue. Only the same-origin service reads/writes proofs.
-- Media lives with its post, so there are no orphaned storage URLs.
create table public.visit_proofs (
  post_id uuid primary key references public.community_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('photo','receipt')),
  evidence bytea check (octet_length(evidence) between 100 and 409600),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  state text not null default 'pending' check (state in ('pending','approved','rejected','expired')),
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  reviewer_id uuid references auth.users(id) on delete set null,
  check ((state='pending' and evidence is not null and decided_at is null)
    or (state<>'pending' and evidence is null and decided_at is not null)),
  check (reviewer_id is null or reviewer_id <> user_id)
);
alter table public.visit_proofs enable row level security;
revoke all on public.visit_proofs from public, anon, authenticated;
grant select,insert,update,delete on public.visit_proofs to service_role;
create index visit_proofs_owner_state_idx on public.visit_proofs(user_id,state);
create index visit_proofs_pending_idx on public.visit_proofs(submitted_at,post_id) where state='pending';
create index visit_proofs_reviewer_idx on public.visit_proofs(reviewer_id) where reviewer_id is not null;

create function public.submit_visit_proof(p_post uuid,p_actor uuid,p_kind text,p_evidence bytea,p_fingerprint text)
returns text language plpgsql security invoker set search_path='' as $$
declare v_post public.community_posts;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text, 342));
  select * into v_post from public.community_posts where id=p_post and user_id=p_actor for key share;
  if not found or v_post.topic not in ('Recommendation','Local find','Review') then return 'not_found'; end if;
  if exists(select 1 from public.visit_proofs where post_id=p_post) then return 'exists'; end if;
  if (select count(*) from public.visit_proofs where user_id=p_actor and state='pending')>=3 then return 'limit'; end if;
  if exists(select 1 from public.visit_proofs where user_id=p_actor and fingerprint=p_fingerprint
    and state in ('pending','approved')) then return 'duplicate'; end if;
  insert into public.visit_proofs(post_id,user_id,kind,evidence,fingerprint)
    values(p_post,p_actor,p_kind,p_evidence,p_fingerprint);
  return 'pending';
end;
$$;
revoke all on function public.submit_visit_proof(uuid,uuid,text,bytea,text) from public,anon,authenticated;
grant execute on function public.submit_visit_proof(uuid,uuid,text,bytea,text) to service_role;

create function public.decide_visit_proof(p_post uuid,p_reviewer uuid,p_approve boolean)
returns text language plpgsql security invoker set search_path='' as $$
declare proof public.visit_proofs; v_category text;
begin
  select category into v_category from public.community_posts where id=p_post
    and topic in ('Recommendation','Local find','Review') for key share;
  if not found then return 'not_found'; end if;
  select * into proof from public.visit_proofs where post_id=p_post for update;
  if not found or proof.user_id=p_reviewer or p_reviewer is null then return 'not_found'; end if;
  if proof.state<>'pending' then return 'already_decided'; end if;
  if proof.submitted_at < now()-interval '14 days' then return 'expired'; end if;
  update public.visit_proofs set state=case when p_approve then 'approved' else 'rejected' end,
    evidence=null, reviewer_id=p_reviewer, decided_at=now() where post_id=p_post;
  if p_approve then
    insert into public.reputation_events(user_id,event_type,source_key,category,points)
      values(proof.user_id,'review','verified-visit:'||proof.fingerprint,v_category,3)
      on conflict(user_id,event_type,source_key) do nothing;
  end if;
  return case when p_approve then 'approved' else 'rejected' end;
end;
$$;
revoke all on function public.decide_visit_proof(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.decide_visit_proof(uuid,uuid,boolean) to service_role;

create function public.expire_visit_proofs()
returns integer language plpgsql security invoker set search_path='' as $$
declare affected integer;
begin
  update public.visit_proofs set state='expired', evidence=null, decided_at=now()
    where state='pending' and submitted_at < now()-interval '14 days';
  get diagnostics affected = row_count;
  return affected;
end;
$$;
revoke all on function public.expire_visit_proofs() from public,anon,authenticated;
grant execute on function public.expire_visit_proofs() to service_role;
