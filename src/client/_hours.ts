// Moves 24 UTC hourly buckets to local hours. offsetMinutes is minutes east of UTC; half-hour zones round to the nearest hour.
export function shiftHours(utcHours: number[], offsetMinutes: number): number[] {
  const shift = Math.round(offsetMinutes / 60);
  const local = new Array<number>(24).fill(0);
  utcHours.forEach((n, utcHour) => {
    local[(((utcHour + shift) % 24) + 24) % 24] = n;
  });
  return local;
}
