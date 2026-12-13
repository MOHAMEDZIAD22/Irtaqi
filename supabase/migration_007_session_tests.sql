-- Migration 007 (additive only): a session can be a test (for example the weekly test).
-- Existing sessions become 'lesson'. parent_view() returns s.*, so parents see it too.
alter table sessions add column kind text not null default 'lesson' check (kind in ('lesson', 'test'));
alter table sessions add column test_title text;
