import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(filename) {
  const database = new DatabaseSync(filename);
  database.exec(readFileSync(new URL('../migrations/0001_polls.sql', import.meta.url), 'utf8'));

  return {
    prepare(sql) {
      const statement = database.prepare(sql);
      return {
        bind(...values) {
          return {
            run: () => statement.run(...values),
            first: () => statement.get(...values) ?? null,
            all: () => ({ results: statement.all(...values) }),
          };
        },
      };
    },
    close: () => database.close(),
  };
}
