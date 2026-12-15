import { EVENT_PATH_PATTERN } from "./event-page";
import { notFound } from "./core/html";
import type { ZipFiles } from "./core/feature";
import { KNOWN_PHOTO_PATH_PATTERN, claimKnownPhoto, uploadPhoto } from "./photo-upload";
import { DOWNLOAD_PATH_PATTERN, PHOTO_FILE_PATH_PATTERN, ZIP_PATH_PATTERN, downloadAll, downloadByToken, photoFile } from "./photo-files";

export async function photoRoute(request: Request, env: Env, url: URL, zipFiles: ZipFiles[]): Promise<Response | null> {
  const path = url.pathname;
  const knownMatch = KNOWN_PHOTO_PATH_PATTERN.exec(path);
  if (knownMatch) return request.method === "POST" ? claimKnownPhoto(request, env, knownMatch[1]!) : notFound();
  const zipMatch = ZIP_PATH_PATTERN.exec(path);
  if (zipMatch) return request.method === "GET" ? downloadAll(request, env, zipMatch[1]!, url.searchParams.get("ids"), zipFiles) : notFound();
  const downloadMatch = DOWNLOAD_PATH_PATTERN.exec(path);
  if (downloadMatch) return request.method === "GET" ? downloadByToken(env, downloadMatch[1]!) : notFound();
  const fileMatch = PHOTO_FILE_PATH_PATTERN.exec(path);
  if (fileMatch) {
    const download = url.searchParams.has("download");
    return request.method === "GET" ? photoFile(request, env, fileMatch[1]!, fileMatch[2]!, fileMatch[3]!, download) : notFound();
  }
  const uploadMatch = EVENT_PATH_PATTERN.exec(path);
  if (uploadMatch?.[2] === "/photos") return request.method === "POST" ? uploadPhoto(request, env, uploadMatch[1]!) : notFound();
  return null;
}
