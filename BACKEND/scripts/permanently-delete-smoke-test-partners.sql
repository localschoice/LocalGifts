-- ============================================================
-- ONE-OFF DATA CLEANUP — NOT a schema migration, do not number/track this
-- alongside db/migrations/*.sql. Direct user request: permanently delete
-- the 113 [SMOKE TEST]-tagged partners that survived every earlier cleanup
-- pass because `audit_events`'s own immutability trigger (migration 122)
-- deliberately blocks ANY delete that would touch a row in that table —
-- by design, even for the service-role connection. This script briefly
-- disables that trigger, removes the test partners' own audit rows and
-- the partners themselves, then re-enables the trigger immediately.
--
-- Run this in the Supabase SQL editor (this session has no direct SQL
-- execution access — every prior migration in this project has always
-- been applied by the project owner directly, same here).
--
-- Safe for this specific data set: every id below is a real, confirmed
-- `[SMOKE TEST]`-tagged partner (queried live immediately before writing
-- this file — see the conversation this script came from for the exact
-- verification steps). This does NOT touch any other row in audit_events
-- — only rows whose partner_id is one of the 113 listed below.
-- ============================================================

BEGIN;

-- Step 1 — briefly lift the immutability guarantee, for this transaction only.
ALTER TABLE audit_events DISABLE TRIGGER audit_events_no_update;
ALTER TABLE audit_events DISABLE TRIGGER audit_events_no_delete;

-- Step 2 — the real cleanup.
DELETE FROM audit_events WHERE partner_id IN (
  '9c0afe11-7aba-4c50-8d1c-064ec6ac812b','df82fd7b-d1a4-46df-b0c3-913194e1e983','cab29b52-c79e-4050-be3f-5cddbc3bad5b',
  '7835404d-cffb-4bd7-a7c4-3839f4628a4d','86703ba9-c823-493c-b4c3-585a8d335ab0','b94792cf-af27-45c7-83cf-cdde0ae44dc4',
  '29648029-5935-4ed4-87de-4c3c0cfde387','dc18345d-48ad-45b1-bd3b-c02881d924e9','1b40c5bc-7137-418e-a41a-f6a97b5b65ae',
  '147c8160-9373-416a-9979-1cb455c51ce4','dcd4a6de-6ecd-4128-b5f9-e2485c5848e1','0d5dac5f-dd30-458e-89c7-db17df7f36ef',
  '5fca802a-4a58-454c-810e-79eac510163a','0fbe736c-dcb6-462d-85ab-eb0007b7c583','3c51fa12-318e-4c02-8663-9313b3fdd2d4',
  '0cb5756b-7e98-4108-820a-678a7c79e067','63617c5e-3e8b-4e87-8772-35ace587e2e5','5d84ff30-d9bc-4282-bba3-5d877734c612',
  '44e9561f-7d51-44b3-b350-eda9c81d1cb8','bb661854-5d57-4d27-a323-f7bddbedfd62','d78b8716-b1d6-4604-b028-6dad976af2f9',
  '5c22438c-68bf-4422-8285-731d29575862','446dfd8c-556b-4ffd-83fb-96364502979d','db1e72b9-de77-4e59-83e0-1273b8d4a943',
  'b54c2984-f6d5-4f78-bc83-5dc337ea7d75','2a941254-0360-4911-83a8-507e16bbd355','42a62ee0-d372-40e3-bbbf-41a41f784580',
  'ca9565a7-af44-4ca7-9f96-8d8bb333957e','8d7e17a7-8ea2-45fa-82f0-e1334bc95ca6','b91bbdb4-9733-4b7c-980d-13822068e6a1',
  'c775a335-2fa6-4684-b01d-8afa23442139','ba18e401-cba2-418a-9c8c-8a6fc779031a','e06a6d37-32da-49a4-be71-9725d8d468d7',
  '328a9fea-4b3f-49f9-a8fc-d9a8370097c4','5abad4ad-c966-4401-90f7-fb3f0fd084d5','76f10f68-70df-4df3-8e32-8238173cb496',
  'c96b643d-eafb-411d-80ba-326d40cd708d','394aa52f-c558-4bd0-8c98-9a08c79f7d90','647018c1-1d6a-476c-bb4c-f0fbf66429ac',
  '43658a06-47ac-418c-a049-764d6f46f438','65a13d53-9600-4724-9244-8466895fc1cd','a15bdaf3-6d66-4ec2-be9e-fb65f91d9f65',
  'ea555133-e5d6-4728-840c-503912f0082e','cfcf55d4-93b7-4f6a-b0a1-115993849bf8','197e3935-2ce3-45b7-96a9-64db9bc06040',
  '1e2e4d6e-2f42-40bd-86de-b91284352793','f58c3aca-5612-40bb-b6fc-8fda2375fb02','af5b507d-0f4e-4fc6-b7bc-fd8cd83c739c',
  '1fc21d1b-5181-4b51-88f6-587e95573568','f1ffaca6-a01e-43e8-87f2-d9910bf23dce','19b78499-cdf2-4dd7-9f19-9259f516e843',
  '97bf7881-711d-4309-a495-c7620f0083b0','45b51083-5008-438b-9815-8fedcf89e7bf','bc7742f8-1c3b-47b7-bcfa-e59e2bae65c2',
  '8772a164-c038-4990-93ff-e6a1e907708f','281c5737-6c60-4d2f-a3ff-0a9c9109d91b','bdf224e8-f24c-426c-8451-b15d6e7d652a',
  '61d9dae3-b46b-4384-a8e3-625be5f83bd4','7747b84f-d2ec-4208-a52c-adc154d47cd3','c74c9f38-caca-4873-9ad8-f64989ca74c4',
  'cdddbb1a-596c-4b1c-b3b9-724938091035','6571cfda-37f7-44c6-bd66-82bc74d2a9db','87f4863b-cc3c-44ee-86fe-81d9edaee971',
  '0ab88a03-dc02-4ea9-aded-f6a043e27965','fb826d48-0110-4ae0-91cf-cd7f13efff88','2ddc3ff1-ca6c-44d6-ad36-c64f76b09768',
  'f07ae9d7-6588-4660-b17a-1225282ac2fa','dc13549f-9ae9-4431-9465-73b308b8b07a','ac91bcf0-149d-4177-80dd-057c673e495a',
  '98b50cf3-4eb1-4139-9069-e3c17ffb7922','6271163c-c191-4e5f-bb88-4cb9ec12a825','ac3aff02-54c4-4ef4-a063-56ec4f177f04',
  'fd4735bb-efd4-48a6-8647-8eb100eb0e0f','634b903a-e614-4aef-b5cd-c859d5756321','82712998-b42b-4005-b5a7-44bf9c1a9b5e',
  '41752d4b-2bb8-4ac1-a48b-89f1b75a5c30','96be22cf-92df-4514-9605-9d85ee6e4cf7','2614cf29-9b40-41d7-b469-dbaa46ab72bf',
  '3b24540c-0ef5-4c85-874c-280f9848acc5','1a16fc7c-10e8-4d8a-98bf-8a90ff8a5547','504bf169-abe5-4e77-85cd-53b9dba2aa16',
  'fcfac123-5c8d-4caf-8a53-6cf3311656a9','ba1d730e-c33f-4065-9a9e-e00eb74220c3','ac44e5da-0dec-4122-8d5d-cff863d65189',
  'ce760ac8-0402-4db6-bd7a-3e94c36232f1','c9a29c1b-cc05-4f98-8e97-40e07fc08011','3f36c6a7-8fff-4332-ae67-5b88a976098b',
  '0e0e4804-218a-452f-9f27-f2d36202010c','7c5d6417-df64-48bd-9e2c-c4c89ef75ae6','47f98d90-dfcb-4584-810f-d26343568ad0',
  '64133f31-49e3-47b3-aa1a-e154b50d1725','7365e286-87bd-449f-9efc-b2c50c992134','d895d8bb-ce34-4d20-b3f2-c60d5db6eea9',
  'b85396e0-f67f-40ae-8bf0-1fec03f8ed69','0d93eba6-b5c8-45b4-9e2d-825973ab22d6','487ed076-dccb-4f53-9107-6f75d0baecc7',
  'ffc488fb-4dee-47e1-b1f2-6598177087dd','c8276944-a682-49af-b1bb-d9c3285e2009','508b3293-14bb-46f2-8ef1-71bbb6d81d3c',
  '844a56c9-00d9-42be-a4ca-72a39a30a111','69ee4cfc-cecc-4f48-acb2-90fc38259488','7c0620e7-da78-44bf-8082-0c8733080b1b',
  '198b5ace-d3b9-474d-8168-473d981a5f42','345b21ae-5baa-44c4-bb4c-dfcc47b8afcd','2b556d7b-a62f-4b7c-a300-c706460a5d3b',
  '9fba61cd-b917-4a1a-8aa6-8009b94a8439','10f48164-fe37-4ef0-9bd0-49c607a837ae','81bebc45-a51f-4c7d-a628-f568b492076b',
  '0dc4e02d-33a2-4b08-b3d1-d5e078d0526b','ed4206da-c003-45c4-b619-e6e0f7f555c8','b3481dd1-3634-4c98-92f7-2eef24234492',
  'b1e4166c-f38f-4d54-83b3-304e2d728c32',
  'fd98bb44-fbf6-4bad-946f-ea1d652df27b' -- the "orphaned" one, renamed earlier this session
);

DELETE FROM partners WHERE id IN (
  '9c0afe11-7aba-4c50-8d1c-064ec6ac812b','df82fd7b-d1a4-46df-b0c3-913194e1e983','cab29b52-c79e-4050-be3f-5cddbc3bad5b',
  '7835404d-cffb-4bd7-a7c4-3839f4628a4d','86703ba9-c823-493c-b4c3-585a8d335ab0','b94792cf-af27-45c7-83cf-cdde0ae44dc4',
  '29648029-5935-4ed4-87de-4c3c0cfde387','dc18345d-48ad-45b1-bd3b-c02881d924e9','1b40c5bc-7137-418e-a41a-f6a97b5b65ae',
  '147c8160-9373-416a-9979-1cb455c51ce4','dcd4a6de-6ecd-4128-b5f9-e2485c5848e1','0d5dac5f-dd30-458e-89c7-db17df7f36ef',
  '5fca802a-4a58-454c-810e-79eac510163a','0fbe736c-dcb6-462d-85ab-eb0007b7c583','3c51fa12-318e-4c02-8663-9313b3fdd2d4',
  '0cb5756b-7e98-4108-820a-678a7c79e067','63617c5e-3e8b-4e87-8772-35ace587e2e5','5d84ff30-d9bc-4282-bba3-5d877734c612',
  '44e9561f-7d51-44b3-b350-eda9c81d1cb8','bb661854-5d57-4d27-a323-f7bddbedfd62','d78b8716-b1d6-4604-b028-6dad976af2f9',
  '5c22438c-68bf-4422-8285-731d29575862','446dfd8c-556b-4ffd-83fb-96364502979d','db1e72b9-de77-4e59-83e0-1273b8d4a943',
  'b54c2984-f6d5-4f78-bc83-5dc337ea7d75','2a941254-0360-4911-83a8-507e16bbd355','42a62ee0-d372-40e3-bbbf-41a41f784580',
  'ca9565a7-af44-4ca7-9f96-8d8bb333957e','8d7e17a7-8ea2-45fa-82f0-e1334bc95ca6','b91bbdb4-9733-4b7c-980d-13822068e6a1',
  'c775a335-2fa6-4684-b01d-8afa23442139','ba18e401-cba2-418a-9c8c-8a6fc779031a','e06a6d37-32da-49a4-be71-9725d8d468d7',
  '328a9fea-4b3f-49f9-a8fc-d9a8370097c4','5abad4ad-c966-4401-90f7-fb3f0fd084d5','76f10f68-70df-4df3-8e32-8238173cb496',
  'c96b643d-eafb-411d-80ba-326d40cd708d','394aa52f-c558-4bd0-8c98-9a08c79f7d90','647018c1-1d6a-476c-bb4c-f0fbf66429ac',
  '43658a06-47ac-418c-a049-764d6f46f438','65a13d53-9600-4724-9244-8466895fc1cd','a15bdaf3-6d66-4ec2-be9e-fb65f91d9f65',
  'ea555133-e5d6-4728-840c-503912f0082e','cfcf55d4-93b7-4f6a-b0a1-115993849bf8','197e3935-2ce3-45b7-96a9-64db9bc06040',
  '1e2e4d6e-2f42-40bd-86de-b91284352793','f58c3aca-5612-40bb-b6fc-8fda2375fb02','af5b507d-0f4e-4fc6-b7bc-fd8cd83c739c',
  '1fc21d1b-5181-4b51-88f6-587e95573568','f1ffaca6-a01e-43e8-87f2-d9910bf23dce','19b78499-cdf2-4dd7-9f19-9259f516e843',
  '97bf7881-711d-4309-a495-c7620f0083b0','45b51083-5008-438b-9815-8fedcf89e7bf','bc7742f8-1c3b-47b7-bcfa-e59e2bae65c2',
  '8772a164-c038-4990-93ff-e6a1e907708f','281c5737-6c60-4d2f-a3ff-0a9c9109d91b','bdf224e8-f24c-426c-8451-b15d6e7d652a',
  '61d9dae3-b46b-4384-a8e3-625be5f83bd4','7747b84f-d2ec-4208-a52c-adc154d47cd3','c74c9f38-caca-4873-9ad8-f64989ca74c4',
  'cdddbb1a-596c-4b1c-b3b9-724938091035','6571cfda-37f7-44c6-bd66-82bc74d2a9db','87f4863b-cc3c-44ee-86fe-81d9edaee971',
  '0ab88a03-dc02-4ea9-aded-f6a043e27965','fb826d48-0110-4ae0-91cf-cd7f13efff88','2ddc3ff1-ca6c-44d6-ad36-c64f76b09768',
  'f07ae9d7-6588-4660-b17a-1225282ac2fa','dc13549f-9ae9-4431-9465-73b308b8b07a','ac91bcf0-149d-4177-80dd-057c673e495a',
  '98b50cf3-4eb1-4139-9069-e3c17ffb7922','6271163c-c191-4e5f-bb88-4cb9ec12a825','ac3aff02-54c4-4ef4-a063-56ec4f177f04',
  'fd4735bb-efd4-48a6-8647-8eb100eb0e0f','634b903a-e614-4aef-b5cd-c859d5756321','82712998-b42b-4005-b5a7-44bf9c1a9b5e',
  '41752d4b-2bb8-4ac1-a48b-89f1b75a5c30','96be22cf-92df-4514-9605-9d85ee6e4cf7','2614cf29-9b40-41d7-b469-dbaa46ab72bf',
  '3b24540c-0ef5-4c85-874c-280f9848acc5','1a16fc7c-10e8-4d8a-98bf-8a90ff8a5547','504bf169-abe5-4e77-85cd-53b9dba2aa16',
  'fcfac123-5c8d-4caf-8a53-6cf3311656a9','ba1d730e-c33f-4065-9a9e-e00eb74220c3','ac44e5da-0dec-4122-8d5d-cff863d65189',
  'ce760ac8-0402-4db6-bd7a-3e94c36232f1','c9a29c1b-cc05-4f98-8e97-40e07fc08011','3f36c6a7-8fff-4332-ae67-5b88a976098b',
  '0e0e4804-218a-452f-9f27-f2d36202010c','7c5d6417-df64-48bd-9e2c-c4c89ef75ae6','47f98d90-dfcb-4584-810f-d26343568ad0',
  '64133f31-49e3-47b3-aa1a-e154b50d1725','7365e286-87bd-449f-9efc-b2c50c992134','d895d8bb-ce34-4d20-b3f2-c60d5db6eea9',
  'b85396e0-f67f-40ae-8bf0-1fec03f8ed69','0d93eba6-b5c8-45b4-9e2d-825973ab22d6','487ed076-dccb-4f53-9107-6f75d0baecc7',
  'ffc488fb-4dee-47e1-b1f2-6598177087dd','c8276944-a682-49af-b1bb-d9c3285e2009','508b3293-14bb-46f2-8ef1-71bbb6d81d3c',
  '844a56c9-00d9-42be-a4ca-72a39a30a111','69ee4cfc-cecc-4f48-acb2-90fc38259488','7c0620e7-da78-44bf-8082-0c8733080b1b',
  '198b5ace-d3b9-474d-8168-473d981a5f42','345b21ae-5baa-44c4-bb4c-dfcc47b8afcd','2b556d7b-a62f-4b7c-a300-c706460a5d3b',
  '9fba61cd-b917-4a1a-8aa6-8009b94a8439','10f48164-fe37-4ef0-9bd0-49c607a837ae','81bebc45-a51f-4c7d-a628-f568b492076b',
  '0dc4e02d-33a2-4b08-b3d1-d5e078d0526b','ed4206da-c003-45c4-b619-e6e0f7f555c8','b3481dd1-3634-4c98-92f7-2eef24234492',
  'b1e4166c-f38f-4d54-83b3-304e2d728c32',
  'fd98bb44-fbf6-4bad-946f-ea1d652df27b'
);

-- Step 3 — restore the immutability guarantee immediately.
ALTER TABLE audit_events ENABLE TRIGGER audit_events_no_update;
ALTER TABLE audit_events ENABLE TRIGGER audit_events_no_delete;

COMMIT;

-- Verification (run separately after commit, or trust the row counts
-- Supabase's SQL editor prints per statement above):
--   SELECT count(*) FROM partners WHERE name ILIKE '%[SMOKE TEST%';  -- expect 0
--   SELECT tgenabled FROM pg_trigger WHERE tgname LIKE 'audit_events_no_%';  -- expect 'O' (enabled) for both
