use super::*;

fn apply(root: &mut Row, ops: &Ops) {
    apply_to_root(root, ops)
}

fn next_ids(root: &Row) -> NextIds {
    int_lists().map(|(list, _)| (list.to_string(), items_of(root, list).map(|r| num(r, "id") as i64).max().unwrap_or(0) + 1)).collect()
}

/// One whole sync: plan, choices, writes on both, bases recorded. Returns the conflicts it asked about.
fn sync(phone: &mut Row, laptop: &mut Row, state: &mut State, choose: impl Fn(&Conflict) -> &'static str) -> Vec<Conflict> {
    let mut p = plan(phone, laptop, state);
    let asked = p.conflicts.clone();
    let choices: HashMap<usize, String> = p.conflicts.iter().map(|c| (c.id, choose(c).to_string())).collect();
    resolve(&mut p, &choices).unwrap();
    let mut links = p.lifted.links.clone();
    let phone_ops = lower(&p.merged, Side::Phone, phone, &p.lifted.phone, &mut links, &mut next_ids(phone));
    let laptop_ops = lower(&p.merged, Side::Laptop, laptop, &p.lifted.laptop, &mut links, &mut next_ids(laptop));
    apply(phone, &phone_ops);
    apply(laptop, &laptop_ops);
    let (bp, bl) = base_of(phone, laptop, &links);
    *state = State { links, base_phone: bp, base_laptop: bl };
    asked
}

/// Nothing left to do: a second sync changes nothing on either device
fn settled(phone: &Row, laptop: &Row, state: &State) {
    let p = plan(phone, laptop, state);
    assert!(p.conflicts.is_empty(), "conflicts left: {:?}", p.conflicts.iter().map(|c| &c.label).collect::<Vec<_>>());
    let mut links = p.lifted.links.clone();
    let a = lower(&p.merged, Side::Phone, phone, &p.lifted.phone, &mut links, &mut next_ids(phone));
    let b = lower(&p.merged, Side::Laptop, laptop, &p.lifted.laptop, &mut links, &mut next_ids(laptop));
    assert!(a.is_empty(), "phone still gets {:?}", a);
    assert!(b.is_empty(), "laptop still gets {:?}", b);
}

fn task(id: i64, title: &str, section: i64) -> Value {
    json!({"id": id, "title": title, "description": "", "targetDate": "", "isCompleted": false, "status": "TODO", "priority": 0,
        "tagsJson": "[]", "sectionId": section, "subtasksJson": "[]", "isRecurring": false, "recurringInterval": "NONE", "completionDateMillis": 0})
}
fn day(date: &str, water: i64, logs: Value, foods: Value, calories: i64) -> Value {
    json!({"dateId": date, "waterIntakeMl": water, "calories": calories, "protein": 0, "carbs": 0, "fats": 0,
        "completedSkincareRoutinesJson": "[]", "completedSkincareStepsJson": "[]", "consumedFoodsJson": foods.to_string(),
        "waterLogsJson": logs.to_string(), "diaryEntry": "", "weightLogKg": 0.0, "sleepHours": 0.0, "sleepRating": 0,
        "measurementsJson": "{}", "completedSupplementsJson": "[]", "waterGoalMl": 3000})
}
fn root(v: Value) -> Row {
    v.as_object().unwrap().clone()
}
fn titles(r: &Row) -> Vec<String> {
    let mut t: Vec<String> = items_of(r, "tasks").map(|x| s(x, "title").to_string()).collect();
    t.sort();
    t
}

#[test]
fn first_sync_of_the_same_data_changes_nothing() {
    let data = json!({"taskSections": [{"id": 1, "name": "Today", "orderIndex": 0}], "tasks": [task(5, "Thesis", 1)],
        "dailyRecords": [day("2026-12-20", 500, json!([]), json!([]), 0)]});
    let (mut phone, mut laptop) = (root(data.clone()), root(data));
    let mut st = State::default();
    assert!(sync(&mut phone, &mut laptop, &mut st, |_| "laptop").is_empty());
    assert_eq!(st.links["tasks"].values().next().unwrap(), &Link { phone: Some("5".into()), laptop: Some("5".into()) });
    settled(&phone, &laptop, &st);
}

