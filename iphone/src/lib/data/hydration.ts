// Detailed hydration (Health): containers with a hydration factor, the log list and the daily goal.
// Port of HealthHydration.kt and TrackerRepository.editWaterLogs.
import { clock, stamp } from "../dates.svelte";
import { db } from "../api";
import { prefs } from "../prefs.svelte";
import { syncLinks } from "./links";
import { decodeList, list, uuid, versions } from "./live.svelte";
import { editRecord, getRecord, type DailyRecord } from "./records";

export interface WaterContainer {
  id: string;
  name: string;
  iconEmoji: string;
  volumeMl: number;
  hydrationFactor: number;
}
export interface WaterLog {
  id: string;
  containerName: string;
  emoji: string;
  amountMl: number;
  hydrationFactor: number;
  timestamp: number;
}

export const CONTAINER_ICONS: [string, string, string][] = [
  // key, emoji shown on the laptop, spoken name
  ["LocalDrink", "🥛", "Glass"],
  ["WaterDrop", "💧", "Bottle"],
  ["LocalCafe", "☕", "Mug"],
  ["Coffee", "☕", "Coffee"],
  ["EmojiFoodBeverage", "🍵", "Tea"],
  ["SportsBar", "🍺", "Beer glass"],
  ["WineBar", "🍷", "Wine glass"],
  ["Sanitizer", "🧴", "Shaker"],
];
export const iconOf = (key: string) => CONTAINER_ICONS.find((c) => c[0] === key)?.[1] ?? "🥛";

const DEFAULT_CONTAINERS: WaterContainer[] = [
  { id: "1", name: "Glass", iconEmoji: "LocalDrink", volumeMl: 250, hydrationFactor: 1 },
  { id: "2", name: "Shaker", iconEmoji: "LocalCafe", volumeMl: 600, hydrationFactor: 1 },
  { id: "3", name: "Bottle", iconEmoji: "WaterDrop", volumeMl: 1500, hydrationFactor: 1 },
];

export const containers = () => prefs.json<WaterContainer[]>("custom_water_containers", DEFAULT_CONTAINERS);
export const saveContainers = (list: WaterContainer[]) => prefs.setJson("custom_water_containers", list);
export const effectiveMl = (c: { volumeMl?: number; amountMl?: number; hydrationFactor: number }) =>
  Math.round((c.volumeMl ?? c.amountMl ?? 0) * c.hydrationFactor);

/** The size the big button logs: the chosen container by id, else the first one. */
export function selectedContainer(): WaterContainer | undefined {
  const all = containers();
  return all.find((c) => c.id === prefs.str("default_container_id")) ?? all[0];
}
export async function chooseContainer(c: WaterContainer) {
  await prefs.set("default_container_id", "string", c.id);
  await prefs.set("default_water_ml", "int", c.volumeMl);
}

const netMl = (logs: WaterLog[]) => Math.round(logs.reduce((a, l) => a + l.amountMl * l.hydrationFactor, 0));

/** Intake is recomputed from the logs; water added without a log entry (older versions) is kept. */
export async function editWaterLogs(transform: (logs: WaterLog[]) => WaterLog[], dateId = clock.today): Promise<DailyRecord> {
  const rec = await editRecord(dateId, (r) => {
    const before = decodeList<WaterLog>(r.waterLogsJson);
    const untracked = Math.max(0, r.waterIntakeMl - netMl(before));
    const after = transform(before);
    return { ...r, waterLogsJson: JSON.stringify(after), waterIntakeMl: untracked + netMl(after) };
  });
  await syncLinks(rec, ["water"], dateId);
  return rec;
}

export const logContainer = (c: WaterContainer, dateId = clock.today) =>
  editWaterLogs(
    (logs) => [
      ...logs,
      { id: uuid(), containerName: c.name, emoji: c.iconEmoji, amountMl: c.volumeMl, hydrationFactor: c.hydrationFactor, timestamp: stamp(dateId) },
    ],
    dateId,
  );
export const removeWaterLog = (id: string) => editWaterLogs((logs) => logs.filter((l) => l.id !== id));
/** Removes a day's last drink; water added without a log entry goes down by one `step`. */
export async function removeLastDrink(dateId: string, step: number) {
  const r = await getRecord(dateId);
  if (decodeList(r.waterLogsJson).length) return editWaterLogs((logs) => logs.slice(0, -1), dateId);
  const rec = await editRecord(dateId, (x) => ({ ...x, waterIntakeMl: Math.max(0, x.waterIntakeMl - step) }));
  await syncLinks(rec, ["water"], dateId);
  return rec;
}
export const restoreWaterLog = (log: WaterLog, dateId: string) => editWaterLogs((logs) => [...logs, log], dateId);

/** "−" on Home, Health or Calendar: takes the last drink off and says how to put it back (for Undo). */
export async function takeLastDrink(dateId: string, step: number): Promise<{ label: string; undo: () => Promise<unknown> }> {
  const last = decodeList<WaterLog>((await getRecord(dateId)).waterLogsJson).at(-1);
  await removeLastDrink(dateId, step);
  if (last) return { label: `Removed ${last.containerName}`, undo: () => restoreWaterLog(last, dateId) };
  return {
    label: `Removed ${step} ml`,
    undo: async () => {
      const rec = await editRecord(dateId, (x) => ({ ...x, waterIntakeMl: x.waterIntakeMl + step }));
      await syncLinks(rec, ["water"], dateId);
    },
  };
}

/** Profile weight × 35 ml, to the nearest 50 ml. */
export const autoWaterGoal = (weightKg: number) => Math.round((weightKg * 35) / 50) * 50;

/** Past days keep the goal they were judged against before it changes. */
export async function saveWaterGoal(goal: number, auto: boolean) {
  const old = prefs.int("water_daily_goal", 3000);
  const unstamped = (await list<DailyRecord>("daily_records")).filter((r) => r.waterGoalMl === 0 && r.dateId < clock.today);
  if (unstamped.length) {
    await db.upsertMany("daily_records", unstamped.map((r) => ({ ...r, waterGoalMl: old })));
    versions.bump("daily_records");
  }
  await prefs.set("water_daily_goal", "int", auto ? autoWaterGoal(prefs.int("bio_weight", 70)) : goal);
  await prefs.set("auto_water_goal", "bool", auto);
  // A habit linked to the water goal follows the new goal right away
  await syncLinks(await getRecord(clock.today), ["water"]);
}

/**
 * Whether the goal follows the weight: as saved, or (never chosen) only when the goal already matches
 * the weight formula, so opening the dialog and pressing Save never changes a goal set by hand.
 */
export function goalFollowsWeight(): boolean {
  if (prefs.str("auto_water_goal") !== "") return prefs.bool("auto_water_goal");
  return prefs.int("water_daily_goal", 3000) === autoWaterGoal(prefs.int("bio_weight", 70));
}
