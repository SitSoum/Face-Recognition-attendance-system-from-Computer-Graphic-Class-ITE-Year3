-- Run once in the Supabase SQL editor (Project > SQL Editor > New query > Run).
-- Safe to run again: every statement checks before it changes anything.

-- The school's own student ID (for example "e20210123"), separate from the internal row id.
alter table public.students add column if not exists student_code text;

-- No two students may share a school ID; students without one are allowed.
create unique index if not exists students_student_code_key
  on public.students (student_code)
  where student_code is not null;

-- When the camera last saw the student during class; the app treats it as the check-out time.
alter table public.attendance add column if not exists check_out timestamptz;

-- Make the API see the new columns straight away.
notify pgrst, 'reload schema';