#[test]
fn edits_to_different_fields_combine_and_new_items_cross_with_their_section() {
    let mut phone = root(json!({"taskSections": [{"id": 1, "name": "Today", "orderIndex": 0}], "tasks": [task(5, "Thesis", 1)]}));
    // The laptop numbers things its own way
    let mut laptop = root(json!({"taskSections": [{"id": 3, "name": "Today", "orderIndex": 0}], "tasks": [task(9, "Thesis", 3)]}));
    let mut st = State::default();
    sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    settled(&phone, &laptop, &st);

    // Phone: rename; laptop: priority. Phone also adds a section with a task in it.
    phone["tasks"][0]["title"] = json!("Thesis draft");
    laptop["tasks"][0]["priority"] = json!(5);
    phone["taskSections"].as_array_mut().unwrap().push(json!({"id": 2, "name": "Gym", "orderIndex": 1}));
    phone["tasks"].as_array_mut().unwrap().push(task(6, "Leg day", 2));
    assert!(sync(&mut phone, &mut laptop, &mut st, |_| "laptop").is_empty());
    for d in [&phone, &laptop] {
        let t = items_of(d, "tasks").find(|t| s(t, "title") == "Thesis draft").unwrap();
        assert_eq!(t["priority"], json!(5));
    }
    let gym = items_of(&laptop, "taskSections").find(|x| s(x, "name") == "Gym").unwrap()["id"].clone();
    let leg = items_of(&laptop, "tasks").find(|x| s(x, "title") == "Leg day").unwrap();
    assert_eq!(leg["sectionId"], gym);
    assert_ne!(leg["id"], json!(9));
    settled(&phone, &laptop, &st);
}

#[test]
fn the_same_field_changed_on_both_asks_and_the_choice_is_used() {
    let data = json!({"tasks": [task(1, "Read", 0)]});
    let (mut phone, mut laptop) = (root(data.clone()), root(data));
    let mut st = State::default();
    sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    phone["tasks"][0]["title"] = json!("Read a book");
    laptop["tasks"][0]["title"] = json!("Read papers");
    let asked = sync(&mut phone, &mut laptop, &mut st, |_| "phone");
    assert_eq!(asked.len(), 1);
    assert_eq!(asked[0].label, "Task “Read papers”");
    assert_eq!(asked[0].fields[0].field, "title");
    assert_eq!(titles(&phone), ["Read a book"]);
    assert_eq!(titles(&laptop), ["Read a book"]);
    settled(&phone, &laptop, &st);

    // Keep both: each device ends up with both versions
    phone["tasks"][0]["title"] = json!("A");
    laptop["tasks"][0]["title"] = json!("B");
    let asked = sync(&mut phone, &mut laptop, &mut st, |_| "both");
    assert!(asked[0].can_keep_both);
    assert_eq!(titles(&phone), ["A", "B"]);
    assert_eq!(titles(&laptop), ["A", "B"]);
    settled(&phone, &laptop, &st);
}

#[test]
fn deletions_cross_and_delete_versus_edit_asks() {
    let data = json!({"tasks": [task(1, "One", 0), task(2, "Two", 0)]});
    let (mut phone, mut laptop) = (root(data.clone()), root(data));
    let mut st = State::default();
    sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    // Deleted on the laptop, untouched on the phone: gone on both
    laptop["tasks"].as_array_mut().unwrap().retain(|t| t["id"] != 1);
    // Deleted on the phone, edited on the laptop: asks
    phone["tasks"].as_array_mut().unwrap().retain(|t| t["id"] != 2);
    laptop["tasks"][0]["title"] = json!("Two, edited");
    let asked = sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    assert_eq!(asked.len(), 1);
    assert_eq!(asked[0].what, "phoneDeleted");
    assert!(!asked[0].can_keep_both);
    assert_eq!(titles(&phone), ["Two, edited"]);
    assert_eq!(titles(&laptop), ["Two, edited"]);
    settled(&phone, &laptop, &st);
    // Now choose the deletion
    phone["tasks"].as_array_mut().unwrap().clear();
    laptop["tasks"][0]["title"] = json!("Two, again");
    sync(&mut phone, &mut laptop, &mut st, |_| "phone");
    assert!(titles(&phone).is_empty() && titles(&laptop).is_empty());
    settled(&phone, &laptop, &st);
}

