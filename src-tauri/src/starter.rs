//! Starter data, as the phone app has it (TrackerRepository.prepopulate…IfEmpty): the exercise library,
//! task sections, diary tags and skincare products. Each list is filled only while it's empty: on first
//! start, after an import and after erasing everything. Newer built-in exercises are added once per
//! library version, so exercises the user deleted don't come back.

use crate::db;
use rusqlite::Connection;

/// The phone's `ExerciseCategory.LIBRARY_VERSION`: bump with [BUILT_IN_EXERCISES].
pub const LIBRARY_VERSION: i64 = 2;

/// The phone's `ExerciseCategory.BUILT_IN` (name, body part), in the same order.
pub const BUILT_IN_EXERCISES: &[(&str, &str)] = &[
    ("Bench Press", "Chest"),
    ("Incline Bench Press", "Chest"),
    ("Decline Bench Press", "Chest"),
    ("Push-ups", "Chest"),
    ("Dumbbell Flyes", "Chest"),
    ("Squat", "Legs"),
    ("Front Squat", "Legs"),
    ("Leg Press", "Legs"),
    ("Lunges", "Legs"),
    ("Calf Raises", "Legs"),
    ("Leg Extensions", "Legs"),
    ("Leg Curls", "Legs"),
    ("Deadlift", "Back"),
    ("Romanian Deadlift", "Legs"),
    ("Pull-ups", "Back"),
    ("Lat Pulldown", "Back"),
    ("Barbell Row", "Back"),
    ("Seated Cable Row", "Back"),
    ("Overhead Press", "Shoulders"),
    ("Lateral Raises", "Shoulders"),
    ("Front Raises", "Shoulders"),
    ("Face Pulls", "Shoulders"),
    ("Dumbbell Curls", "Arms"),
    ("Hammer Curls", "Arms"),
    ("Preacher Curls", "Arms"),
    ("Tricep Pushdown", "Arms"),
    ("Skull Crushers", "Arms"),
    ("Overhead Tricep Extension", "Arms"),
    ("Crunches", "Core"),
    ("Plank", "Core"),
    ("Russian Twists", "Core"),
    ("Leg Raises", "Core"),
    ("Incline Dumbbell Press", "Chest"),
    ("Dumbbell Bench Press", "Chest"),
    ("Machine Chest Press", "Chest"),
    ("Cable Crossover", "Chest"),
    ("Pec Deck", "Chest"),
    ("Chest Dips", "Chest"),
    ("T-Bar Row", "Back"),
    ("Dumbbell Row", "Back"),
    ("Chin-ups", "Back"),
    ("Straight-Arm Pulldown", "Back"),
    ("Rack Pull", "Back"),
    ("Back Extension", "Back"),
    ("Inverted Row", "Back"),
    ("Dumbbell Shoulder Press", "Shoulders"),
    ("Arnold Press", "Shoulders"),
    ("Rear Delt Fly", "Shoulders"),
    ("Cable Lateral Raise", "Shoulders"),
    ("Upright Row", "Shoulders"),
    ("Shrugs", "Shoulders"),
    ("Barbell Curl", "Arms"),
    ("Cable Curl", "Arms"),
    ("Concentration Curl", "Arms"),
    ("Incline Dumbbell Curl", "Arms"),
    ("Close-Grip Bench Press", "Arms"),
    ("Tricep Dips", "Arms"),
    ("Tricep Kickback", "Arms"),
    ("Rope Pushdown", "Arms"),
    ("Wrist Curls", "Arms"),
    ("Hip Thrust", "Legs"),
    ("Bulgarian Split Squat", "Legs"),
    ("Hack Squat", "Legs"),
    ("Goblet Squat", "Legs"),
    ("Step-ups", "Legs"),
    ("Glute Bridge", "Legs"),
    ("Seated Calf Raise", "Legs"),
    ("Hip Abduction", "Legs"),
    ("Hip Adduction", "Legs"),
    ("Sumo Deadlift", "Legs"),
    ("Walking Lunges", "Legs"),
    ("Wall Sit", "Legs"),
    ("Hanging Leg Raise", "Core"),
    ("Bicycle Crunch", "Core"),
    ("Ab Wheel Rollout", "Core"),
    ("Side Plank", "Core"),
    ("Mountain Climbers", "Core"),
    ("Dead Bug", "Core"),
    ("Cable Crunch", "Core"),
    ("Sit-ups", "Core"),
    ("Running", "Cardio"),
    ("Treadmill", "Cardio"),
    ("Cycling", "Cardio"),
    ("Rowing Machine", "Cardio"),
    ("Elliptical", "Cardio"),
    ("Jump Rope", "Cardio"),
    ("Stair Climber", "Cardio"),
    ("Walking", "Cardio"),
    ("Swimming", "Cardio"),
    ("HIIT", "Cardio"),
    ("Burpees", "Cardio"),
    ("Jumping Jacks", "Cardio"),
    ("Kettlebell Swing", "Other"),
    ("Farmer's Walk", "Other"),
    ("Clean and Press", "Other"),
    ("Thrusters", "Other"),
    ("Battle Ropes", "Other"),
    ("Stretching", "Other"),
    ("Yoga", "Other"),
];

