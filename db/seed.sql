-- PostBoard starting data — the owner's real data from the Muse original:
-- 2 groups, 3 channels, 6 library videos (the actual video files ship in
-- client/public/library/). Rows are left unclaimed (user_id NULL); the first time
-- the owner signs in with Google (uzair.hasan035@gmail.com) they attach to
-- that account, exactly like the original. Every insert is guarded, so
-- re-running this file never duplicates or overwrites anything.

INSERT INTO groups (name)
SELECT 'Leonida Nights'
WHERE NOT EXISTS (SELECT 1 FROM groups WHERE name = 'Leonida Nights' AND user_id IS NULL);

INSERT INTO groups (name)
SELECT 'What Happens When'
WHERE NOT EXISTS (SELECT 1 FROM groups WHERE name = 'What Happens When' AND user_id IS NULL);

INSERT INTO channels (platform, handle, display_name, connected, group_id)
SELECT 'youtube', 'Leonida Nights', 'Leonida Nights', 1,
       (SELECT id FROM groups WHERE name = 'Leonida Nights' AND user_id IS NULL ORDER BY id LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM channels WHERE platform = 'youtube' AND handle = 'Leonida Nights' AND user_id IS NULL);

INSERT INTO channels (platform, handle, display_name, connected, connection_note, group_id)
SELECT 'youtube', 'What Happens When', 'What Happens When', 0,
       'This account has not been created yet, so there is nothing to connect. Create it on the platform first, then use Connect here and PostBoard will check it for real.',
       (SELECT id FROM groups WHERE name = 'What Happens When' AND user_id IS NULL ORDER BY id LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM channels WHERE platform = 'youtube' AND handle = 'What Happens When' AND user_id IS NULL);

INSERT INTO channels (platform, handle, display_name, connected, connection_note, group_id)
SELECT 'instagram', 'What Happens When', 'What Happens When', 0,
       'This account has not been created yet, so there is nothing to connect. Create it on the platform first, then use Connect here and PostBoard will check it for real.',
       (SELECT id FROM groups WHERE name = 'What Happens When' AND user_id IS NULL ORDER BY id LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM channels WHERE platform = 'instagram' AND handle = 'What Happens When' AND user_id IS NULL);

INSERT INTO library_items (title, source, duration_label, media_blob_key, media_mime, media_name)
SELECT 'What happens if you don''t sleep for 3 days?', 'Google Drive · What Happens When - Videos · 01', '0:40',
       '/library/01%20-%20What%20happens%20if%20you%20don%27t%20sleep%20for%203%20days.mp4', 'video/mp4',
       '01 - What happens if you don''t sleep for 3 days.mp4'
WHERE NOT EXISTS (SELECT 1 FROM library_items WHERE title = 'What happens if you don''t sleep for 3 days?' AND user_id IS NULL);

INSERT INTO library_items (title, source, duration_label, media_blob_key, media_mime, media_name)
SELECT 'What happens if you hold in a sneeze?', 'Google Drive · What Happens When - Videos · 02', '0:35',
       '/library/02%20-%20What%20happens%20if%20you%20hold%20in%20a%20sneeze.mp4', 'video/mp4',
       '02 - What happens if you hold in a sneeze.mp4'
WHERE NOT EXISTS (SELECT 1 FROM library_items WHERE title = 'What happens if you hold in a sneeze?' AND user_id IS NULL);

INSERT INTO library_items (title, source, duration_label, media_blob_key, media_mime, media_name)
SELECT 'What happens if you don''t drink water for 3 days?', 'Google Drive · What Happens When - Videos · 03', '0:40',
       '/library/03%20-%20What%20happens%20if%20you%20don%27t%20drink%20water%20for%203%20days.mp4', 'video/mp4',
       '03 - What happens if you don''t drink water for 3 days.mp4'
WHERE NOT EXISTS (SELECT 1 FROM library_items WHERE title = 'What happens if you don''t drink water for 3 days?' AND user_id IS NULL);

INSERT INTO library_items (title, source, duration_label, media_blob_key, media_mime, media_name)
SELECT 'What happens if the Moon disappeared?', 'Google Drive · What Happens When - Videos · 04', '0:39',
       '/library/04%20-%20What%20happens%20if%20the%20Moon%20disappeared.mp4', 'video/mp4',
       '04 - What happens if the Moon disappeared.mp4'
WHERE NOT EXISTS (SELECT 1 FROM library_items WHERE title = 'What happens if the Moon disappeared?' AND user_id IS NULL);

INSERT INTO library_items (title, source, duration_label, media_blob_key, media_mime, media_name)
SELECT 'What happens if you crack your knuckles every day?', 'Google Drive · What Happens When - Videos · 05', '0:34',
       '/library/05%20-%20What%20happens%20if%20you%20crack%20your%20knuckles%20every%20day.mp4', 'video/mp4',
       '05 - What happens if you crack your knuckles every day.mp4'
WHERE NOT EXISTS (SELECT 1 FROM library_items WHERE title = 'What happens if you crack your knuckles every day?' AND user_id IS NULL);

INSERT INTO library_items (title, source, duration_label, media_blob_key, media_mime, media_name)
SELECT 'What happens if all the bees disappeared?', 'Google Drive · What Happens When - Videos · 06', '0:40',
       '/library/06%20-%20What%20happens%20if%20all%20the%20bees%20disappeared.mp4', 'video/mp4',
       '06 - What happens if all the bees disappeared.mp4'
WHERE NOT EXISTS (SELECT 1 FROM library_items WHERE title = 'What happens if all the bees disappeared?' AND user_id IS NULL);
