alter table contact_submissions
  add column if not exists phone text default null;
