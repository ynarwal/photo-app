declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    PHOTOS: R2Bucket;
    AI: Ai;
    RESEND_API_KEY: string;
    STRIPE_SECRET_KEY: string;
    STRIPE_WEBHOOK_SECRET?: string;
    VAPID_PRIVATE_KEY?: string;
    // Who may open /admin: emails with commas between them. With none, there is no /admin.
    ADMIN_EMAILS?: string;
    FEATURE_FLAG_AI?: string;
    FEATURE_FLAG_PHOTO_LOCATION?: string;
    FEATURE_FLAG_PRESIGNED_URLS?: string;
    R2_BUCKET_URL?: string;
    R2_ACCESS_KEY_ID?: string;
    R2_SECRET_ACCESS_KEY?: string;
  }
  interface GlobalProps {
    mainModule: typeof import("./index");
  }
}

interface Env extends Cloudflare.Env {}

declare module "*.woff2" {
  const bytes: ArrayBuffer;
  export default bytes;
}
declare module "*.png" {
  const bytes: ArrayBuffer;
  export default bytes;
}
declare module "*.txt" {
  const text: string;
  export default text;
}
