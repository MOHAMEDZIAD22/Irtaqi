# Rules for working on Irtaqi

Read `LESSONS.md` before any change.

## Rule 1: an update must NEVER delete or lose existing data

Teachers and parents rely on months of recitation history. No update may remove it.

### Database (Supabase)
- Changes are **additive only**: `create table`, `alter table ... add column`, `create index`, new policies or functions.
- Forbidden in any migration: `drop table`, `drop column`, `truncate`, `delete from` without a `where` that targets test rows, changing a column type in a way that can lose data, or `drop schema`.
- One allowed exception: a `check` constraint may be dropped and re-added **in the same migration** only to **widen** the allowed values (every existing row stays valid). migration_009 did this for attendance `excused`. Never use it to narrow values.
- To tighten security, **add** an `as restrictive` policy (it adds a condition on top of the existing ones). Do not drop or rewrite existing policies (see migration_012).
- Code (app or edge functions) never deletes rows on its own. Mark them instead (for example `revoked_at`). Only a delete the user taps and confirms may delete.
- To rename or reshape something: add the new column, copy the data into it, switch the app to the new column, and keep the old column until the owner says it can go.
- New columns get a default or allow null, so old rows stay valid.
- Before any migration, run `list_tables` and count rows. After it, count again: the numbers must not go down.
- Every migration is also added to `supabase/` in this repo, so the history is kept.

### Demo data on the phone (localStorage)
- The key `irtaqi.data.v1` is never cleared by code, except the "Delete all data" button the user taps and confirms.
- If the data shape changes, write a migration that reads the old shape and converts it. Never reset.

### App updates (service worker)
- `sw.js` may delete old **file caches** only. It must never touch localStorage or the database.

## Rule 2: before every push

Follow the checklist at the end of `LESSONS.md` (i18n check, version bump in `sw.js` and `index.html`, both languages, Arabic digits).
