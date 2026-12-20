# Saving where photos were taken

On a paid event, the host can save where new photos were taken. The whole feature sits behind the `FEATURE_FLAG_PHOTO_LOCATION` flag, which is off by default. To turn it on, enter `on` when this asks for a value:

```
npx wrangler secret put FEATURE_FLAG_PHOTO_LOCATION
```

Hosts of paid events then see "Save photo locations" in their event's settings. It starts off for each event.

To turn the flag off, run the same command and enter `off`. The setting and the note to guests disappear, and new photos are saved without a location, even from a page that is already open. Locations already saved stay, and so does each event's choice, so turning the flag on again starts saving for events that had it on.