#[test]
fn water_and_meals_added_on_both_on_the_same_day_add_up() {
    let w1 = json!({"id": "w1", "amountMl": 250, "hydrationFactor": 1.0});
    let data = json!({"dailyRecords": [day("2026-12-22", 250, json!([w1]), json!([]), 0)]});
    let (mut phone, mut laptop) = (root(data.clone()), root(data));
    let mut st = State::default();
    sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    let w2 = json!({"id": "w2", "amountMl": 500, "hydrationFactor": 1.0});
    let f1 = json!({"id": "f1", "foodName": "Eggs", "timestamp": 1, "calories": 300});
    phone["dailyRecords"][0] = day("2026-12-22", 750, json!([w1, w2]), json!([]), 0);
    laptop["dailyRecords"][0] = day("2026-12-22", 250, json!([w1]), json!([f1]), 300);
    laptop["dailyRecords"][0]["sleepHours"] = json!(7.5);
    assert!(sync(&mut phone, &mut laptop, &mut st, |_| "laptop").is_empty());
    for d in [&phone, &laptop] {
        let r = &d["dailyRecords"][0];
        assert_eq!(r["waterIntakeMl"], json!(750));
        assert_eq!(r["calories"], json!(300));
        assert_eq!(json_list(r.get("waterLogsJson")).len(), 2);
        assert_eq!(json_list(r.get("consumedFoodsJson")).len(), 1);
        assert_eq!(r["sleepHours"], json!(7.5));
    }
    settled(&phone, &laptop, &st);
    // A drink removed on the laptop goes on the phone too
    laptop["dailyRecords"][0]["waterLogsJson"] = json!(json!([w2]).to_string());
    laptop["dailyRecords"][0]["waterIntakeMl"] = json!(500);
    sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    assert_eq!(phone["dailyRecords"][0]["waterIntakeMl"], json!(500));
    assert_eq!(json_list(phone["dailyRecords"][0].get("waterLogsJson")), vec![w2]);
    settled(&phone, &laptop, &st);
}

#[test]
fn first_sync_combines_a_day_logged_on_both() {
    let wp = json!({"id": "wp", "amountMl": 300, "hydrationFactor": 1.0});
    let wl = json!({"id": "wl", "amountMl": 200, "hydrationFactor": 1.0});
    let mut phone = root(json!({"dailyRecords": [day("2026-12-23", 300, json!([wp]), json!([]), 0)]}));
    let mut laptop = root(json!({"dailyRecords": [day("2026-12-23", 200, json!([wl]), json!([]), 0)]}));
    phone["dailyRecords"][0]["weightLogKg"] = json!(66.5);
    let mut st = State::default();
    assert!(sync(&mut phone, &mut laptop, &mut st, |_| "laptop").is_empty());
    for d in [&phone, &laptop] {
        assert_eq!(d["dailyRecords"][0]["waterIntakeMl"], json!(500));
        assert_eq!(d["dailyRecords"][0]["weightLogKg"], json!(66.5));
    }
    settled(&phone, &laptop, &st);
}

fn space(blocks: Value) -> Value {
    json!({"id": "S", "title": "Notes", "icon": "📝", "bannerUrl": "", "updatedAt": 1, "isPinned": false, "tagsJson": "[]",
        "isPrivate": false, "isDeleted": false, "deletedAt": 0, "blocks": blocks})
}
fn block(id: &str, content: &str, children: Value) -> Value {
    json!({"id": id, "type": "TEXT", "content": content, "children": children})
}
fn contents(r: &Row) -> Vec<String> {
    fn walk(v: &Value, out: &mut Vec<String>) {
        for b in v.as_array().into_iter().flatten() {
            out.push(b["content"].as_str().unwrap_or("").to_string());
            walk(&b["children"], out);
        }
    }
    let mut out = vec![];
    walk(&r["notionSpaces"][0]["blocks"], &mut out);
    out
}

