"""Builds src-tauri/resources/foods_en.db: English foods from USDA FoodData Central's FNDDS
("Survey foods", public domain), in the same food_items shape as the Persian list (foods.db).

One row per serving: "100 g" for every food, plus up to 3 household servings ("1 cup", "1 slice"...)
with calories and macros scaled from the per-100 g values. Ids start at 1,000,000 so they never meet
the Persian list (1-7348) or your own foods.

  python scripts/foods_en.py <unzipped FoodData_Central_survey_food_csv_... folder>
"""

import csv
import os
import sqlite3
import sys

FIRST_ID = 1_000_000
# FNDDS lists nutrients by their old numbers: energy (kcal), protein, fat, carbohydrate
NUTRIENTS = {"208": "calories", "203": "protein", "204": "fats", "205": "carbs"}
SKIP_PORTIONS = ("cubic inch", "surface inch", "yields", "Quantity not specified")
MAX_PORTIONS = 3


def rows(folder: str, name: str):
    with open(os.path.join(folder, name), encoding="utf-8", newline="") as f:
        yield from csv.DictReader(f)


def main(folder: str, out: str) -> None:
    foods = {r["fdc_id"]: r["description"].strip() for r in rows(folder, "food.csv")}
    per100: dict[str, dict[str, float]] = {}
    for r in rows(folder, "food_nutrient.csv"):
        key = NUTRIENTS.get(r["nutrient_id"])
        if key and r["fdc_id"] in foods:
            per100.setdefault(r["fdc_id"], {})[key] = float(r["amount"] or 0)
    portions: dict[str, list[tuple[int, str, float]]] = {}
    for r in rows(folder, "food_portion.csv"):
        desc, grams = r["portion_description"].strip(), float(r["gram_weight"] or 0)
        if grams <= 0 or not desc or any(s in desc for s in SKIP_PORTIONS):
            continue
        portions.setdefault(r["fdc_id"], []).append((int(r["seq_num"] or 0), desc[:40], grams))

    if os.path.exists(out):
        os.remove(out)
    db = sqlite3.connect(out)
    db.execute(
        'CREATE TABLE "food_items" ("name" TEXT NOT NULL, "calories" REAL NOT NULL, "fats" REAL NOT NULL, '
        '"protein" REAL NOT NULL, "carbs" REAL NOT NULL, "id" INTEGER NOT NULL, "servingUnit" TEXT NOT NULL, '
        'isUserCreated INTEGER NOT NULL DEFAULT 0, PRIMARY KEY("id"))'
    )
    next_id = FIRST_ID
    for fdc, name in sorted(foods.items(), key=lambda x: x[1].lower()):
        n = per100.get(fdc)
        if not n or "calories" not in n:
            continue
        servings = [("100 g", 100.0)]
        seen = {"100 g"}
        for _, desc, grams in sorted(portions.get(fdc, [])):
            if desc not in seen and len(servings) <= MAX_PORTIONS:
                servings.append((desc, grams))
                seen.add(desc)
        for unit, grams in servings:
            k = grams / 100
            db.execute(
                "INSERT INTO food_items (name, calories, fats, protein, carbs, id, servingUnit, isUserCreated) VALUES (?,?,?,?,?,?,?,0)",
                (name, round(n["calories"] * k, 1), round(n.get("fats", 0) * k, 2), round(n.get("protein", 0) * k, 2),
                 round(n.get("carbs", 0) * k, 2), next_id, unit),
            )
            next_id += 1
    db.commit()
    db.execute("VACUUM")
    count = db.execute("SELECT count(*), count(DISTINCT name) FROM food_items").fetchone()
    db.close()
    print(f"{count[0]} rows, {count[1]} foods, {os.path.getsize(out) / 1e6:.2f} MB -> {out}")


if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    main(sys.argv[1], os.path.join(here, "..", "src-tauri", "resources", "foods_en.db"))
