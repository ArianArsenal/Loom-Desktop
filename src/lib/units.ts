// Settings ▸ Units: Metric (kg, cm) or Imperial (lb, ft/in). Everything is stored in kg and cm, as on the
// phone; only what's shown and typed changes.
import { laptop } from "./prefs.svelte";

export const imperial = () => laptop.str("units", "metric") === "imperial";
const LB = 2.2046226218;
const IN = 2.54;

/** Weight to show: "66.5 kg" or "146.6 lb" (one decimal, none when whole) */
export const weightUnit = () => (imperial() ? "lb" : "kg");
export const toWeight = (kg: number) => (imperial() ? kg * LB : kg);
export const fromWeight = (v: number) => (imperial() ? v / LB : v);
const one = (v: number) => (Math.round(v * 10) / 10).toString();
export const showWeight = (kg: number) => `${one(toWeight(kg))} ${weightUnit()}`;
export const weightText = (kg: number) => one(toWeight(kg));

/** Length to show (measurements): cm or in */
export const lengthUnit = () => (imperial() ? "in" : "cm");
export const toLength = (cm: number) => (imperial() ? cm / IN : cm);
export const fromLength = (v: number) => (imperial() ? v * IN : v);

/** Height: "175 cm" or "5 ft 9 in" */
export function showHeight(cm: number): string {
  if (!imperial()) return `${Math.round(cm)} cm`;
  const inches = Math.round(cm / IN);
  return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
}
/** Feet and inches typed (5, 9) to cm */
export const heightFromFtIn = (ft: number, inch: number) => (ft * 12 + inch) * IN;
export const ftInOf = (cm: number) => {
  const inches = Math.round(cm / IN);
  return { ft: Math.floor(inches / 12), inch: inches % 12 };
};
