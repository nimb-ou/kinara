// Sunrise and sunset from the date and position alone (NOAA's short formula, good to a minute or two).
const rad = Math.PI / 180;
export function sun(date: Date, lat: number, lon: number): { rise: Date; set: Date } {
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()), n = Math.round(day / 86400_000 + 2440587.5 - 2451545 + 0.5);
  const js = n - lon / 360, M = (357.5291 + 0.98560028 * js) % 360, C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad), L = (M + C + 282.9372) % 360;
  const noon = 2451545 + js + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad), dec = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
  const w = Math.acos((Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec))) / rad, at = (j: number) => new Date((j - 2440587.5) * 86400_000);
  return { rise: at(noon - w / 360), set: at(noon + w / 360) };
}
export const clock = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
