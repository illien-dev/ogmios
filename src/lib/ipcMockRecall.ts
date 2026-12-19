/**
 * The mock's daily recall: `src-tauri/src/commands/recall.rs` in small. The
 * words finished on the shelf are due until one is answered right; a run
 * asks the words of its effort, as many as it was started for, and a word
 * missed in it is due again for the next run: the mock has no tomorrow. A
 * run of one way asks each word once. A run of both ways asks every word
 * from one side and then each from the other, never the one just answered
 * while another is owed, and the word counts once: it goes a step up only
 * with both sides right, and one down with a miss on either. Its shelf comes
 * with a history: of the words in shelf order, every third from the first
 * was missed three times in its chapter and every third from the second
 * once, so each effort has words. Nothing here reopens a word in its chapter.
 */
import type {
  BookWord,
  Direction,
  PracticeItem,
  Recall,
  RecallAnswer,
  RecallState,
  RecallStep,
  Strength,
  SessionSize,
  Ways,
  WordHint,
} from "@shared/domain";
import type { BookReviews } from "@shared/board";
import type { RecallOptions, RecallPlan, WordEffort } from "@shared/recall";
import { mockBookId } from "./ipcMockBooks";
import { mockLearnedChapters, mockLearnedWords } from "./ipcMockChapters";
import {
  PLAIN,
  PracticeError,
  hintOf,
  isRight,
  itemOf,
  small,
} from "./ipcMockPractice";
import {
  addMockWordMiss,
  mockWordMisses,
  mockWordStep,
  mockWordStrength,
  setMockWordStep,
} from "./ipcMockWords";

/** The sizes a run is offered in, as a chapter's sessions are. */
const SIZES = [10, 20, 40];

/** The side a run first asked a word from, and whether it was right. */
interface First {
  direction: Direction;
  right: boolean;
}

interface Run {
  ways: Ways;
  effort: WordEffort | null;
  /** Words it asks at most; null for every one due. */
  size: number | null;
  /** The words it found right, and the ones it missed: each once. */
  right: number;
  missed: number;
  /** The words it has asked, with how their first side went. */
  first: Map<string, First>;
  /** The words it has asked from their other side too. */
  second: Set<string>;
  /** The word it asked last. */
  last: string | null;
}

let runs: Map<string, Run> = new Map();
/** The words answered right: they are not due again. */
let held: Set<string> = new Set();
/** The side each word began from, the last time it was asked. */
let sides: Map<string, Direction> = new Map();

/** Forgets every run, and every answer. */
export function resetMockRecall(): void {
  runs = new Map();
  held = new Set();
  sides = new Map();
}

/** The learned words the learner has not said they know. */
function learned(): BookWord[] {
  return mockLearnedWords().filter((word) => !word.known);
}

/** The learned words that are due, in the shelf's order. */
function due(): BookWord[] {
  return learned().filter((word) => !held.has(word.lemma));
}

/** Every miss of a word: those of its shelf's history and the recall's. */
function misses(word: BookWord): number {
  const at = learned().findIndex((each) => each.lemma === word.lemma);
  const history = [3, 1, 0][at % 3] ?? 0;
  return history + mockWordMisses(word.lemma);
}

/** How much a word cost: `memory::recall::effort`. */
function effortOf(word: BookWord): WordEffort {
  const count = misses(word);
  if (count >= 3) {
    return "hard";
  }
  return count > 0 ? "mid" : "easy";
}

/** Whether a run asks a word of this effort. */
function ofEffort(word: BookWord, run: Run): boolean {
  return run.effort === null || effortOf(word) === run.effort;
}

/** The due words a run has yet to ask: those of its effort. */
function left(run: Run): BookWord[] {
  return due().filter(
    (word) => !run.first.has(word.lemma) && ofEffort(word, run),
  );
}

/** The other side of a word than this one. */
function other(side: Direction): Direction {
  return side === "recognition" ? "production" : "recognition";
}