#[test]
fn spaces_merge_block_by_block_and_keep_laptop_only_fields() {
    let data = json!({"notionSpaces": [space(json!([block("a", "one", json!([])), block("b", "two", json!([]))]))]});
    let (mut phone, mut laptop) = (root(data.clone()), root(data));
    let mut st = State::default();
    sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    // Phone edits "one" and adds a child under it; laptop adds a calendar (with a field the phone doesn't know) at the end
    phone["notionSpaces"][0] = space(json!([block("a", "one!", json!([block("c", "child", json!([]))])), block("b", "two", json!([]))]));
    phone["notionSpaces"][0]["updatedAt"] = json!(5);
    let mut cal = block("d", "", json!([]));
    cal["type"] = json!("CALENDAR");
    cal["dateSystem"] = json!("JALALI");
    laptop["notionSpaces"][0] = space(json!([block("a", "one", json!([])), block("b", "two", json!([])), cal]));
    laptop["notionSpaces"][0]["updatedAt"] = json!(7);
    assert!(sync(&mut phone, &mut laptop, &mut st, |_| "laptop").is_empty());
    assert_eq!(contents(&laptop), ["one!", "child", "two", ""]);
    assert_eq!(contents(&phone), ["one!", "child", "two", ""]);
    assert_eq!(laptop["notionSpaces"][0]["updatedAt"], json!(7));
    // The phone drops fields it doesn't know; that's not a change, and the laptop keeps its own
    let strip = |v: &mut Value| {
        for b in v["notionSpaces"][0]["blocks"].as_array_mut().unwrap() {
            b.as_object_mut().unwrap().remove("dateSystem");
        }
    };
    let mut p = Value::Object(phone.clone());
    strip(&mut p);
    phone = p.as_object().unwrap().clone();
    st = {
        let (bp, bl) = base_of(&phone, &laptop, &st.links);
        State { links: st.links.clone(), base_phone: bp, base_laptop: bl }
    };
    settled(&phone, &laptop, &st);
    assert_eq!(laptop["notionSpaces"][0]["blocks"][2]["dateSystem"], json!("JALALI"));

    // The same block edited on both: asks; keep both puts the phone's copy right after
    phone["notionSpaces"][0]["blocks"][1]["content"] = json!("two (phone)");
    laptop["notionSpaces"][0]["blocks"][1]["content"] = json!("two (laptop)");
    let asked = sync(&mut phone, &mut laptop, &mut st, |_| "both");
    assert_eq!(asked.len(), 1);
    assert_eq!(asked[0].label, "Block “two (laptop)” in “Notes”");
    assert_eq!(contents(&laptop), ["one!", "child", "two (laptop)", "two (phone)", ""]);
    assert_eq!(contents(&phone), contents(&laptop));
}

#[test]
fn habit_ticks_follow_the_habit_and_settings_stay_except_supplements() {
    let mut phone = root(json!({"habits": [{"id": 1, "name": "Gym", "orderIndex": 0}], "habitChecks": [],
        "preferences": [{"key": "app_theme", "type": "string", "value": "Dark"}, {"key": "supplements_roster", "type": "string", "value": "[\"D3\"]"}]}));
    let mut laptop = root(json!({"habits": [{"id": 4, "name": "Gym", "orderIndex": 0}], "habitChecks": [{"habitId": 4, "dateId": "2026-12-21"}],
        "preferences": [{"key": "app_theme", "type": "string", "value": "Light"}]}));
    let mut st = State::default();
    assert!(sync(&mut phone, &mut laptop, &mut st, |_| "laptop").is_empty());
    assert_eq!(phone["habitChecks"], json!([{"habitId": 1, "dateId": "2026-12-21"}]));
    assert_eq!(phone["habits"].as_array().unwrap().len(), 1);
    let theme = |r: &Row| items_of(r, "preferences").find(|p| s(p, "key") == "app_theme").map(|p| s(p, "value").to_string());
    assert_eq!(theme(&phone).as_deref(), Some("Dark"));
    assert_eq!(theme(&laptop).as_deref(), Some("Light"));
    assert!(items_of(&laptop, "preferences").any(|p| s(p, "key") == "supplements_roster"));
    settled(&phone, &laptop, &st);
    // Untick on the phone: gone on the laptop
    phone["habitChecks"] = json!([]);
    sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    assert_eq!(laptop["habitChecks"], json!([]));
    settled(&phone, &laptop, &st);
}

