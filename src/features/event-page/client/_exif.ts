// Reads when and where a photo was taken from the EXIF block in the first bytes of a JPEG or HEIC file.

export const EXIF_READ_BYTES = 128 * 1024;

export type PhotoLocation = { latitude: number; longitude: number };
export type PhotoDetails = { takenAt: number | null; location: PhotoLocation | null };
type Tiff = { view: DataView; start: number; little: boolean };

const EXIF_IFD_TAG = 0x8769;
const DATE_TIME_ORIGINAL_TAG = 0x9003;
const OFFSET_TIME_ORIGINAL_TAG = 0x9011;
const GPS_IFD_TAG = 0x8825;
const LATITUDE_REF_TAG = 1;
const LATITUDE_TAG = 2;
const LONGITUDE_REF_TAG = 3;
const LONGITUDE_TAG = 4;
const ASCII_TYPE = 2;
const ASCII_INLINE_BYTES = 4;
const RATIONAL_TYPE = 5;
const RATIONAL_BYTES = 8;
const DEGREES_MINUTES_SECONDS = 3;
const DATE_PATTERN = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const OFFSET_PATTERN = /^([+-])(\d{2}):(\d{2})$/;
const EXIF_MARKER = [0x45, 0x78, 0x69, 0x66, 0, 0];
const LITTLE_TIFF = [0x49, 0x49, 0x2a, 0];
const BIG_TIFF = [0x4d, 0x4d, 0, 0x2a];

function indexOfBytes(bytes: Uint8Array, pattern: number[]): number {
  const last = bytes.length - pattern.length;
  for (let start = 0; start <= last; start++) {
    if (pattern.every((byte, i) => bytes[start + i] === byte)) return start;
  }
  return -1;
}

function readText(view: DataView, start: number, length: number): string {
  let text = "";
  for (let i = 0; i < length && start + i < view.byteLength; i++) {
    const code = view.getUint8(start + i);
    if (code === 0) break;
    text += String.fromCharCode(code);
  }
  return text;
}

// Returns the ASCII values of the wanted tags in one IFD, keyed by tag, plus the Exif IFD pointer.
function readIfd(view: DataView, tiff: number, ifd: number, little: boolean, wanted: number[]): { texts: Map<number, string>; exifIfd: number | null } {
  const texts = new Map<number, string>();
  let exifIfd: number | null = null;
  const entriesAt = tiff + ifd;
  if (entriesAt + 2 > view.byteLength) return { texts, exifIfd };
  const count = view.getUint16(entriesAt, little);
  for (let i = 0; i < count; i++) {
    const entry = entriesAt + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    const tag = view.getUint16(entry, little);
    if (tag === EXIF_IFD_TAG) exifIfd = view.getUint32(entry + 8, little);
    if (!wanted.includes(tag)) continue;
    if (view.getUint16(entry + 2, little) !== ASCII_TYPE) continue;
    const length = view.getUint32(entry + 4, little);
    const start = length <= 4 ? entry + 8 : tiff + view.getUint32(entry + 8, little);
    texts.set(tag, readText(view, start, length));
  }
  return { texts, exifIfd };
}

// Epoch milliseconds, or null when the file has no readable date.
// Without OffsetTimeOriginal the camera's clock time is taken as UTC, so every guest sees the time the camera showed.
export function readTakenAt(buffer: ArrayBuffer): number | null {
  const bytes = new Uint8Array(buffer);
  const marker = indexOfBytes(bytes, EXIF_MARKER);
  if (marker === -1) return null;
  const view = new DataView(buffer);
  const tiff = marker + EXIF_MARKER.length;
  if (tiff + 8 > view.byteLength) return null;
  const order = readText(view, tiff, 2);
  if (order !== "II" && order !== "MM") return null;
  const little = order === "II";

  const first = readIfd(view, tiff, view.getUint32(tiff + 4, little), little, []);
  if (first.exifIfd === null) return null;
  const { texts } = readIfd(view, tiff, first.exifIfd, little, [DATE_TIME_ORIGINAL_TAG, OFFSET_TIME_ORIGINAL_TAG]);

  const date = DATE_PATTERN.exec(texts.get(DATE_TIME_ORIGINAL_TAG) ?? "");
  if (!date) return null;
  const [year, month, day, hour, minute, second] = date.slice(1).map(Number) as [number, number, number, number, number, number];
  const clockTime = Date.UTC(year, month - 1, day, hour, minute, second);

  const offset = OFFSET_PATTERN.exec(texts.get(OFFSET_TIME_ORIGINAL_TAG) ?? "");
  if (!offset) return clockTime;
  const offsetMinutes = Number(offset[2]) * 60 + Number(offset[3]);
  return clockTime - (offset[1] === "-" ? -1 : 1) * offsetMinutes * 60_000;
}

