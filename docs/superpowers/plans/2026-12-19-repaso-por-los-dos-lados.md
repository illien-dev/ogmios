# Repaso por los dos lados Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A run of the daily recall in both ways asks each book word from both sides, and the word counts once.

**Architecture:** Every answer stays a row of `word_events`; a new column `counts` says whether the row moves the word. `memory/recall.rs` decides which answer counts, `db/recall.rs` reads standing and summary from counting rows only, and `commands/recall.rs` runs two passes: first sides as today, then the side each book word still owes.

**Tech Stack:** Rust (rusqlite, chrono), TypeScript mock (`bun test`), SQLite migration.

**Spec:** `docs/superpowers/specs/2026-12-19-repaso-por-los-dos-lados-design.md`

## Global Constraints

- Runs of one way, words asked for in a conversation (towards English, once), the schedule `1 → 3 → 7 → 21 → 60`, the efforts and the sizes `10, 20, 40` do not change.
- Stored rows keep their effect: every existing `word_events` row has `counts = 1`.
- Rules live in `src-tauri/src/memory/recall.rs`, never in a command or a query.
- No lint suppression; lossy casts only in `convert.rs`; `rs:lint` runs clippy with `-D warnings`.
- `ipcMockRecall.ts` mirrors the command; no change to `shared/domain.ts` or `domain.rs`.
- Branch `feat/recall-both-sides`; PR title `feat: ask both sides of a word in a review of both ways`.

## Review Focus

- The run is left after a first side answered right: the word stays due, on the same step.
- "Frase mala" on a second side: only that answer is taken back, and the side is asked again.
- A word missed on its first side is no longer due: its second side is still asked, hinted and answered.
- A word understood only with its sentence on its first side: its second side is not asked.
- A word marked "ya la sé" or deleted between the passes: its second side is skipped, the run ends.

---

### Task 1: The rules, without a database

**Files:**

- Modify: `src-tauri/src/memory/recall.rs`

**Interfaces:**

- Produces:
  - `pub fn other(side: Direction) -> Direction`
  - `pub fn counts(first: Option<bool>, right: bool) -> bool` — `first` is whether the word's first side was right in this run; `None` while this is its first side.
  - `pub fn questions(book: usize, chat: usize, ways: Ways) -> usize`
  - `direction(last, turn, ways)` keeps its signature; `last` now means the side the word _began_ its last run from.

- [ ] **Step 1: Failing tests** in the module's `tests`:

```rust
#[test]
fn a_word_asked_from_both_sides_counts_once() {
    // First side: a miss counts at once, a right answer waits for the other.
    assert!(counts(None, false));
    assert!(!counts(None, true));
    // Second side after a right one: it decides, right or missed.
    assert!(counts(Some(true), true));
    assert!(counts(Some(true), false));
    // Second side after a miss: the word is counted already.
    assert!(!counts(Some(false), true));
    assert!(!counts(Some(false), false));
}

#[test]
fn the_other_side_of_each_side() {
    assert_eq!(other(Direction::Recognition), Direction::Production);
    assert_eq!(other(Direction::Production), Direction::Recognition);
}

#[test]
fn a_run_of_both_ways_asks_a_book_word_twice() {
    assert_eq!(questions(10, 0, Ways::Both), 20);
    assert_eq!(questions(3, 2, Ways::Both), 8);
    assert_eq!(questions(3, 2, Ways::Production), 5);
    assert_eq!(questions(3, 0, Ways::Recognition), 3);
    assert_eq!(questions(usize::MAX, 1, Ways::Both), usize::MAX);
}
```

- [ ] **Step 2:** `cd src-tauri && cargo test memory::recall` → fails to compile (`counts`, `other`, `questions` not found).
- [ ] **Step 3:** Implement the three functions (saturating arithmetic). Rewrite the doc of `direction` for the new meaning of `last`; its body does not change.
- [ ] **Step 4:** `cargo test memory::recall` → all pass.
- [ ] **Step 5:** `git commit -m "feat: decide which side of a word counts"`

### Task 2: A row says whether it counts

**Files:**

- Create: `src-tauri/src/db/sides.sql`
- Modify: `src-tauri/src/db/mod.rs` (append to `MIGRATIONS`, migration test), `src-tauri/src/db/recall.rs`

**Interfaces:**

- Produces:
  - Column `word_events.counts INTEGER NOT NULL DEFAULT 1 CHECK (counts IN (0, 1))`.
  - `pub struct Asked { pub key: String, pub direction: Direction, pub right: bool }`
  - `pub fn asked(conn: &Connection, run_id: &str) -> Result<Vec<Asked>>` — every answer of the run, oldest first, counting or not.
  - `pub fn record(conn, run_id, (key, direction), (answer, correct, counts), (sentence_id, now)) -> Result<i64>`
  - `pub fn began(conn: &Connection, key: &str) -> Result<Option<Direction>>` replaces `last_way`: the direction of the oldest row of the run the word was last asked in.
  - `events` (standing, misses) and `answered` read rows with `counts = 1` only.