#[test]
fn media_urls_of_another_install_are_the_same_file() {
    assert_eq!(canon_media("[\"file:///data/user/0/com.example.loom.debug/files/media_1.jpg\"]"), "[\"file:///data/user/0/com.example.loom/files/media_1.jpg\"]");
    assert_eq!(canon_media("see https://x.y and file:///sdcard/a.jpg"), "see https://x.y and file:///sdcard/a.jpg");
    let note = |url: &str| json!({"diaryNotes": [{"id": 1, "title": "", "content": "", "timestamp": 1, "tag": "", "imageUri": null,
        "imagesJson": format!("[\"{url}\"]"), "blocksJson": "[]", "isFavorite": false, "isPrivate": false, "isPinned": false,
        "isChecklistMode": false, "dateId": "2026-12-01", "mood": 0, "feelingsJson": "[]"}]});
    let mut phone = root(note("file:///data/user/0/com.example.loom.debug/files/media_9.jpg"));
    let mut laptop = root(note("file:///data/user/0/com.example.loom/files/media_9.jpg"));
    let mut st = State::default();
    sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    settled(&phone, &laptop, &st);
}

#[test]
fn an_unfinished_sync_doesnt_double_items() {
    let mut phone = root(json!({"tasks": []}));
    let mut laptop = root(json!({"tasks": [task(1, "Plan", 0)]}));
    let mut st = State::default();
    // The plan is made and the phone writes the task, then the laptop never records it
    let p = plan(&phone, &laptop, &st);
    let mut links = p.lifted.links.clone();
    let ops = lower(&p.merged, Side::Phone, &phone, &p.lifted.phone, &mut links, &mut next_ids(&phone));
    apply(&mut phone, &ops);
    // Next time: still one task on each
    sync(&mut phone, &mut laptop, &mut st, |_| "laptop");
    assert_eq!(titles(&phone), ["Plan"]);
    assert_eq!(titles(&laptop), ["Plan"]);
    settled(&phone, &laptop, &st);
}

#[test]
fn children_order_merges_without_asking() {
    let v = |x: &[&str]| x.iter().map(|s| json!(s)).collect::<Vec<_>>();
    // Phone inserts x after a, laptop appends y
    assert_eq!(merge_seq(Some(&v(&["a", "b"])), &v(&["a", "x", "b"]), &v(&["a", "b", "y"])), v(&["a", "x", "b", "y"]));
    // Phone removes b, laptop reorders
    assert_eq!(merge_seq(Some(&v(&["a", "b", "c"])), &v(&["a", "c"]), &v(&["c", "b", "a"])), v(&["c", "a"]));
}

#[test]
fn defaults_one_app_leaves_out_are_no_difference() {
    let a = json!({"name": "Push-ups", "sets": 2, "weight": 0.0});
    let b = json!({"name": "Push-ups", "sets": 2, "weight": 0, "isTimeBased": false, "weightListJson": "[]"});
    assert!(same(&a, &b));
    assert!(!same(&a, &json!({"name": "Push-ups", "sets": 3})));
    // JSON kept as text
    assert!(same(&json!("[{\"title\":\"A\"}]"), &json!("[{\"title\": \"A\", \"isCompleted\": false}]")));
    assert!(!same(&json!("[{\"title\":\"A\"}]"), &json!("[{\"title\":\"A\",\"isCompleted\":true}]")));
}

#[test]
fn a_section_conflict_shows_section_names() {
    let mut phone = root(json!({"taskSections": [{"id": 1, "name": "Uni", "orderIndex": 0}], "tasks": [task(2, "Thesis", 1)]}));
    let laptop = root(json!({"taskSections": [{"id": 4, "name": "University", "orderIndex": 0}], "tasks": [task(2, "Thesis", 4)]}));
    phone["tasks"][0]["priority"] = json!(0);
    let p = plan(&phone, &laptop, &State::default());
    let f = &p.conflicts.iter().find(|c| c.list == "tasks").unwrap().fields[0];
    assert_eq!((f.phone.clone(), f.laptop.clone()), (json!("Uni"), json!("University")));
}

