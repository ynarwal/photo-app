# Photo notifications

A host can be told on their phone or computer when guests add photos, even with the browser minimised. They turn it on for each event and device from the event's Settings page.

To switch it on for the site, make a signing key and save it as a Worker secret. This does both without printing the key:

```
node -e 'crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign"]).then(k=>crypto.subtle.exportKey("jwk",k.privateKey)).then(k=>process.stdout.write(JSON.stringify(k)))' | npx wrangler secret put VAPID_PRIVATE_KEY
```

Keep the same key from then on. Browsers tie a device to the key it signed up with, so a new key stops notifications on every device. Deleting the secret hides the setting and stops all sending.

Every five minutes, a job counts each event's new guest photos since the device was last told, and sends one notification. A failed send is tried again on the next run. A device whose browser has dropped its subscription is deleted. The sender follows RFC 8291 (encryption) and RFC 8292 (signing), and only talks to the push services of Google, Apple, Mozilla and Microsoft.

On iPhone and iPad, notifications only work once the site is on the Home Screen.
