-- Reference and clearly labelled sample data. No users, prices or retailer claims.
insert into public.platforms (id, name, status) values
  ('tiktok','TikTok LIVE','active'), ('twitch','Twitch','active'), ('youtube','YouTube LIVE','active'), ('kick','Kick','active'),
  ('instagram','Instagram LIVE','active'), ('facebook','Facebook Live','active'), ('x','X Live','active'), ('linkedin','LinkedIn Live','active'),
  ('custom','Custom RTMP / SRT','destination'), ('trovo','Trovo','closed')
on conflict (id) do nothing;
insert into public.asset_categories (id, name) values
  ('webcam-frames','Webcam frames'), ('backgrounds','Stream backgrounds'), ('alert-boxes','Alert boxes'), ('panels','Stream panels'), ('screens','Starting, BRB and ending screens')
on conflict (id) do nothing;
insert into public.gear_listings (category, name, description, is_sample, published)
select 'Microphones', 'Sample microphone listing', 'Placeholder showing the listing layout. Not a real product.', true, true
where not exists (select 1 from public.gear_listings where name = 'Sample microphone listing');
