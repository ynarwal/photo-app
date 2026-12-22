// What the browser hears about this device. No public key means notifications are switched off for the whole site.
export type NotificationStatus = { publicKey: string | null; isOn: boolean };