- [ ] **Step 1: Failing tests.** In `db/mod.rs`, after the pattern of `migration_forty_three_…`:

```rust
#[test]
fn migration_forty_eight_keeps_every_answer_of_the_recall_counting() {
    // MIGRATIONS[..47], user_version 47, then:
    // INSERT INTO recall_sittings (id, started_at) VALUES ('r', '2026-01-01');
    // INSERT INTO word_events (key, kind, direction, answer, sitting_id, created_at) VALUES
    //   ('peep', 'right', 'recognition', 'asomarse', 'r', '2026-01-02'),
    //   ('bank', 'miss', 'production', 'x', 'r', '2026-01-02');
    // INSERT INTO word_events (key, kind, created_at) VALUES ('peep', 'used', '2026-01-03');
    migrate(&conn).expect("migrate");
    // SELECT COUNT(*) FROM word_events WHERE counts = 1  → 3
    assert_eq!(recall::answered(&conn, "r").expect("answered"), (1, 1));
}
```

In `db/recall.rs` tests:

```rust
#[test]
fn an_answer_that_does_not_count_is_asked_but_moves_nothing() {
    // sitting 'r'; record peep recognition right, counts false;
    // record peep production miss, counts true.
    assert_eq!(answered(&conn, &run).expect("answered"), (0, 1));
    let sides: Vec<(Direction, bool)> = /* asked(&conn, &run) */;
    assert_eq!(sides, [(Direction::Recognition, true), (Direction::Production, false)]);
    assert_eq!(began(&conn, "peep").expect("began"), Some(Direction::Recognition));
    // events(&conn) has one event for peep: the miss.
}
```

- [ ] **Step 2:** `cargo test db::` → fails to compile.
- [ ] **Step 3:** Write `sides.sql` (the `ALTER TABLE` above, with a comment saying what a non-counting row is), register it, and change `db/recall.rs` as the interfaces say. Callers of `record` and `last_way` in `commands/recall.rs` pass `true` and use `began` for now.
- [ ] **Step 4:** `cargo test db::` and `cargo test recall` → pass (behaviour unchanged for runs so far).
- [ ] **Step 5:** `git commit -m "feat: keep whether an answer of the recall counts"`

### Task 3: The run asks the second side

**Files:**

- Modify: `src-tauri/src/commands/recall.rs`, `src-tauri/src/commands/board.rs`

**Interfaces:**

- Consumes: Task 1 and Task 2.
- Produces (private to `commands/recall.rs`):
  - `fn both(word: &RecallWord, ways: Ways) -> bool` — a book word in a run of both ways.
  - `fn owed(conn, run, taken) -> Result<Vec<(RecallWord, Direction)>>` — the second sides still to ask, by key: words of `recall::words` (due or not) with exactly one answer in the run, `both`, and not understood in it.
  - `fn asking(conn, run, key, now) -> Result<(RecallWord, Direction, Option<bool>)>` — the word, the side it is asked from now, and how its first side went; `Error::Invalid("this word is not being asked")` otherwise. Used by `answer_shown` and `hint`.
  - `step`: first pass draws among the due words the run has not asked yet, `room = size − words taken`, as today; when it is empty, the second pass draws among `owed` with the same `pick(seed, turn, len)`, leaving out the key answered last while another is owed; when both are empty, the summary.
  - Progress: `value` = answers given + understood; `total` = that + first sides left + second sides owed + one more for each `both` word among the first sides left.
  - `options`: `minutes` of each size from `questions(book, chat, ways)` over the words that size would ask (the most overdue first).
  - `board::book_reviews`: `minutes` from `questions(due, 0, Ways::Both)`.

- [ ] **Step 1: Failing tests** in `commands/recall.rs` (`reply`, `shown`, `bar`, `start`, `learned`, `days` exist):

