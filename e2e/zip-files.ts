import { crc32 } from "node:zlib";

const END_RECORD_BYTES = 22;
const ENTRY_COUNT_AT = 10;
const DIRECTORY_OFFSET_AT = 16;
const ENTRY_SIGNATURE = 0x02014b50;
const ENTRY_BYTES = 46;
const LOCAL_HEADER_BYTES = 30;
const STORED = 0;

// The files in one of the app's zips, which stores photos uncompressed and has no comment at its end.
export function zipFiles(zip: Buffer): Buffer[] {
  const end = zip.length - END_RECORD_BYTES;
  const count = zip.readUInt16LE(end + ENTRY_COUNT_AT);
  let at = zip.readUInt32LE(end + DIRECTORY_OFFSET_AT);
  return Array.from({ length: count }, () => {
    if (zip.readUInt32LE(at) !== ENTRY_SIGNATURE) throw new Error("The zip's directory is damaged");
    if (zip.readUInt16LE(at + 10) !== STORED) throw new Error("The zip holds a compressed file");
    const checksum = zip.readUInt32LE(at + 16);
    const size = zip.readUInt32LE(at + 24);
    const localAt = zip.readUInt32LE(at + 42);
    const dataAt = localAt + LOCAL_HEADER_BYTES + zip.readUInt16LE(localAt + 26) + zip.readUInt16LE(localAt + 28);
    at += ENTRY_BYTES + zip.readUInt16LE(at + 28) + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    const file = zip.subarray(dataAt, dataAt + size);
    if (crc32(file) !== checksum) throw new Error("A file in the zip doesn't match its checksum");
    return file;
  });
}
