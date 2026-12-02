# The shop device works online only in v1

_Superseded by [0007](0007-offline-counter.md): the counter now works offline on one shop device._

The shop tablet needs an internet connection to take orders and payments; when it drops, the POS shows an offline banner, keeps what was typed on screen, and offers Retry. We rejected an offline queue that syncs later: it adds a large amount of work and conflict handling (two edits to one order, duplicate order numbers) for a shop that can fall back to a phone hotspot. Offline mode can be quoted as a later add-on.