/** How many questions a run of these ways asks for `words` words. */
function questions(words: number, ways: Ways): number {
  return ways === "both" ? words * 2 : words;
}

/**
 * The words a run of both ways asked from one side and owes the other: one
 * missed on its first side too, though it counts already.
 */
function owed(run: Run): BookWord[] {
  if (run.ways !== "both") {
    return [];
  }
  return learned().filter(
    (word) => run.first.has(word.lemma) && !run.second.has(word.lemma),
  );
}

/** Seconds an answer of the review takes at the default pace. */
const SECONDS_PER_ANSWER = 8;

/** About how many minutes this many answers take; never none for some. */
function minutesOf(answers: number): number {
  return answers === 0
    ? 0
    : Math.max(1, Math.round((answers * SECONDS_PER_ANSWER) / 60));
}

/**
 * How many due words are of a book, each in the chapter it was first
 * finished in, and about how many minutes they take in a run of both ways,
 * the one its panel starts: two answers each.
 */
function bookDue(bookId: string): BookReviews {
  const of = mockLearnedChapters();
  const count = due().filter(
    (word) => mockBookId(of.get(word.lemma) ?? "") === bookId,
  ).length;
  return { due: count, minutes: minutesOf(questions(count, "both")) };
}

/** How many learned words are due, for the home screen. */
export function mockDueWords(): number {
  return due().length;
}

/** How many questions a run has asked. */
function turn(run: Run): number {
  return run.first.size + run.second.size;
}

/**
 * The side a run first asks a word from. A run of both ways starts a word
 * from the other side than it began from the last time, and one never asked
 * by the turn of the run it is asked on.
 */
function way(word: BookWord, run: Run): Direction {
  if (run.ways !== "both") {
    return run.ways;
  }
  const began = sides.get(word.lemma);
  if (began !== undefined) {
    return other(began);
  }
  return turn(run) % 2 === 0 ? "recognition" : "production";
}

/** The word as a run asks it: in the recall it goes by its key. */
function shown(word: BookWord, direction: Direction): PracticeItem {
  return { ...itemOf(word, direction), wordId: word.lemma };
}

function stepOf(run: Run): RecallStep {
  const rest = left(run);
  const answered = turn(run);
  const room = Math.min(
    Math.max((run.size ?? Number.POSITIVE_INFINITY) - run.first.size, 0),
    rest.length,
  );
  const others = owed(run);
  const [word] = rest;
  if (word !== undefined && room > 0) {
    return {
      type: "item",
      item: shown(word, way(word, run)),
      progress: {
        value: answered,
        total: answered + questions(room, run.ways) + others.length,
      },
    };
  }
  // Never the word just answered while another is owed.
  const next = others.find((each) => each.lemma !== run.last) ?? others[0];
  const began = next === undefined ? undefined : run.first.get(next.lemma);
  if (next !== undefined && began !== undefined) {
    return {
      type: "item",
      item: shown(next, other(began.direction)),
      progress: { value: answered, total: answered + others.length },
    };
  }
  return {
    type: "summary",
    summary: {
      right: run.right,
      missed: run.missed,
      left: due().filter((each) => ofEffort(each, run)).length,
    },
    progress: { value: answered, total: answered },
  };
}

function state(): RecallState {
  const words = learned();
  const strong = (level: Strength): number =>
    words.filter((word) => mockWordStrength(word.lemma) === level).length;
  return {
    due: due().length,
    fresh: strong("new"),
    settling: strong("settling"),
    firm: strong("firm"),
  };
}

function options(ways: Ways): RecallOptions {
  /** A size of `count` words, with about how long it takes in these ways. */
  const sized = (size: number | null, count: number): SessionSize => ({
    size,
    words: count,
    minutes: minutesOf(questions(count, ways)),
  });
  const words = due();
  return {
    efforts: (["hard", "mid", "easy"] as const).map((effort) => {
      const count = words.filter((word) => effortOf(word) === effort).length;
      return {
        effort,
        due: count,
        sizes: [
          ...SIZES.filter((size) => count > size).map((size) =>
            sized(size, size),
          ),
          sized(null, count),
        ],
      };
    }),
    all: sized(null, words.length),
  };
}

