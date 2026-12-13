-- Migration 009: no row is changed or removed.
-- 1) Attendance can also be 'excused' (absent with an excuse). Only the list of allowed
--    values is widened; every existing value stays valid.
alter table attendance drop constraint attendance_status_check;
alter table attendance add constraint attendance_status_check check (status in ('present', 'late', 'absent', 'excused'));
-- 2) parent_view() also returns the halaqa's teachers' names and parts (for the monthly
--    report header and columns). See the live function in the database for the full text.
