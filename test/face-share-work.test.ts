import { describe, expect, it } from "vitest";
import { shareWork, type Helper } from "../src/features/faces/client/_share-work";

const PHOTOS = ["a", "b", "c", "d", "e"];

describe("sharing photos between face workers", () => {
  it("checks every photo once, two at a time", async () => {
    const checked: string[] = [];
    let busy = 0;
    let mostBusy = 0;
    const help: Helper = async (id) => {
      mostBusy = Math.max(mostBusy, ++busy);
      await Promise.resolve();
      busy--;
      checked.push(id);
      return "checked";
    };
    expect(await shareWork(PHOTOS, [help, help])).toBe(0);
    expect(checked.sort()).toEqual(PHOTOS);
    expect(mostBusy).toBe(2);
  });

  it("gives a stopped worker's photo to the other one", async () => {
    const checked: string[] = [];
    const works: Helper = async (id) => {
      checked.push(id);
      return "checked";
    };
    const stops: Helper = async () => "stopped";
    expect(await shareWork(PHOTOS, [works, stops])).toBe(0);
    expect(checked.sort()).toEqual(PHOTOS);
  });

  it("says how many are left when every worker stops", async () => {
    let calls = 0;
    const stops: Helper = async () => {
      calls++;
      return "stopped";
    };
    expect(await shareWork(PHOTOS, [stops, stops])).toBe(5);
    expect(calls).toBe(2);
  });
});
