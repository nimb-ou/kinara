// When the sun rises and sets, worked out on the phone (the usual NOAA formula, good to a minute or two at these latitudes).
const RAD = Math.PI / 180;
/** Sunrise and sunset in ms for the Indian day that holds `t`. */
export function sun(lat: number, lon: number, t: number) {
  const IST = 5.5 * 3600e3, day = Math.floor((t + IST) / 86400e3); // whole days since 1970, in India
  const noonUtc = day * 86400e3 + 43200e3 - (lon / 15) * 3600e3; // about local noon
  const c = (noonUtc / 86400e3 + 2440587.5 - 2451545) / 36525;
  const L = (280.46646 + c * 36000.76983) % 360, M = 357.52911 + c * 35999.05029;
  const C = Math.sin(M * RAD) * (1.914602 - 0.004817 * c) + Math.sin(2 * M * RAD) * 0.019993;
  const lam = L + C - 0.00569, eps = 23.4393 - 0.013 * c, dec = Math.asin(Math.sin(eps * RAD) * Math.sin(lam * RAD));
  const y = Math.tan((eps / 2) * RAD) ** 2, e = 0.016708634;
  const eq = (4 / RAD) * (y * Math.sin(2 * L * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L * RAD)); // minutes the sun runs ahead
  const h = Math.acos(Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(dec)) - Math.tan(lat * RAD) * Math.tan(dec)) / RAD;
  const noon = noonUtc - eq * 60e3;
  return { rise: noon - h * 4 * 60e3, set: noon + h * 4 * 60e3 };
}
/** What to say about the light for a trip on foot or by cycle, or "" when it is all in daylight. */
export function lightNote(lat: number, lon: number, leave: number, arrive: number, say: (ms: number) => string) {
  const a = sun(lat, lon, leave);
  if (leave < a.rise) return arrive < a.rise ? `All of this is in the dark. Sunrise is at ${say(a.rise)}.` : `You would start in the dark. Sunrise is at ${say(a.rise)}.`;
  if (leave >= a.set) return `It is dark now. The sun set at ${say(a.set)}.`;
  if (arrive > a.set) return `You would arrive after sunset, which is at ${say(a.set)}.`;
  return "";
}
