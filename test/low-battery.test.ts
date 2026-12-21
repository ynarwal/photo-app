import { expect, it } from "vitest";
import { LOW_BATTERY_MESSAGE, readBattery, shouldWarnLowBattery, warnIfBatteryLow } from "../src/features/event-page/client/_battery";

it("warns once for a big upload on a low battery, counting originals still to send", async () => {
  const warnings: string[] = [];
  const nav = { getBattery: async () => ({ level: 0.1, charging: false }) };
  await warnIfBatteryLow(nav, 21, (message) => warnings.push(message));
  await warnIfBatteryLow(nav, 20, (message) => warnings.push(message));
  expect(warnings).toEqual([LOW_BATTERY_MESSAGE]);
});

it("warns for more than 20 photos on a low battery that is not charging", () => {
  expect(shouldWarnLowBattery({ level: 0.14, charging: false }, 21)).toBe(true);
});

it("does not warn when charging, at 15% or more, with 20 photos or fewer, or without a battery", () => {
  expect(shouldWarnLowBattery({ level: 0.1, charging: true }, 50)).toBe(false);
  expect(shouldWarnLowBattery({ level: 0.15, charging: false }, 50)).toBe(false);
  expect(shouldWarnLowBattery({ level: 0.1, charging: false }, 20)).toBe(false);
  expect(shouldWarnLowBattery(null, 50)).toBe(false);
});

it("reads a stubbed battery and copes with a missing or failing API", async () => {
  const stub = { level: 0.1, charging: false };
  expect(await readBattery({ getBattery: async () => stub })).toBe(stub);
  expect(await readBattery({})).toBeNull();
  expect(await readBattery({ getBattery: async () => { throw new Error("denied"); } })).toBeNull();
});
