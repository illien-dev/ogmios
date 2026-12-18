import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useScreenLeaving } from "@/lib/motion";
import type { BookWord, ChapterWords } from "@shared/domain";
import { CountUp } from "@/components/motion/CountUp";
import { Presence } from "@/components/motion/Presence";
import { Reveal } from "@/components/motion/Reveal";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { errorMessage } from "@/lib/errors";
import {
  getChapterWords,
  labelWords,
  restartSorting,
  setWordKnown,
  setWordSorted,
} from "@/lib/ipc";
import {
  SittingEnd,
  SittingFrame,
  SittingStage,
  SittingWait,
} from "./SittingParts";
import { Tally } from "./Tally";
import { TriageCard } from "./TriageCard";

/** The key a choice answers to, shown on its button. */
export function Key({ children }: { children: string }): ReactNode {
  return (
    <kbd
      aria-hidden
      className="grid h-6 min-w-6 place-items-center rounded-sm border border-line-strong bg-canvas px-1 font-mono text-xs font-medium text-ink-soft"
    >
      {children}
    </kbd>
  );
}

/** The words of the chapter still to learn: the ones a sorting goes through. */
function open(found: ChapterWords): BookWord[] {
  return found.words.filter((word) => !word.done && !word.known);
}

/** The cards as they are, each with what Rust says it is shown as now. */
export function renewed(shown: BookWord[], found: ChapterWords): BookWord[] {
  const now = new Map(found.words.map((each) => [each.id, each]));
  return shown.map((word) => {
    const fresh = now.get(word.id);
    return fresh === undefined
      ? word
      : { ...word, translations: fresh.translations, verbForm: fresh.verbForm };
  });
}

/** Names what is on the screen: the cards are one step, however many go by. */
function stageOf(words: BookWord[] | null, word: BookWord | undefined): string {
  if (words === null) {
    return "wait";
  }
  return word === undefined ? "end" : "cards";
}

interface TriageRunProps {
  chapterId: string;
  /** To practising the words left to learn. */
  onPractise: () => void;
  /** Leaving, at any moment or from the summary. */
  onDone: () => void;
}

/**
 * The chapter's open words as cards, one at a time, to clear the list fast:
 * the word, its translations under it in the form the book has it in
 * (`TriageCard`), and two keys. A (or ←) marks the word
 * as known, D (or →) leaves it to learn, and each is kept at once: leaving
 * keeps every mark, and the next sorting starts at the first word that has
 * none. Z (or Backspace) goes back a word and takes its mark with it; Escape
 * leaves. A list gone through to its end offers another pass over the words
 * left to learn.
 */
