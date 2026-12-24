# Photo notifications

A host can be told on their phone or computer when guests add photos, even with the browser minimised. They turn it on for each event and device from the event's Settings page. A guest can turn it on too, from the "Your name" sheet on the event page, once they have given their name.

To switch it on for the site, make a signing key and save it as a Worker secret. This does both without printing the key:

```
node -e 'crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign"]).then(k=>crypto.subtle.exportKey("jwk",k.privateKey)).then(k=>process.stdout.write(JSON.stringify(k)))' | npx wrangler secret put VAPID_PRIVATE_KEY
```

Keep the same key from then on. Browsers tie a device to the key it signed up with, so a new key stops notifications on every device. Deleting the secret hides the setting and stops all sending.

Every five minutes, a job counts each event's new guest photos since the device was last told, and sends one notification. Guests hear about photos others added that they may see, counting one from when it was approved if it had to wait. After a guest's first notification, the next comes at least an hour later. Each guest's device is saved with the link, password version and invite that let them in, and hears nothing while those no longer work. Opening the event again brings it up to date.

One run sends to at most 40 devices, hosts first, because Cloudflare's free plan allows 50 outside requests a run. That is 480 devices an hour across the whole site. The rest wait for the next run. A failed send is tried again on the next run that has room, after every device that didn't fail, so phones that always refuse can't hold up the others. A device whose browser has dropped its subscription is deleted. The sender follows RFC 8291 (encryption) and RFC 8292 (signing), and only talks to the push services of Google, Apple, Mozilla and Microsoft.

On iPhone and iPad, notifications only work once the site is on the Home Screen.
