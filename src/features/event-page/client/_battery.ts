export const LOW_BATTERY_LEVEL = 0.15;
export const LOW_BATTERY_MIN_PHOTOS = 20;
export const LOW_BATTERY_MESSAGE = "Battery is low. Uploads will continue next time you open the event.";

export type BatteryLike = { level: number; charging: boolean };

export function shouldWarnLowBattery(battery: BatteryLike | null, photoCount: number): boolean {
  if (!battery) return false;
  const isLarge = photoCount > LOW_BATTERY_MIN_PHOTOS;
  const isLow = battery.level < LOW_BATTERY_LEVEL;
  return isLarge && isLow && !battery.charging;
}

type BatteryNavigator = { getBattery?: () => Promise<BatteryLike> };

// `photoCount` takes in originals still on their way, which drain the battery too.
export async function warnIfBatteryLow(nav: object, photoCount: number, warn: (message: string) => void): Promise<void> {
  if (shouldWarnLowBattery(await readBattery(nav), photoCount)) warn(LOW_BATTERY_MESSAGE);
}

export async function readBattery(nav: object): Promise<BatteryLike | null> {
  const { getBattery } = nav as BatteryNavigator;
  if (!getBattery) return null;
  try {
    return await getBattery.call(nav);
  } catch {
    return null;
  }
}
