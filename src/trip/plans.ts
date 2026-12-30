// The plans you keep, and adding to them from any page.
import { signal } from "@preact/signals";
import { kept, newId } from "../app/store";
import type { Spot } from "../app/types";
import type { Plan, Stop } from "./plan";
import { put } from "./ride";
export const plans = kept<Plan[]>("plans", []);
export const planOn = kept<string>("plan.on", "");
/** The day new stops go into. */
export const dayOn = signal<string>("");
export const thePlan = (): Plan | undefined => plans.value.find((p) => p.id === planOn.value) ?? plans.value[0];
export const setPlan = (p: Plan) => (plans.value = plans.value.map((x) => (x.id === p.id ? p : x)));
export function newPlan(name = plans.value.length ? `Plan ${plans.value.length + 1}` : "My plan"): Plan {
  const p: Plan = { id: newId(), name, at: Date.now(), days: [{ id: newId(), stops: [] }] };
  plans.value = [...plans.value, p]; planOn.value = p.id;
  return p;
}
export const stopOf = (s: Spot): Stop => ({ id: newId(), name: s.name, cat: s.cat, lat: s.lat, lon: s.lon, ...(s.town && s.cat === "town" ? { town: s.town } : {}) });
/** Add to the open day of the open plan; makes the first plan when there is none. */
export function addStop(s: Stop) {
  const p = thePlan() ?? newPlan(), i = Math.max(0, p.days.findIndex((d) => d.id === dayOn.value)), at = p.days.some((d) => d.id === dayOn.value) ? i : p.days.length - 1;
  setPlan({ ...p, days: p.days.map((d, k) => (k === at ? { ...d, stops: [...d.stops, s] } : d)) });
}
/** Onto the day with this date, at its time; makes the plan and the day when there is none. */
export function putOn(iso: string, s: Stop) { const p = thePlan() ?? newPlan("My trip"); setPlan(put(p, iso, s, newId())); }
export const addToPlan = (s: Spot) => addStop(stopOf(s));
