"""Builds src-tauri/src/db/schema.json from the Android app's exported Room schema, so the laptop
database has exactly the phone's tables and columns (and backups map 1:1).

Usage: python tools/gen_schema.py <path to Loom>/app/schemas/com.example.loom.data.local.AppDatabase/40.json
"""
import json, os, sys

room = json.load(open(sys.argv[1], encoding='utf-8'))['database']
# Columns stored as JSON text in SQLite but written as JSON values in backup.json (Room TypeConverters)
JSON_COLUMNS = {('workout_presets', 'exercises')}

tables = []
for e in room['entities']:
    name = e['tableName']
    if name == 'notion_blocks':
        continue  # spaces keep their block tree as one JSON document on the laptop (see db.rs)
    cols = []
    for f in e['fields']:
        c, aff = f['columnName'], f['affinity']
        if (name, c) in JSON_COLUMNS:
            kind = 'json'
        elif aff == 'INTEGER' and (c.startswith('is') or c == 'archived'):
            kind = 'bool'
        else:
            kind = {'INTEGER': 'int', 'REAL': 'real', 'TEXT': 'text'}[aff]
        cols.append({'name': c, 'kind': kind, 'notNull': bool(f.get('notNull'))})
    sql = [e['createSql'].replace('${TABLE_NAME}', name)]
    sql += [i['createSql'].replace('${TABLE_NAME}', name) for i in e.get('indices', [])]
    sql += e.get('contentSyncTriggers', [])
    tables.append({'name': name, 'columns': cols, 'primaryKey': e['primaryKey']['columnNames'],
                   'autoGenerate': e['primaryKey']['autoGenerate'], 'fts': bool(e.get('ftsVersion')), 'sql': sql})

out = os.path.join(os.path.dirname(__file__), '..', 'src-tauri', 'src', 'db', 'schema.json')
os.makedirs(os.path.dirname(out), exist_ok=True)
json.dump({'roomVersion': room['version'], 'tables': tables}, open(out, 'w', encoding='utf-8'), indent=1)
print('wrote', len(tables), 'tables to', os.path.normpath(out))