// Everyday starters anyone can use (the phone's were one person's: University, Code, Gym…)
const TASK_SECTIONS: &[&str] = &["General", "Work", "Study", "Health & Fitness"];
const NOTE_TAGS: &[(&str, &str)] = &[("Personal", "#4CAF50"), ("Work", "#2196F3"), ("Study", "#9C27B0"), ("Health", "#F44336")];
const SKINCARE_PRODUCTS: &[&str] =
    &["Cleanser", "Vitamin C", "Hyaluronic Acid", "Niacinamide", "Salicylic Acid", "Moisturizer", "Sunscreen", "Retinol", "Toner", "Eye Cream"];

fn empty(conn: &Connection, table: &str) -> Result<bool, String> {
    conn.query_row(&format!("SELECT NOT EXISTS (SELECT 1 FROM `{table}`)"), [], |r| r.get(0)).map_err(db::e)
}

/// Fills each starter list that's empty, and adds built-in exercises from a newer library once.
pub fn seed(conn: &mut Connection) -> Result<(), String> {
    let tx = conn.transaction().map_err(db::e)?;
    if empty(&tx, "exercise_templates")? {
        let mut ins = tx.prepare("INSERT INTO exercise_templates (name, category) VALUES (?1, ?2)").map_err(db::e)?;
        for (name, category) in BUILT_IN_EXERCISES {
            ins.execute([name, category]).map_err(db::e)?;
        }
    }
    if empty(&tx, "task_sections")? {
        for (i, name) in TASK_SECTIONS.iter().enumerate() {
            tx.execute("INSERT INTO task_sections (name, orderIndex) VALUES (?1, ?2)", rusqlite::params![name, i as i64]).map_err(db::e)?;
        }
    }
    if empty(&tx, "note_tags")? {
        for (name, color) in NOTE_TAGS {
            tx.execute("INSERT INTO note_tags (name, colorHex) VALUES (?1, ?2)", [name, color]).map_err(db::e)?;
        }
    }
    if empty(&tx, "skincare_products")? {
        for name in SKINCARE_PRODUCTS {
            tx.execute(
                "INSERT INTO skincare_products (name, brand, details, timeOfUseEmoji, frequency) VALUES (?1, '', '', '☀️/🌙', 'Daily')",
                [name],
            )
            .map_err(db::e)?;
        }
    }
    // Once per library version: built-in exercises the list doesn't have yet (any case)
    let version: i64 = tx
        .query_row("SELECT value FROM prefs WHERE store = 'prefs' AND key = 'exercise_library_version'", [], |r| r.get::<_, String>(0))
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    if version < LIBRARY_VERSION {
        let have: std::collections::HashSet<String> = {
            let mut st = tx.prepare("SELECT lower(name) FROM exercise_templates").map_err(db::e)?;
            let rows = st.query_map([], |r| r.get::<_, String>(0)).map_err(db::e)?;
            rows.collect::<Result<_, _>>().map_err(db::e)?
        };
        for (name, category) in BUILT_IN_EXERCISES {
            if !have.contains(&name.to_lowercase()) {
                tx.execute("INSERT INTO exercise_templates (name, category) VALUES (?1, ?2)", [name, category]).map_err(db::e)?;
            }
        }
        db::set_pref(&tx, "prefs", "exercise_library_version", "int", Some(&LIBRARY_VERSION.to_string()))?;
    }
    tx.commit().map_err(db::e)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn count(conn: &Connection, table: &str) -> i64 {
        conn.query_row(&format!("SELECT COUNT(*) FROM `{table}`"), [], |r| r.get(0)).unwrap()
    }

    #[test]
    fn fills_empty_lists_once_like_the_phone() {
        let dir = std::env::temp_dir().join(format!("loom-starter-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut conn = db::open(&dir.join("loom.db"), include_bytes!("../resources/foods.db")).unwrap();
        seed(&mut conn).unwrap();
        assert_eq!(count(&conn, "exercise_templates"), BUILT_IN_EXERCISES.len() as i64);
        assert_eq!(count(&conn, "task_sections"), 4);
        assert_eq!(count(&conn, "note_tags"), 4);
        assert_eq!(count(&conn, "skincare_products"), 10);
        // Again: nothing doubles
        seed(&mut conn).unwrap();
        assert_eq!(count(&conn, "exercise_templates"), BUILT_IN_EXERCISES.len() as i64);
        // A deleted built-in stays deleted; a list the user filled is left alone
        conn.execute("DELETE FROM exercise_templates WHERE name = 'Plank'", []).unwrap();
        conn.execute("DELETE FROM task_sections", []).unwrap();
        conn.execute("INSERT INTO task_sections (name, orderIndex) VALUES ('Mine', 0)", []).unwrap();
        seed(&mut conn).unwrap();
        assert_eq!(count(&conn, "exercise_templates"), BUILT_IN_EXERCISES.len() as i64 - 1);
        assert_eq!(count(&conn, "task_sections"), 1);
        // An older library (version 1) gets the newer exercises once, without duplicates
        conn.execute("DELETE FROM exercise_templates", []).unwrap();
        conn.execute("INSERT INTO exercise_templates (name, category) VALUES ('bench press', 'Chest')", []).unwrap();
        db::set_pref(&conn, "prefs", "exercise_library_version", "int", Some("1")).unwrap();
        seed(&mut conn).unwrap();
        assert_eq!(count(&conn, "exercise_templates"), BUILT_IN_EXERCISES.len() as i64);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
