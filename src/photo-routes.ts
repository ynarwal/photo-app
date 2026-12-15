import { EVENT_PATH_PATTERN } from "./event-page";
import { notFound } from "./core/html";
import type { ZipFiles } from "./core/feature";
import { KNOWN_PHOTO_PATH_PATTERN, claimKnownPhoto, uploadPhoto } from "./photo-upload";
import { DOWNLOAD_PATH_PATTERN, PHOTO_FILE_PATH_PATTERN, ZIP_PATH_PATTERN, downloadAll, downloadByToken, photoFile } from "./photo-files";
import {
  ALBUMS_PATH_PATTERN,
  BULK_DELETE_PATH_PATTERN,
  COMMENTS_PATH_PATTERN,
  COMMENT_DELETE_PATH_PATTERN,
  COVER_PATH_PATTERN,
  DELETE_BY_PATH_PATTERN,
  LIKE_PATH_PATTERN,
  PHOTO_ALBUM_PATH_PATTERN,
  PHOTO_DELETE_PATH_PATTERN,
  PHOTO_REPORT_PATH_PATTERN,
  STAR_PATH_PATTERN,
  addComment,
  coverPhoto,
  deleteAllBy,
  deleteComment,
  deletePhoto,
  deleteSelectedPhotos,
  likePhoto,
  listComments,
  listLikers,
  manageAlbums,
  moveToAlbum,
  reportPhoto,
  starPhoto,
} from "./photo-actions";

export async function photoRoute(request: Request, env: Env, url: URL, zipFiles: ZipFiles[]): Promise<Response | null> {
  const path = url.pathname;
  const isWrite = request.method === "POST" || request.method === "DELETE";

  const bulkDeleteMatch = BULK_DELETE_PATH_PATTERN.exec(path);
  if (bulkDeleteMatch) return request.method === "POST" ? deleteSelectedPhotos(request, env, bulkDeleteMatch[1]!) : notFound();
  const deleteByMatch = DELETE_BY_PATH_PATTERN.exec(path);
  if (deleteByMatch) return request.method === "POST" ? deleteAllBy(request, env, deleteByMatch[1]!) : notFound();
  const deleteMatch = PHOTO_DELETE_PATH_PATTERN.exec(path);
  if (deleteMatch) {
    return request.method === "POST" ? deletePhoto(request, env, deleteMatch[1]!, deleteMatch[2]!) : notFound();
  }
  const albumsMatch = ALBUMS_PATH_PATTERN.exec(path);
  if (albumsMatch) return manageAlbums(request, env, albumsMatch[1]!, albumsMatch[2], albumsMatch[3]);
  const commentsMatch = COMMENTS_PATH_PATTERN.exec(path);
  if (commentsMatch) {
    const [, t, id] = commentsMatch;
    if (request.method === "GET") return listComments(request, env, t!, id!);
    return request.method === "POST" ? addComment(request, env, t!, id!) : notFound();
  }
  const commentDeleteMatch = COMMENT_DELETE_PATH_PATTERN.exec(path);
  if (commentDeleteMatch) {
    const [, t, id, cid] = commentDeleteMatch;
    return request.method === "POST" ? deleteComment(request, env, t!, id!, cid!) : notFound();
  }
  const starMatch = STAR_PATH_PATTERN.exec(path);
  if (starMatch) return isWrite ? starPhoto(request, env, starMatch[1]!, starMatch[2]!) : notFound();
  const coverMatch = COVER_PATH_PATTERN.exec(path);
  if (coverMatch) return request.method === "POST" ? coverPhoto(request, env, coverMatch[1]!, coverMatch[2]!) : notFound();
  const photoAlbumMatch = PHOTO_ALBUM_PATH_PATTERN.exec(path);
  if (photoAlbumMatch) return request.method === "POST" ? moveToAlbum(request, env, photoAlbumMatch[1]!, photoAlbumMatch[2]!) : notFound();
  const reportMatch = PHOTO_REPORT_PATH_PATTERN.exec(path);
  if (reportMatch) return request.method === "POST" ? reportPhoto(request, env, reportMatch[1]!, reportMatch[2]!) : notFound();
  const likeMatch = LIKE_PATH_PATTERN.exec(path);
  if (likeMatch) {
    const [, t, id] = likeMatch;
    if (request.method === "GET") return listLikers(request, env, t!, id!);
    return isWrite ? likePhoto(request, env, t!, id!) : notFound();
  }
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
