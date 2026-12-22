// Whether an MP4 or MOV can start playing before it has all arrived: its index ("moov") comes before its pictures and sound ("mdat").

const HEADER_BYTES = 16;
const LONG_SIZE = 1;
const LONG_SIZE_BYTES = 16;

export async function isFastStart(file: Blob): Promise<boolean> {
  let at = 0;
  while (at + 8 <= file.size) {
    const header = new DataView(await file.slice(at, at + HEADER_BYTES).arrayBuffer());
    const name = String.fromCharCode(header.getUint8(4), header.getUint8(5), header.getUint8(6), header.getUint8(7));
    if (name === "moov") return true;
    if (name === "mdat") return false;
    const shortSize = header.getUint32(0);
    const size = shortSize === LONG_SIZE && header.byteLength >= LONG_SIZE_BYTES ? Number(header.getBigUint64(8)) : shortSize;
    if (size < 8) return false;
    at += size;
  }
  return false;
}
