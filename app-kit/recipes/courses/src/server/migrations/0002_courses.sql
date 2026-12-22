CREATE TABLE course (
  slug TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL CHECK (price > 0), published INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE lesson (
  course TEXT NOT NULL REFERENCES course (slug), number INTEGER NOT NULL, title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '', video TEXT, file_key TEXT, file_name TEXT, PRIMARY KEY (course, number)
);
CREATE TABLE lesson_done (
  user_id TEXT NOT NULL REFERENCES "user" ("id"), course TEXT NOT NULL, lesson INTEGER NOT NULL, done_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, course, lesson)
);