// A HEIC also lists its Exif item by name before the block itself, so only a marker followed by a TIFF header counts.
function findTiff(buffer: ArrayBuffer): Tiff | null {
  const bytes = new Uint8Array(buffer);
  for (const header of [LITTLE_TIFF, BIG_TIFF]) {
    const marker = indexOfBytes(bytes, [...EXIF_MARKER, ...header]);
    if (marker !== -1) return { view: new DataView(buffer), start: marker + EXIF_MARKER.length, little: header === LITTLE_TIFF };
  }
  return null;
}

// Where each tag's 12-byte entry starts in one IFD.
function ifdEntries({ view, start, little }: Tiff, ifd: number): Map<number, number> {
  const entries = new Map<number, number>();
  const entriesAt = start + ifd;
  if (entriesAt + 2 > view.byteLength) return entries;
  const count = view.getUint16(entriesAt, little);
  for (let i = 0; i < count; i++) {
    const entry = entriesAt + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    entries.set(view.getUint16(entry, little), entry);
  }
  return entries;
}

function readDegrees({ view, start, little }: Tiff, entry: number): number | null {
  const isDegreesMinutesSeconds = view.getUint16(entry + 2, little) === RATIONAL_TYPE && view.getUint32(entry + 4, little) === DEGREES_MINUTES_SECONDS;
  if (!isDegreesMinutesSeconds) return null;
  const valuesAt = start + view.getUint32(entry + 8, little);
  if (valuesAt + DEGREES_MINUTES_SECONDS * RATIONAL_BYTES > view.byteLength) return null;
  const readRational = (index: number) => {
    const at = valuesAt + index * RATIONAL_BYTES;
    return view.getUint32(at, little) / view.getUint32(at + 4, little);
  };
  const degrees = readRational(0) + readRational(1) / 60 + readRational(2) / 3600;
  return Number.isFinite(degrees) ? degrees : null;
}

type Axis = { tag: number; refTag: number; positive: string; negative: string; max: number };
const LATITUDE: Axis = { tag: LATITUDE_TAG, refTag: LATITUDE_REF_TAG, positive: "N", negative: "S", max: 90 };
const LONGITUDE: Axis = { tag: LONGITUDE_TAG, refTag: LONGITUDE_REF_TAG, positive: "E", negative: "W", max: 180 };

function readCoordinate(tiff: Tiff, gps: Map<number, number>, axis: Axis): number | null {
  const entry = gps.get(axis.tag);
  const refEntry = gps.get(axis.refTag);
  if (entry === undefined || refEntry === undefined) return null;
  const refLength = tiff.view.getUint32(refEntry + 4, tiff.little);
  const isInlineText = tiff.view.getUint16(refEntry + 2, tiff.little) === ASCII_TYPE && refLength <= ASCII_INLINE_BYTES;
  if (!isInlineText) return null;
  const ref = readText(tiff.view, refEntry + 8, refLength);
  if (ref !== axis.positive && ref !== axis.negative) return null;
  const degrees = readDegrees(tiff, entry);
  if (degrees === null || degrees > axis.max) return null;
  return ref === axis.negative ? -degrees : degrees;
}

// Null when the file has no usable location. Cameras with no fix write 0, 0.
export function readLocation(buffer: ArrayBuffer): PhotoLocation | null {
  const tiff = findTiff(buffer);
  if (!tiff || tiff.start + 8 > buffer.byteLength) return null;
  const gpsEntry = ifdEntries(tiff, tiff.view.getUint32(tiff.start + 4, tiff.little)).get(GPS_IFD_TAG);
  if (gpsEntry === undefined) return null;
  const gps = ifdEntries(tiff, tiff.view.getUint32(gpsEntry + 8, tiff.little));
  const latitude = readCoordinate(tiff, gps, LATITUDE);
  const longitude = readCoordinate(tiff, gps, LONGITUDE);
  if (latitude === null || longitude === null) return null;
  const isUnset = latitude === 0 && longitude === 0;
  return isUnset ? null : { latitude, longitude };
}

export async function readPhotoDetails(file: Blob, sharesLocation: boolean): Promise<PhotoDetails> {
  try {
    const head = await file.slice(0, EXIF_READ_BYTES).arrayBuffer();
    return { takenAt: readTakenAt(head), location: sharesLocation ? readLocation(head) : null };
  } catch {
    return { takenAt: null, location: null };
  }
}
