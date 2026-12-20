import { describe, expect, test } from "bun:test";
import type {
  Direction,
  PracticeItem,
  Recall,
  RecallAnswer,
  RecallStep,
  RecallSummary,
  Ways,
} from "@shared/domain";
import type { BookReviews } from "@shared/board";
import type { RecallOptions } from "@shared/recall";
import { useMockBackend } from "@/test/mockBackend";
import { english } from "./ipcMockAsking";
import { mockBookId } from "./ipcMockBooks";
import {
  mockLearnedChapters,
  mockLearnedWords,
  seedMockReadiness,
} from "./ipcMockChapters";
import { recallCommands } from "./ipcMockRecall";
import { mockWordMisses, mockWordStep } from "./ipcMockWords";

const commands = recallCommands((_, value) => Promise.resolve(value()));

async function call<T>(name: string, args: unknown): Promise<T> {
  const command = commands[name];
  if (command === undefined) {
    throw new Error(`no command ${name}`);
  }
  return (await command(args)) as T;
}

/** The right answer to a word, whichever way it is asked. */
function right(item: PracticeItem): string {
  const word = mockLearnedWords().find((each) => each.lemma === item.wordId);
  if (word === undefined) {
    throw new Error(`no word ${item.wordId}`);
  }
  const accepted =
    item.direction === "production" ? english(word) : word.translations;
  return accepted[0] ?? "";
}

/** One question of a run: the word, and the side it was asked from. */
type Asked = [key: string, side: Direction];

/**
 * A run of every word due answered to its summary, the answer of each turn
 * right or not as `hit` says; every question, in order.
 */
async function play(
  ways: Ways,
  hit: (turn: number) => boolean,
): Promise<{ asked: Asked[]; total: number; summary: RecallSummary }> {
  const run = await call<Recall>("start_recall", {
    plan: { ways, effort: null, size: null },
  });
  const asked: Asked[] = [];
  let step: RecallStep = run.step;
  const { total } = step.progress;
  while (step.type === "item") {
    const { item } = step;
    const answered: RecallAnswer = await call("answer_recall", {
      sittingId: run.id,
      wordId: item.wordId,
      answer: hit(asked.length) ? right(item) : "nope",
    });
    expect(answered.correct).toBe(hit(asked.length));
    asked.push([item.wordId, item.direction]);
    step = answered.step;
  }
  return { asked, total, summary: step.summary };
}

describe("the mock's daily recall", () => {
  useMockBackend();

  test("a run of both ways asks each word from both sides and counts it once", async () => {
    seedMockReadiness();
    const words = mockLearnedWords().filter((word) => !word.known).length;
    expect(words).toBeGreaterThan(2);

    const { asked, total, summary } = await play("both", () => true);
    expect(total).toBe(words * 2);
    expect(asked).toHaveLength(words * 2);
    const first = asked.slice(0, words);
    const second = asked.slice(words);
    expect(new Set(first.map(([key]) => key)).size).toBe(words);
    // Towards English first, then from English.
    expect(first.every(([, side]) => side === "production")).toBe(true);
    for (const [key] of first) {
      const again = second.filter(([other]) => other === key);
      expect(again).toEqual([[key, "recognition"]]);
    }
    // The second side never comes right after its first.
    expect(first.at(-1)?.[0]).not.toBe(second[0]?.[0]);
    expect(summary).toEqual({ right: words, missed: 0, left: 0 });
    for (const [key] of first) {
      expect(mockWordStep(key)).toBe(1);
    }
  });

  test("a miss on either side is one miss", async () => {
    seedMockReadiness();
    const words = mockLearnedWords().filter((word) => !word.known).length;
    // Every first side missed, every second right.
    const { asked, summary } = await play("both", (turn) => turn >= words);
    expect(asked).toHaveLength(words * 2);
    expect(summary.right).toBe(0);
    expect(summary.missed).toBe(words);
    for (const [key] of asked) {
      expect(mockWordMisses(key)).toBe(1);
      expect(mockWordStep(key)).toBe(0);
    }
  });

  test("a word right on one side and missed on the other does not go up", async () => {
    seedMockReadiness();
    const words = mockLearnedWords().filter((word) => !word.known).length;
    const { asked, summary } = await play("both", (turn) => turn < words);
    expect(summary).toEqual({ right: 0, missed: words, left: words });
    for (const [key] of asked) {
      expect(mockWordMisses(key)).toBe(1);
      expect(mockWordStep(key)).toBe(0);
    }
  });

  test("a run of one way asks each word once", async () => {
    seedMockReadiness();
    const words = mockLearnedWords().filter((word) => !word.known).length;
    const { asked, total, summary } = await play("production", () => true);
    expect(total).toBe(words);
    expect(asked).toHaveLength(words);
    expect(asked.every(([, side]) => side === "production")).toBe(true);
    expect(summary).toEqual({ right: words, missed: 0, left: 0 });
  });

  test("a run of both ways takes the time of two answers a word", async () => {
    seedMockReadiness();
    const words = mockLearnedWords().filter((word) => !word.known);
    const minutes = (answers: number): number =>
      Math.max(1, Math.round((answers * 8) / 60));

    const both = await call<RecallOptions>("recall_options", { ways: "both" });
    expect(both.all).toEqual({
      size: null,
      words: words.length,
      minutes: minutes(words.length * 2),
    });
    const one = await call<RecallOptions>("recall_options", {
      ways: "recognition",
    });
    expect(one.all.minutes).toBe(minutes(words.length));

    // The book's panel starts a run of both ways.
    const [chapter] = mockLearnedChapters().values();
    const bookId = mockBookId(chapter ?? "");
    const book = await call<BookReviews>("book_due", { bookId });
    expect(book.due).toBeGreaterThan(0);
    expect(book.minutes).toBe(minutes(book.due * 2));
  });
});
