# Sending photos straight to R2

Normally every photo passes through the Worker on its way to and from R2. With the `FEATURE_FLAG_PRESIGNED_URLS` flag on, the guest page sends and fetches photo files straight from R2 instead, using signed links that work for five minutes. This keeps big uploads out of the Worker's memory. The flag is off by default.

If R2 refuses a file or can't be reached, the page sends that photo, and every later one until it is reloaded, through the Worker.

## Turning it on

1. In the Cloudflare dashboard, create an R2 API token with "Object Read & Write" for the `photo-app-photos` bucket only. Keep its access key ID and secret access key.

2. Let the site's pages reach the bucket. Save this as `cors.json`, with the real site address. Setting it replaces any rules already there, which `npx wrangler r2 bucket cors list photo-app-photos` shows.

   ```json
   {
     "rules": [
       {
         "allowed": {
           "origins": ["https://photos.example.com"],
           "methods": ["GET", "PUT"],
           "headers": ["content-type", "if-none-match"]
         },
         "maxAgeSeconds": 3600
       }
     ]
   }
   ```

   ```
   npx wrangler r2 bucket cors set photo-app-photos --file cors.json
   ```

3. Store the settings. `R2_BUCKET_URL` is the "S3 API" address on the bucket's settings page, which ends in the bucket's name.

   ```
   npx wrangler secret put R2_BUCKET_URL
   npx wrangler secret put R2_ACCESS_KEY_ID
   npx wrangler secret put R2_SECRET_ACCESS_KEY
   ```

4. Turn the flag on by entering `on`:

   ```
   npx wrangler secret put FEATURE_FLAG_PRESIGNED_URLS
   ```

Then add a photo to a test event with the browser's Network tab open. Three `PUT` requests should go to `r2.cloudflarestorage.com` and answer 200. If they fail, the photo still arrives, and the console says it went through the server.

To turn it off, put any other value in `FEATURE_FLAG_PRESIGNED_URLS`. Pages that are already open go back to the Worker by themselves.

## What to know

- Anyone who gets hold of a signed link can use it until its five minutes are up. The Worker checks that the guest may see the photo before it makes one.
- The browser first asks for links, which adds a row to `pending_uploads`, and then tells the Worker it has finished. Only then does the photo exist for anyone. The Worker reads its size and hash from R2, so it trusts nothing the browser said. The nightly job deletes files that were never finished after a day. It also deletes the files of a deleted photo when storage was down at the time.
- Only saving and sharing a photo fetch the original straight from R2. Thumbnails, screen-sized copies and zoom stay on the Worker because the browser caches them for a year, and a new link each time would undo that. Plain download links stay because R2 doesn't document a way to set the file name on a signed link. The zip is built in the Worker.
