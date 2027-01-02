-- Lets people's walks, notes, photos and pins be put online. Only after Kara's yes (docs/BACKUP_SWITCH_ON.md).
update private.kept_settings set open = true;
select open from private.kept_settings;