fn pref<'a>(r: &'a Row, key: &str) -> Option<&'a str> {
    items_of(r, "preferences").find(|p| s(p, "key") == key).map(|p| s(p, "value"))
}

#[test]
fn data_settings_travel_entry_by_entry_with_each_devices_ids() {
    // The same journal entry is 3 on the phone and 8 on the laptop; another entry exists only on the laptop
    let note = |id: i64, date: &str, title: &str| json!({"id": id, "title": title, "content": "", "timestamp": 1, "tag": "Work", "imagesJson": "[]",
        "blocksJson": "[]", "isFavorite": false, "isPrivate": false, "isPinned": false, "isChecklistMode": false, "dateId": date, "mood": 0, "feelingsJson": "[]"});
    let bday = |id: i64, name: &str| json!({"id": id, "name": name, "day": 1, "month": 2, "year": 1990});
    let mut phone = root(json!({"diaryNotes": [note(3, "2026-12-01", "Monday")], "birthdays": [bday(1, "Me")],
        "preferences": [
            {"key": "workout_seconds", "type": "string", "value": "{\"2026-12-01\":600}"},
            {"key": "app_theme", "type": "string", "value": "Dark"}
        ]}));
    let mut laptop = root(json!({"diaryNotes": [note(8, "2026-12-01", "Monday"), note(9, "2026-12-02", "Tuesday")], "birthdays": [bday(4, "Me")],
        "preferences": [
            {"key": "journal_tags", "type": "string", "value": "{\"8\":[\"Gym\"],\"9\":[\"Study\"]}"},
            {"key": "private_tags", "type": "string", "value": "[\"Gym\"]"},
            {"key": "my_birthday_id", "type": "int", "value": "4"},
            {"key": "workout_seconds", "type": "string", "value": "{\"2026-12-02\":300}"}
        ]}));
    let mut state = State::default();
    assert!(sync(&mut phone, &mut laptop, &mut state, |_| "phone").is_empty());

    // The phone gets the tags under its own ids (3, and the new entry's id), the birthday as its own id
    let tuesday = items_of(&phone, "diaryNotes").find(|n| s(n, "title") == "Tuesday").map(|n| num(n, "id") as i64).unwrap();
    let tags: Value = serde_json::from_str(pref(&phone, "journal_tags").unwrap()).unwrap();
    assert_eq!(tags, json!({"3": ["Gym"], tuesday.to_string(): ["Study"]}));
    assert_eq!(pref(&phone, "private_tags"), Some("[\"Gym\"]"));
    assert_eq!(pref(&phone, "my_birthday_id"), Some("1"));
    // Days logged on each side are combined on both
    let secs = |r: &Row| serde_json::from_str::<Value>(pref(r, "workout_seconds").unwrap()).unwrap();
    assert_eq!(secs(&phone), json!({"2026-12-01": 600, "2026-12-02": 300}));
    assert_eq!(secs(&laptop), json!({"2026-12-01": 600, "2026-12-02": 300}));
    // Real settings stay on each device
    assert_eq!(pref(&laptop, "app_theme"), None);
    settled(&phone, &laptop, &state);

    // A tag removed on the phone is removed on the laptop
    let p = phone.get_mut("preferences").unwrap().as_array_mut().unwrap();
    let i = p.iter().position(|x| x["key"] == "journal_tags").unwrap();
    p[i]["value"] = json!(format!("{{\"{tuesday}\":[\"Study\"]}}"));
    assert!(sync(&mut phone, &mut laptop, &mut state, |_| "phone").is_empty());
    let tags: Value = serde_json::from_str(pref(&laptop, "journal_tags").unwrap()).unwrap();
    assert_eq!(tags, json!({"9": ["Study"]}));
    settled(&phone, &laptop, &state);
}