export function TriageRun({
  chapterId,
  onPractise,
  onDone,
}: TriageRunProps): ReactNode {
  const { t } = useTranslation();
  const leaving = useScreenLeaving();
  /** The words to learn, as they stood on the way in or at the last pass. */
  const [words, setWords] = useState<BookWord[] | null>(null);
  /** Whether each word gone through this time was marked as known, in order. */
  const [marks, setMarks] = useState<boolean[]>([]);
  /** The words of the chapter already known when `words` was taken. */
  const [knownBefore, setKnownBefore] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  /** A mark is on its way to Rust: the keys wait for it. */
  const busy = useRef(false);

  /** Starts over from the chapter as Rust holds it. */
  const take = (found: ChapterWords): void => {
    setWords(open(found));
    setKnownBefore(found.words.filter((each) => each.known).length);
    setMarks([]);
  };

  useEffect(() => {
    let live = true;
    getChapterWords(chapterId)
      .then((found) => {
        if (live) {
          take(found);
        }
      })
      .catch((error: unknown) => {
        if (live) {
          setFailure(errorMessage(error));
        }
      });
    // A verb whose translations were never put in its form is shown in its
    // base form until a labelling run says them: the cards take them once it
    // is over, the marks untouched. A run already under way is waited for.
    const relabel = async (): Promise<void> => {
      await labelWords(chapterId).catch(() => 0);
      const found = await getChapterWords(chapterId).catch(() => null);
      if (found !== null && live) {
        setWords((shown) => shown && renewed(shown, found));
      }
    };
    void relabel();
    return () => {
      live = false;
    };
  }, [chapterId]);

  /** The words an earlier sorting left to learn: this one starts after them. */
  const before = words?.filter((each) => each.sorted).length ?? 0;
  const queue = words?.filter((each) => !each.sorted);
  const word = queue?.[marks.length];

  /** Has Rust keep a change, one at a time, then moves the cards. */
  const settle = async (
    write: () => Promise<ChapterWords>,
    move: (found: ChapterWords) => void,
  ): Promise<void> => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setFailure(null);
    try {
      move(await write());
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      busy.current = false;
    }
  };

  /** Keeps or takes back the mark of `target`: known, or left to learn. */
  const mark = (
    target: BookWord,
    known: boolean,
    on: boolean,
    next: boolean[],
  ): void => {
    void settle(
      () =>
        known ? setWordKnown(target.id, on) : setWordSorted(target.id, on),
      () => {
        setMarks(next);
      },
    );
  };

  const decide = (known: boolean): void => {
    if (word !== undefined) {
      mark(word, known, true, [...marks, known]);
    }
  };

  const undo = (): void => {
    const last = queue?.[marks.length - 1];
    if (last !== undefined) {
      mark(last, marks.at(-1) === true, false, marks.slice(0, -1));
    }
  };

  const again = (): void => {
    void settle(() => restartSorting(chapterId), take);
  };

  useEffect(() => {
    if (leaving) {
      return;
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "a" || key === "arrowleft") {
        decide(true);
      } else if (key === "d" || key === "arrowright") {
        decide(false);
      } else if (key === "z" || key === "backspace") {
        undo();
      } else if (key === "escape") {
        onDone();
      } else {
        return;
      }
      event.preventDefault();
    };
    globalThis.addEventListener("keydown", onKey);
    return () => {
      globalThis.removeEventListener("keydown", onKey);
    };
  });

  const undoButton = (
    <Button
      variant="ghost"
      size="sm"
      disabled={marks.length === 0}
      icon={<Key>Z</Key>}
      onClick={undo}
    >
      {t("books.chapter.undo")}
    </Button>
  );

  const failed = (
    <Presence>
      {failure !== null && (
        <Notice key="failure" tone="danger">
          {t("common.error", { message: failure })}
        </Notice>
      )}
    </Presence>
  );

  const body = (): ReactNode => {
    if (words === null) {
      return <SittingWait failure={failure} />;
    }
    const marked = marks.filter(Boolean).length;
    const known = knownBefore + marked;
    const left = before + marks.length - marked;
    if (word === undefined) {
      const back = { label: t("books.refresh.back"), onChoose: onDone };
      return (
        <SittingEnd
          title={t("books.triage.summary")}
          lead={
            marks.length > 0
              ? t("books.triage.knew", { count: known })
              : t("books.triage.finished")
          }
          rest={
            left > 0
              ? t("books.chapter.wordCount", { count: left })
              : t("books.triage.noneLeft")
          }
          first={
            left > 0
              ? { label: t("books.chapter.practise"), onChoose: onPractise }
              : back
          }
          other={left > 0 ? back : null}
          notice={
            <div key="actions" className="flex flex-col items-center gap-3">
              <div className="flex gap-2">
                <Presence>
                  {left > 0 && (
                    <Reveal key="again" kind="fade">
                      <Button variant="ghost" size="sm" onClick={again}>
                        {t("books.triage.again")}
                      </Button>
                    </Reveal>
                  )}
                  {marks.length > 0 && (
                    <Reveal key="undo" kind="fade">
                      {undoButton}
                    </Reveal>
                  )}
                </Presence>
              </div>
              {failed}
            </div>
          }
        />
      );
    }
    return (
      <div className="grid h-full place-items-center px-10">
        <div className="flex w-full max-w-lg flex-col items-center gap-8">
          <div className="flex w-full justify-between px-2">
            <Tally dot="bg-known">
              <CountUp
                value={known}
                format={(count) => t("books.triage.known", { count })}
              />
            </Tally>
            <Tally dot="bg-book">
              <CountUp
                value={left}
                format={(count) => t("books.triage.toLearn", { count })}
              />
            </Tally>
          </div>
          <div className="relative w-full">
            <Presence swap>
              <Reveal
                key={word.id}
                kind="scale"
                className="flex w-full flex-col items-center gap-3 rounded-2xl glass px-8 py-12 text-center"
              >
                <TriageCard
                  word={word}
                  position={`${String(before + marks.length + 1)} / ${String(words.length)}`}
                />
              </Reveal>
            </Presence>
          </div>
          <div className="grid w-full grid-cols-2 gap-3">
            <Button
              variant="known"
              size="lg"
              aria-keyshortcuts="A ArrowLeft"
              icon={<Key>A</Key>}
              onClick={() => {
                decide(true);
              }}
            >
              {t("books.chapter.known")}
            </Button>
            <Button
              variant="learn"
              size="lg"
              aria-keyshortcuts="D ArrowRight"
              onClick={() => {
                decide(false);
              }}
            >
              {t("books.triage.unknown")}
              <Key>D</Key>
            </Button>
          </div>
          {undoButton}
          <div aria-live="polite">{failed}</div>
        </div>
      </div>
    );
  };

  return (
    <SittingFrame
      leave={t("books.triage.leave")}
      progress={
        words === null
          ? null
          : { value: before + marks.length, total: words.length }
      }
      onClose={onDone}
    >
      <SittingStage step={stageOf(words, word)}>{body()}</SittingStage>
    </SittingFrame>
  );
}