function start(plan: RecallPlan): Recall {
  const id = `recall-${String(runs.size + 1)}`;
  const run: Run = {
    ...plan,
    right: 0,
    missed: 0,
    first: new Map(),
    second: new Set(),
    last: null,
  };
  runs.set(id, run);
  return { id, step: stepOf(run) };
}

/** A word a run is asking: the side, and its first one when this is not it. */
interface Asking {
  run: Run;
  word: BookWord;
  direction: Direction;
  first: First | null;
}

/** The word a run is asking by this key: due, or owed its other side. */
function asking(sittingId: string, key: string): Asking {
  const run = runs.get(sittingId);
  if (run === undefined) {
    throw new PracticeError("notFound", "recall not found");
  }
  const first = run.first.get(key);
  const again = owed(run).find((candidate) => candidate.lemma === key);
  if (first !== undefined && again !== undefined) {
    return { run, word: again, direction: other(first.direction), first };
  }
  const word = left(run).find((candidate) => candidate.lemma === key);
  if (word === undefined) {
    throw new PracticeError("invalid", "this word is not being asked");
  }
  return { run, word, direction: way(word, run), first: null };
}

/** The hint to a word a run is asking. */
function hint(sittingId: string, key: string, letters: number): WordHint {
  const { word, direction } = asking(sittingId, key);
  return hintOf(word, direction, letters);
}

/** The word goes a step up, or one down with a miss: it counts once a run. */
function settle(run: Run, key: string, correct: boolean): void {
  const step = mockWordStep(key);
  if (correct) {
    held.add(key);
    run.right += 1;
    setMockWordStep(key, step + 1);
  } else {
    run.missed += 1;
    addMockWordMiss(key);
    setMockWordStep(key, Math.max(step - 1, 0));
  }
}

/**
 * An empty answer is "I don't know": a miss like any other. A right one
 * given after a hint is a helped one. A word asked from both sides counts
 * by one of its two answers (`memory::recall::counts`): a first side missed
 * at once, and one answered right by what its other side comes to.
 */
function answer(
  sittingId: string,
  key: string,
  text: string,
  hinted = false,
): RecallAnswer {
  const { run, word, direction, first } = asking(sittingId, key);
  const correct = isRight(word, direction, text);
  run.last = key;
  if (first === null) {
    run.first.set(key, { direction, right: correct });
    sides.set(key, direction);
  } else {
    run.second.add(key);
  }
  if (run.ways !== "both" || (first?.right ?? !correct)) {
    settle(run, key, correct);
  }
  return {
    correct,
    accepted: small(
      direction === "recognition" ? word.translations : [word.lemma],
    ),
    step: stepOf(run),
    answerId: turn(run),
    ...PLAIN,
    helped: correct && hinted,
  };
}

function arg(args: unknown, key: string): string {
  return String((args as Record<string, unknown>)[key]);
}

type After = <T>(ms: number, value: () => T) => Promise<T>;

export function recallCommands(
  after: After,
): Record<string, (args: unknown) => Promise<unknown>> {
  return {
    recall_state: () => after(120, state),
    book_due: (args) => after(100, () => bookDue(arg(args, "bookId"))),
    recall_options: (args) =>
      after(100, () => options((args as { ways: Ways }).ways)),
    start_recall: (args) =>
      after(150, () => start((args as { plan: RecallPlan }).plan)),
    answer_recall: (args) =>
      after(80, () =>
        answer(
          arg(args, "sittingId"),
          arg(args, "wordId"),
          arg(args, "answer"),
          (args as { tries?: { hinted?: boolean } }).tries?.hinted === true,
        ),
      ),
    hint_recall: (args) =>
      after(60, () =>
        hint(
          arg(args, "sittingId"),
          arg(args, "wordId"),
          Number(arg(args, "asked")),
        ),
      ),
  };
}
