/** Anywhere you can go: a listing, a guide entry, a station, a dropped pin. Its address in the app holds everything needed to find it again. */
export interface Spot { name: string; cat: string; lat: number; lon: number; phone?: string; web?: string; area?: string; hours?: string; text?: string; price?: string; good?: string[]; watch?: string[]; src?: string; /** town id in the guide */ town?: string; score?: number; band?: string; /** its position is only the middle of the town */ rough?: boolean; /** on Kerala Tourism's list of approved stays: class, valid until, address */ ok?: [string, string, string]; /** its number is a booking centre shared by many houses, not the house itself */ central?: boolean }
export const spotKey = (s: { lat: number; lon: number; name: string }) => `${s.lat.toFixed(5)},${s.lon.toFixed(5)}/${encodeURIComponent(s.name)}`;
export const spotPath = (s: { lat: number; lon: number; name: string }) => `place/${spotKey(s)}`;
/** Directions to it. */
export const toPath = (s: { lat: number; lon: number; name: string }, mode?: string) => `to/${spotKey(s)}${mode ? `?by=${mode}` : ""}`;
