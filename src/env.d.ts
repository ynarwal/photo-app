declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    PHOTOS: R2Bucket;
    AI: Ai;
    RESEND_API_KEY: string;
    STRIPE_SECRET_KEY: string;
    STRIPE_WEBHOOK_SECRET?: string;
    FEATURE_FLAG_AI?: string;
    FEATURE_FLAG_PHOTO_LOCATION?: string;
    FEATURE_FLAG_PRESIGNED_URLS?: string;
    FEATURE_FLAG_SMALL_COPIES_FIRST?: string;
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
