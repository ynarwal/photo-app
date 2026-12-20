export function isPhotoLocationOn(env: Env): boolean {
  return env.FEATURE_FLAG_PHOTO_LOCATION === "on";
}
