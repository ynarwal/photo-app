export type PhotoKind = "thumb" | "display" | "original";

export function findUploadedSample(env: Env, request: Request, photoId: string, kind: PhotoKind): Promise<R2Object | R2ObjectBody | null> {
  return env.PHOTOS.get(`demo/${photoId}/${kind}`, { onlyIf: request.headers });
}