```rust
#[test]
fn a_run_of_both_ways_asks_every_word_from_both_sides() {
    // learned 3; start Both at days(1); answer right to the summary,
    // keeping (key, direction) of each item.
    // bar at start == (0, 6)
    // asked.len() == 6; the first three keys are distinct; the last three
    // are the same keys; each key has both directions.
    // asked[2].0 != asked[3].0: the second side never follows its first.
    // summary == RecallSummary { right: 3, missed: 0, left: 0 }
    // due_now(days(2)) == 0; state.settling == 3
}

#[test]
fn a_word_goes_up_only_with_both_sides_right() {
    // learned 1 for each case, both sides answered (first, second):
    // (right, right) → settling, due_now(days(2)) == 0
    // (right, miss), (miss, right), (miss, miss) → fresh, due at days(2),
    //   summary (right 0, missed 1), and one miss in all:
    //   recall::words(..)[0].effort == WordEffort::Mid
}

#[test]
fn a_run_left_after_one_side_leaves_the_word_as_it_was() {
    // learned 1; start Both; reply right once; no more answers.
    // state(days(1)) == RecallState { due: 1, fresh: 1, settling: 0, firm: 0 }
    // a new run asks it from the other side first.
}

#[test]
fn a_second_side_taken_back_is_asked_again() {
    // learned 1 with a sentence bank is not needed: discard needs a
    // sentence; assert instead through recall::void on the last answer id
    // that step() shows the same key and direction again.
}

#[test]
fn a_run_of_one_way_asks_each_word_once() {
    // learned 3; play Recognition → 3 keys; play Production at days(5) → 3.
}

#[test]
fn a_word_known_between_the_passes_owes_nothing() {
    // learned 2; Both; answer both first sides; mark w00 known;
    // the run asks only w01 again, then its summary.
}
```

Extend `a_word_asked_for_in_a_conversation_is_asked_towards_english`: a run of both asks `wind down` once. Extend the options test: for `Ways::Both`, 50 book words due, `all.minutes == review_minutes(100, pace)`; for `Ways::Recognition`, `review_minutes(50, pace)`.

- [ ] **Step 2:** `cargo test commands::recall` → the new tests fail (3 asked, not 6).
- [ ] **Step 3:** Implement as the interfaces say. Move the tests whose subject is effort, size or order (`plan`, `play` in `a_run_asks_ten_words_at_most…`, `a_word_only_one_run_can_ask…`, `a_right_answer_sends…`) to a run of one way; update the counts of the ones that stay in both (`the_words_of_a_deleted_book…`, `a_known_word_is_not_asked`).
- [ ] **Step 4:** `cargo test` (whole crate) → pass. `cargo clippy --all-targets -- -D warnings` → clean.
- [ ] **Step 5:** `git commit -m "feat: ask both sides of a word in a review of both ways"`

### Task 4: The mock, the spec

**Files:**

- Modify: `src/lib/ipcMockRecall.ts`, `src/features/recall/RecallRun.tsx` (its doc comment), `docs/SPEC.md` §9.4
- Create: `src/lib/ipcMockRecall.test.ts`

**Interfaces:**

- Consumes: nothing from Rust; mirrors Task 3.
- Produces: the mock's `Run` keeps `first: Map<string, { direction: Direction; right: boolean }>` and `second: Set<string>`; `sized` and `bookDue` take the questions, two a word in both ways.

- [ ] **Step 1: Failing test** `src/lib/ipcMockRecall.test.ts`, with `useMockBackend()` and `recallCommands((_, value) => Promise.resolve(value()))`:

```ts
test("a run of both ways asks each word from both sides and counts it once", async () => {
  // start { ways: "both", effort: null, size: 10 }
  // answer every item right until the summary, keeping wordId and direction
  // 20 items; 10 distinct words; each with both directions; the first 10 distinct
  // summary.right === 10, summary.missed === 0
});

test("a miss on either side is one miss", async () => {
  // size 10, miss every first side, answer every second right
  // summary.right === 0, summary.missed === 10
});

test("a run of one way asks each word once", async () => {
  // { ways: "production", effort: null, size: 10 } → 10 items
});
```

- [ ] **Step 2:** `bun test src/lib/ipcMockRecall.test.ts` → fails (10 items).
- [ ] **Step 3:** Implement in the mock; rewrite its header comment and `RecallRun`'s.
- [ ] **Step 4:** `bun test` → pass. Fix any test of `RecallPanel`, `RecallChoose`, `Today` or `BookHome` that reads the mock's minutes.
- [ ] **Step 5:** `docs/SPEC.md` §9.4, "Una ronda": replace "cada una una vez y en orden aleatorio. Se elige inglés → idioma nativo, al revés, o ambos (alterna según el escalón)." with the rule of the spec (both sides in the run, the second never right after the first, counts once, a miss on either side brings it back tomorrow). In "Calendario": "Un acierto" → an answer of one way, or both sides right in a run of both.
- [ ] **Step 6:** `git commit -m "feat: mirror the two sides of the recall in the mock"`

### Task 5: Check and open the pull request

- [ ] **Step 1:** `bun run check` → every command passes.
- [ ] **Step 2:** Measurement for the PR: on `main`, a run of both ways over 3 words asks 3 questions (`a_run_of_both_ways_asks_every_word_from_both_sides` fails with 3 ≠ 6); on the branch, 6.
- [ ] **Step 3:** Fill `.github/pull_request_template.md`, run `node .github/scripts/check-pr.cjs --branch feat/recall-both-sides --title "feat: ask both sides of a word in a review of both ways" --body-file <file> --files-from-git main`, push, `gh pr create`.
