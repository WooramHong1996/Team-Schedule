-- 조기출근 근무 추가 (2026-12-08): 근무 종류 주간 · 야간 · 조기
-- 조기출근은 따로 세는 근무. 같은 날 조기 + 주간을 둘 다 할 수 있음 (같은 날·같은 사람·같은 근무만 겹침 금지)

-- 1) 배정 표의 근무 종류 제한에 '조기' 추가
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.assignments'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%shift%'
  loop
    execute format('alter table public.assignments drop constraint %I', c);
  end loop;
end $$;
alter table public.assignments
  add constraint assignments_shift_check check (shift in ('주간', '야간', '조기'));

-- 2) 배정 저장 함수: '조기'도 받기 (시그니처는 그대로, 검사만 바꿈)
create or replace function public.set_assignments(
  p_dates date[], p_names text[], p_shift text, p_event text,
  p_overwrite boolean default false, p_night_hours numeric default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev bigint; v_ids bigint[]; v_missing text[]; v_conf jsonb; v_changed int := 0; n int;
begin
  if not private.is_admin() then raise exception '관리자만 배정을 바꿀 수 있어요.' using errcode = '42501'; end if;
  if p_shift not in ('주간', '야간', '조기') then raise exception '근무는 주간 · 야간 · 조기 중 하나예요.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('team_schedule_assign'));

  select id into v_ev from events where name = p_event;
  if v_ev is null then raise exception '행사를 찾지 못했어요: %', p_event using errcode = 'P0001'; end if;
  select coalesce(array_agg(id), '{}') into v_ids from members where name = any(p_names) and active;
  select coalesce(array_agg(x), '{}') into v_missing
    from unnest(p_names) x where not exists (select 1 from members m where m.name = x and m.active);

  select coalesce(jsonb_agg(jsonb_build_object('date', a.work_date, 'name', m.name, 'current', e.name) order by a.work_date, m.sort_order), '[]')
    into v_conf
    from assignments a join members m on m.id = a.member_id join events e on e.id = a.event_id
   where a.work_date = any(p_dates) and a.member_id = any(v_ids) and a.shift = p_shift and a.event_id <> v_ev;
  if jsonb_array_length(v_conf) > 0 and not p_overwrite then
    return jsonb_build_object('ok', false, 'conflicts', v_conf);
  end if;

  update assignments set event_id = v_ev, updated_by = auth.uid()
   where work_date = any(p_dates) and member_id = any(v_ids) and shift = p_shift and event_id <> v_ev;
  get diagnostics n = row_count; v_changed := v_changed + n;

  insert into assignments (work_date, member_id, shift, event_id)
  select d, mid, p_shift, v_ev from unnest(p_dates) d cross join unnest(v_ids) mid
  on conflict (work_date, member_id, shift) do nothing;
  get diagnostics n = row_count; v_changed := v_changed + n;

  if p_shift = '야간' and p_night_hours is not null then
    insert into night_plans (work_date, event_id, hours)
    select d, v_ev, p_night_hours from unnest(p_dates) d
    on conflict (work_date, event_id) do update set hours = excluded.hours;
  end if;
  return jsonb_build_object('ok', true, 'changed', v_changed, 'missing', to_jsonb(v_missing));
end $$;
revoke all on function public.set_assignments(date[], text[], text, text, boolean, numeric) from public, anon;
grant execute on function public.set_assignments(date[], text[], text, text, boolean, numeric) to authenticated;
