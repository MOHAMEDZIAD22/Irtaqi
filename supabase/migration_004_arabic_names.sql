-- Migration 004 (additive only): optional Arabic names, so an Arabic certificate
-- can be fully in Arabic. Empty for existing rows; nothing else changes.
alter table students add column name_ar text;
alter table halaqat add column name_ar text;
alter table schools add column name_ar text;
