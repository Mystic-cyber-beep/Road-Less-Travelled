-- The off switch, if live sharing is ever added beside the family's data. Everyone stops being visible at once.
begin;
update private.live_settings set enabled = false;
delete from private.live_positions;
commit;
