import { describe, expect, it } from "vitest";
import { zipStream, type ZipEntry } from "../src/core/zip";

const FLAGS = 0x0808;

function bodyOf(...chunks: number[][]): () => Promise<ReadableStream<Uint8Array>> {
  return async () =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
        controller.close();
      },
    });
}

async function build(entries: ZipEntry[]): Promise<Uint8Array> {
  return new Uint8Array(await new Response(zipStream(entries)).arrayBuffer());
}

const MARCH = Date.UTC(2026, 2, 5, 14, 7, 9);
const DOS_DATE = ((2026 - 1980) << 9) | (3 << 5) | 5;
const DOS_TIME = (14 << 11) | (7 << 5) | 4;

describe("zip format", () => {
  it("writes every header field of a stored, streamed zip", async () => {
    const zip = await build([
      { name: "a.txt", time: MARCH, open: bodyOf([1, 2], [3]) },
      { name: "skipped.txt", time: MARCH, open: async () => null },
      { name: "é.bin", time: MARCH, open: bodyOf([9, 9, 9, 9]) },
    ]);
    const v = new DataView(zip.buffer);
    const u16 = (p: number) => v.getUint16(p, true);
    const u32 = (p: number) => v.getUint32(p, true);

    const nameA = 5;
    const nameE = new TextEncoder().encode("é.bin").length;
    expect(zip.length).toBe(30 + nameA + 3 + 16 + (30 + nameE + 4 + 16) + (46 + nameA) + (46 + nameE) + 22);

    expect(u32(0)).toBe(0x04034b50);
    expect(u16(4)).toBe(20);
    expect(u16(6)).toBe(FLAGS);
    expect(u16(8)).toBe(0);
    expect(u16(10)).toBe(DOS_TIME);
    expect(u16(12)).toBe(DOS_DATE);
    expect(u32(14)).toBe(0);
    expect(u32(18)).toBe(0);
    expect(u32(22)).toBe(0);
    expect(u16(26)).toBe(nameA);
    expect(u16(28)).toBe(0);
    expect(new TextDecoder().decode(zip.subarray(30, 35))).toBe("a.txt");
    expect([...zip.subarray(35, 38)]).toEqual([1, 2, 3]);

    const crcA = 0x55bc801d;
    expect(u32(38)).toBe(0x08074b50);
    expect(u32(42)).toBe(crcA);
    expect(u32(46)).toBe(3);
    expect(u32(50)).toBe(3);

    const second = 30 + nameA + 3 + 16;
    expect(u32(second)).toBe(0x04034b50);
    expect(u16(second + 26)).toBe(nameE);
    expect(new TextDecoder().decode(zip.subarray(second + 30, second + 30 + nameE))).toBe("é.bin");

    const central = second + 30 + nameE + 4 + 16;
    expect(u32(central)).toBe(0x02014b50);
    expect(u16(central + 4)).toBe(20);
    expect(u16(central + 6)).toBe(20);
    expect(u16(central + 8)).toBe(FLAGS);
    expect(u16(central + 10)).toBe(0);
    expect(u16(central + 12)).toBe(DOS_TIME);
    expect(u16(central + 14)).toBe(DOS_DATE);
    expect(u32(central + 16)).toBe(crcA);
    expect(u32(central + 20)).toBe(3);
    expect(u32(central + 24)).toBe(3);
    expect(u16(central + 28)).toBe(nameA);
    expect(u16(central + 30)).toBe(0);
    expect(u16(central + 32)).toBe(0);
    expect(u32(central + 38)).toBe(0);
    expect(u32(central + 42)).toBe(0);

    const central2 = central + 46 + nameA;
    expect(u32(central2)).toBe(0x02014b50);
    expect(u32(central2 + 20)).toBe(4);
    expect(u32(central2 + 24)).toBe(4);
    expect(u16(central2 + 28)).toBe(nameE);
    expect(u32(central2 + 42)).toBe(second);
    expect(u32(central2 + 16)).toBe(u32(second + 30 + nameE + 4 + 4));

    const end = central2 + 46 + nameE;
    expect(u32(end)).toBe(0x06054b50);
    expect(u16(end + 4)).toBe(0);
    expect(u16(end + 6)).toBe(0);
    expect(u16(end + 8)).toBe(2);
    expect(u16(end + 10)).toBe(2);
    expect(u32(end + 12)).toBe(46 + nameA + 46 + nameE);
    expect(u32(end + 16)).toBe(central);
    expect(u16(end + 20)).toBe(0);
    expect(zip.length).toBe(end + 22);
  });

  it("clamps times before 1980 to the DOS epoch", async () => {
    const zip = await build([{ name: "old", time: 0, open: bodyOf([1]) }]);
    const v = new DataView(zip.buffer);
    expect(v.getUint16(10, true)).toBe(0);
    expect(v.getUint16(12, true)).toBe((0 << 9) | (1 << 5) | 1);
  });

  it("computes the standard CRC-32 over chunked bodies", async () => {
    const text = [...new TextEncoder().encode("123456789")];
    const zip = await build([{ name: "n", time: MARCH, open: bodyOf(text.slice(0, 4), text.slice(4)) }]);
    expect(new DataView(zip.buffer).getUint32(30 + 1 + 9 + 4, true)).toBe(0xcbf43926);
  });

  it("makes an empty archive when nothing opens", async () => {
    const zip = await build([]);
    expect(zip.length).toBe(22);
    expect(new DataView(zip.buffer).getUint16(8, true)).toBe(0);
  });
});
