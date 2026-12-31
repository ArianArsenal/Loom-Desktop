// The fields of one exercise being written (log dialog, routine builder): port of ExerciseForm.
import { fmtWeight, MAX_SETS, plan, planOf, whole, type PresetExercise, type SetLog } from "../data/workouts";

import { amount as anyAmount } from "../numbers";
import { fromWeight, toWeight } from "../units";
// Typed in the chosen unit (kg or lb), kept in kg
const kgOf = (v: number | null) => (v === null ? null : Math.round(fromWeight(v) * 100) / 100);
const shown = (kg: number) => fmtWeight(Math.round(toWeight(kg) * 10) / 10);

/** Heaviest weight one set can log (a typo like 99,999 kg would fake every medal) */
export const MAX_KG = 1000;
const amount = (t: string) => ((v) => (v !== null && v > MAX_KG ? null : v))(kgOf(anyAmount(t)));

export class ExerciseForm {
  name = $state("");
  timed = $state(false);
  sets = $state("3");
  reps = $state("10");
  seconds = $state("60");
  weight = $state("");
  varyWeight = $state(false);
  perSet = $state<string[]>([]);

  get setCount() {
    return whole(this.sets, 1, MAX_SETS);
  }
  get repsValue() {
    return whole(this.reps, 1, 1000);
  }
  get secondsValue() {
    return whole(this.seconds, 1, 36_000);
  }
  get weightValue() {
    return amount(this.weight);
  }
  get perSetValues() {
    return Array.from({ length: this.setCount ?? 0 }, (_, i) => amount(this.perSet[i] ?? ""));
  }
  get isValid() {
    if (!this.name.trim() || this.setCount === null) return false;
    if (this.timed) return this.secondsValue !== null;
    return this.repsValue !== null && (this.varyWeight ? this.perSetValues.every((v) => v !== null) : this.weightValue !== null);
  }

  toSets(): SetLog[] {
    return plan(
      this.setCount ?? 0, this.repsValue ?? 0, this.weightValue ?? 0,
      this.varyWeight ? this.perSetValues.map((v) => v ?? 0) : [], this.timed, this.secondsValue ?? 0,
    );
  }

  toPreset(): PresetExercise {
    return {
      name: this.name.trim(),
      sets: this.setCount ?? 0,
      reps: this.timed ? 0 : this.repsValue ?? 0,
      weight: this.timed || this.varyWeight ? 0 : this.weightValue ?? 0,
      weightListJson: !this.timed && this.varyWeight ? JSON.stringify(this.perSetValues.map((v) => v ?? 0)) : "[]",
      isTimeBased: this.timed,
      durationInSeconds: this.timed ? this.secondsValue ?? 0 : 0,
    };
  }

  /** Pre-fills from a session's sets (e.g. last time). */
  fill(sets: SetLog[], timed: boolean) {
    this.timed = timed;
    this.sets = String(Math.max(1, sets.length));
    const first = sets[0];
    if (first) {
      if (first.reps > 0) this.reps = String(first.reps);
      if (first.seconds > 0) this.seconds = String(first.seconds);
    }
    const weights = sets.map((s) => s.weight);
    this.varyWeight = new Set(weights).size > 1;
    this.weight = weights[0] > 0 ? shown(weights[0]) : "";
    this.perSet = weights.map(shown);
  }

  reset() {
    this.name = "";
    this.timed = false;
    this.sets = "3";
    this.reps = "10";
    this.seconds = "60";
    this.weight = "";
    this.varyWeight = false;
    this.perSet = [];
  }

  static from(p: PresetExercise) {
    const f = new ExerciseForm();
    f.name = p.name;
    f.fill(planOf(p), p.isTimeBased);
    return f;
  }
}
