// Emojis that Loom stores in shared data (the phone uses them too) shown as Loom's own icons on the laptop.
// Anything not listed (an emoji you picked yourself) stays as it is.

/** Mood 1–5 (awful … great) */
export const MOOD_ICONS = ["emoticon-cry-outline", "emoticon-sad-outline", "emoticon-neutral-outline", "emoticon-happy-outline", "emoticon-excited-outline"];
export const moodIcon = (mood: number) => MOOD_ICONS[mood - 1] ?? null;

const MEALS: Record<string, string> = {
  "🍳": "egg-fried", "🍎": "food-apple-outline", "🍛": "rice", "☕": "coffee", "🍲": "pot-steam-outline", "🌙": "weather-night", "✍️": "pencil-outline", "✏️": "pencil-outline",
};
/** A logged meal's icon (the time-of-day emojis, manual entry, adjustment) as a Glyph value */
export const mealGlyph = (emoji: string) => (MEALS[emoji] ? `ui:${MEALS[emoji]}` : emoji);

const TIMES: Record<string, string> = { "☀️": "white-balance-sunny", "🌙": "weather-night", "☀️/🌙": "theme-light-dark", "💧": "water-outline" };
/** A skincare product's morning / night / both / as needed, as a Glyph value */
export const timeOfUseGlyph = (emoji: string) => (TIMES[emoji] ? `ui:${TIMES[emoji]}` : emoji);

const CONTAINERS: Record<string, string> = {
  LocalDrink: "cup-water", WaterDrop: "water-outline", LocalCafe: "glass-mug-variant", Coffee: "coffee-outline", EmojiFoodBeverage: "tea-outline", SportsBar: "glass-mug", WineBar: "glass-wine", Sanitizer: "shaker-outline",
};
/** A water container's icon key (shared with the phone) as a Glyph value */
export const containerGlyph = (key: string) => `ui:${CONTAINERS[key] ?? "cup-water"}`;
