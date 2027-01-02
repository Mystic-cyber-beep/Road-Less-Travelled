-- Nothing new goes in. What is there stays, can be brought to a new phone, and can be deleted by its owner.
update private.kept_settings set open = false;
select open from private.kept_settings;
