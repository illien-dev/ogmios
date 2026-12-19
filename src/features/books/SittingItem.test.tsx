import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UserEvent } from "@testing-library/user-event";
import { MotionGlobalConfig } from "motion/react";
import type { PracticeItem, ShownSentence, WordHint } from "@shared/domain";
import { SpeechProvider } from "@/features/speech/speech";
import * as chimes from "@/lib/chime";
import * as ipc from "@/lib/ipc";
import { seedMockReadiness } from "@/lib/ipcMockChapters";
import { mockSpoken, resetMockSpeech } from "@/lib/ipcMockSpeech";
import { useMockBackend } from "@/test/mockBackend";
import { RefreshRun } from "./RefreshRun";
import { SittingItem } from "./SittingItem";
import type { Checked } from "./SittingItem";

const SENTENCE: ShownSentence = {
  id: "s1",
  text: "She stirred the soup.",
  translation: "Removió la sopa.",
  book: false,
};

/** "stirred", asked for in English with its sentence blanked. */
const BLANKED: PracticeItem = {
  wordId: "w1",
  direction: "production",
  prompt: "removió",
  partOfSpeech: "verb",
  context: [
    { text: "She ", marked: false },
    { text: "", marked: true },
    { text: " the soup.", marked: false },
  ],
  nativeContext: null,
  sentenceId: "s1",
  verbForm: "past",
  irregular: false,
};

/** The same word shown in its sentence, to be translated. */
const SHOWN: PracticeItem = {
  ...BLANKED,
  direction: "recognition",
  prompt: "stirred",
  context: [
    { text: "She ", marked: false },
    { text: "stirred", marked: true },
    { text: " the soup.", marked: false },
  ],
};

const PLAIN = { again: false, helped: false, exact: null, sentence: SENTENCE };

interface Stage {
  /** Every answer sent, with whether it was the second try. */
  sent: Array<[string, boolean]>;
  /** The steps the item went on to. */
  went: unknown[];
}

/** The item on the screen, answered by `check`. */
function stage(
  item: PracticeItem,
  check: (answer: string, second: boolean, rung: number) => Checked,
  bad: (() => Promise<unknown>) | null = null,
): Stage {
  const held: Stage = { sent: [], went: [] };
  render(
    <SittingItem
      nativeLang="es"
      item={item}
      check={(answer, second, _hinted, rung) => {
        held.sent.push([answer, second]);
        return Promise.resolve(check(answer, second, rung));
      }}
      know={null}
      dispute={null}
      notice={null}
      onDispute={null}
      bad={bad}
      onNext={(step) => {
        held.went.push(step);
      }}
    />,
  );
  return held;
}

describe("a hint on a word", () => {
  useMockBackend();

  /** "stir", asked on its own: no sentence comes with it. */
  const BARE: PracticeItem = { ...SHOWN, context: null, sentenceId: null };
  /** The first hint: the sentence the word was asked without, alone. */
  const SENTENCE_ONLY: WordHint = {
    mask: null,
    context: [
      { text: "She ", marked: false },
      { text: "stirred", marked: true },
      { text: " the soup.", marked: false },
    ],
    more: true,
  };
  const LENGTH: WordHint = { ...SENTENCE_ONLY, mask: "_______" };
  const LETTER: WordHint = { ...SENTENCE_ONLY, mask: "r______", more: false };

  /** The bare word on the screen; what was asked for and what was sent. */
  function hinted(): { asked: number[]; sent: Array<[string, boolean]> } {
    const held = {
      asked: [] as number[],
      sent: [] as Array<[string, boolean]>,
    };
    render(
      <SittingItem
        nativeLang="es"
        item={BARE}
        check={(answer, _second, withHint) => {
          held.sent.push([answer, withHint]);
          return Promise.resolve({
            ...PLAIN,
            correct: true,
            accepted: ["remover"],
            step: "next",
            helped: withHint,
            sentence: null,
          });
        }}
        hint={(asked) => {
          held.asked.push(asked);
          return Promise.resolve([SENTENCE_ONLY, LENGTH][asked] ?? LETTER);
        }}
        know={null}
        dispute={null}
        notice={null}
        onDispute={null}
        onNext={() => null}
      />,
    );
    return held;
  }

  test("gives the sentence, then the length, then one more letter, and the answer is a helped one", async () => {
    const user = userEvent.setup();
    const held = hinted();
    const field = screen.getByLabelText("Your translation");
    // The word and nothing else, until a hint is asked for.
    expect(document.querySelector("mark")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Hint" }));
    expect(
      await screen.findByText("stirred", { selector: "mark" }),
    ).toBeVisible();
    expect(document.querySelector("[data-mask]")).toBeNull();
    expect(field).toHaveFocus();

    // Alt+H from the field asks for the next one: how long the answer is.
    expect(screen.getByRole("button", { name: "Hint" })).toBeEnabled();
    await user.keyboard("{Alt>}h{/Alt}");
    expect(await screen.findByText("_______")).toBeInTheDocument();
    expect(screen.getByText("stirred", { selector: "mark" })).toBeVisible();

    // Then one more letter; then there is no more.
    await user.click(screen.getByRole("button", { name: "One more letter" }));
    expect(await screen.findByText("r______")).toBeInTheDocument();
    expect(held.asked).toEqual([0, 1, 2]);
    expect(
      screen.getByRole("button", { name: "One more letter" }),
    ).toBeDisabled();
    await user.keyboard("{Alt>}h{/Alt}");
    expect(held.asked).toEqual([0, 1, 2]);
    expect(field).toHaveValue("");

    await user.type(field, "remover{Enter}");
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    expect(held.sent).toEqual([["remover", true]]);
    // Once answered the hint is gone: the verdict says it all.
    expect(screen.queryByText("r______")).not.toBeInTheDocument();
    cleanup();
  });

  test("a verb called by its base form is asked for in that form on its own, and its sentence stays hidden", async () => {
    const user = userEvent.setup();
    const asked: number[] = [];
    render(
      <SittingItem
        nativeLang="es"
        item={{ ...BARE, verbForm: "base" }}
        check={(_answer, second) =>
          Promise.resolve(
            second
              ? { ...PLAIN, correct: true, accepted: ["remover"], step: "next" }
              : {
                  ...PLAIN,
                  correct: false,
                  accepted: [],
                  step: null,
                  again: true,
                },
          )
        }
        hint={(count) => {
          asked.push(count);
          return Promise.resolve(SENTENCE_ONLY);
        }}
        know={null}
        dispute={null}
        notice={null}
        onDispute={null}
        onNext={() => null}
      />,
    );
    const field = screen.getByLabelText("Your translation");
    await user.type(field, "removido{Enter}");
    expect(
      await screen.findByText(/I'm after its base form/u),
    ).toHaveTextContent(
      "That's the word, but I'm after its base form: the infinitive. Try once more.",
    );
    // The sentence has the word in another form: it would point the wrong way.
    expect(asked).toEqual([]);
    expect(document.querySelector("mark")).toBeNull();
    await user.clear(field);
    await user.type(field, "remover{Enter}");
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    cleanup();
  });

  test("a verb shown in its form and answered in another is asked for in that form", async () => {
    const user = userEvent.setup();
    render(
      <SittingItem
        nativeLang="es"
        item={{
          ...BARE,
          direction: "production",
          prompt: "jurado",
          verbForm: "pastParticiple",
        }}
        check={(_answer, second) =>
          Promise.resolve(
            second
              ? { ...PLAIN, correct: true, accepted: ["sworn"], step: "next" }
              : {
                  ...PLAIN,
                  correct: false,
                  accepted: [],
                  step: null,
                  again: true,
                },
          )
        }
        know={null}
        dispute={null}
        notice={null}
        onDispute={null}
        onNext={() => null}
      />,
    );
    expect(screen.getByText("past participle")).toBeInTheDocument();
    const field = screen.getByLabelText("Your translation");
    await user.type(field, "swear{Enter}");
    expect(
      await screen.findByText(
        "That's the word, but not in the form I'm asking for. Try once more.",
      ),
    ).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, "sworn{Enter}");
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    cleanup();
  });

  test("Alt+N from the field says the word is not known, and both keys show on their buttons", async () => {
    const user = userEvent.setup();
    const held = hinted();
    const hint = screen.getByRole("button", { name: "Hint" });
    const unknown = screen.getByRole("button", { name: "I don't know" });
    expect(hint).toHaveTextContent("Alt+H");
    expect(hint).toHaveAttribute("aria-keyshortcuts", "Alt+H");
    expect(unknown).toHaveTextContent("Alt+N");
    expect(unknown).toHaveAttribute("aria-keyshortcuts", "Alt+N");

    await user.click(screen.getByLabelText("Your translation"));
    await user.keyboard("{Alt>}n{/Alt}");
    expect(await screen.findByRole("button", { name: "Next" })).toBeVisible();
    expect(held.sent).toEqual([["", false]]);
    cleanup();
  });

  test("an answer given without one says so, and no hint is offered where none is given", async () => {
    const user = userEvent.setup();
    const held = hinted();
    await user.type(
      screen.getByLabelText("Your translation"),
      "remover{Enter}",
    );
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    expect(held.sent).toEqual([["remover", false]]);
    cleanup();

    stage(BARE, () => ({ ...PLAIN, correct: true, accepted: [], step: "x" }));
    expect(screen.queryByRole("button", { name: "Hint" })).toBeNull();
    cleanup();
  });
});

describe("a word asked with a sentence of its bank", () => {
  useMockBackend();

  test("the word in the wrong form gets one more try, in amber", async () => {
    const user = userEvent.setup();
    const held = stage(BLANKED, (answer, second) =>
      answer === "stirred"
        ? {
            ...PLAIN,
            correct: true,
            accepted: ["stirred"],
            step: "next",
            helped: second,
          }
        : {
            ...PLAIN,
            correct: false,
            accepted: [],
            step: "same",
            again: true,
            sentence: null,
          },
    );
    const field = screen.getByLabelText("Your translation");
    await user.type(field, "stir{Enter}");
    expect(
      await screen.findByText(
        "That's the word, but not the form this sentence needs. Try once more.",
      ),
    ).toBeInTheDocument();
    // No verdict yet: the field is still the learner's, and nothing went on.
    expect(field).toHaveFocus();
    expect(field).not.toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

    await user.clear(field);
    await user.type(field, "stirred{Enter}");
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    expect(held.sent).toEqual([
      ["stir", false],
      ["stirred", true],
    ]);
    // The sentence whole, what it says, and where it is from.
    expect(screen.getByText("She stirred the soup.")).toBeInTheDocument();
    expect(screen.getByText("Removió la sopa.")).toBeInTheDocument();
    expect(screen.getByText("Example")).toBeInTheDocument();

    await user.keyboard("{Enter}");
    expect(held.went).toEqual(["next"]);
  });

  test("a try that is no answer yet sounds as partial, and the next its own verdict", async () => {
    const user = userEvent.setup();
    const chime = spyOn(chimes, "chime");
    stage(BLANKED, (answer, second) =>
      answer === "stirred"
        ? {
            ...PLAIN,
            correct: true,
            accepted: ["stirred"],
            step: "next",
            helped: second,
          }
        : {
            ...PLAIN,
            correct: false,
            accepted: [],
            step: "same",
            again: true,
            sentence: null,
          },
    );
    const field = screen.getByLabelText("Your translation");
    await user.type(field, "stir{Enter}");
    await screen.findByText(
      "That's the word, but not the form this sentence needs. Try once more.",
    );
    expect(chime.mock.calls).toEqual([["partial"]]);

    await user.clear(field);
    await user.type(field, "stirred{Enter}");
    await screen.findByText("Right.");
    expect(chime.mock.calls).toEqual([["partial"], ["partial"]]);
    chime.mockRestore();
  });

  test("another word for what was shown gets one more try, with what tells them apart", async () => {
    const user = userEvent.setup();
    const asked: number[] = [];
    const sent: Array<[string, boolean, boolean]> = [];
    render(
      <SittingItem
        nativeLang="es"
        item={{ ...BLANKED, context: null }}
        check={(answer, second, withHint) => {
          sent.push([answer, second, withHint]);
          return Promise.resolve({
            ...PLAIN,
            correct: second,
            accepted: second ? ["stirred"] : [],
            step: "next",
            again: !second,
            another: second
              ? null
              : {
                  hint: {
                    mask: "s______",
                    context: BLANKED.context,
                    more: true,
                  },
                  asked: 2,
                },
            helped: second,
          });
        }}
        hint={(count) => {
          asked.push(count);
          return Promise.resolve({
            mask: "st_____",
            context: BLANKED.context,
            more: true,
          });
        }}
        know={null}
        dispute={null}
        notice={null}
        onDispute={null}
        onNext={() => null}
      />,
    );
    const field = screen.getByLabelText("Your translation");
    await user.type(field, "mixed{Enter}");
    expect(
      await screen.findByText(
        "That's right, but I'm after another word here. Try once more.",
      ),
    ).toBeInTheDocument();
    // The sentence and the first letter came with the verdict: none asked.
    expect(screen.getByText(/the soup\./)).toBeVisible();
    expect(screen.getByText("s______")).toBeVisible();
    expect(asked).toEqual([]);
    expect(field).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

    // The hint asked for next is the one after it.
    await user.keyboard("{Alt>}h{/Alt}");
    expect(await screen.findByText("st_____")).toBeVisible();
    expect(asked).toEqual([3]);

    await user.clear(field);
    await user.type(field, "stirred{Enter}");
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    expect(sent).toEqual([
      ["mixed", false, false],
      ["stirred", true, true],
    ]);
  });

  test("the wrong form of a word asked without its sentence brings the sentence, blanked", async () => {
    const user = userEvent.setup();
    const asked: number[] = [];
    const sent: Array<[string, boolean, boolean]> = [];
    render(
      <SittingItem
        nativeLang="es"
        item={{ ...BLANKED, context: null }}
        check={(answer, second, withHint) => {
          sent.push([answer, second, withHint]);
          return Promise.resolve({
            ...PLAIN,
            correct: second,
            accepted: second ? ["stirred"] : [],
            step: "next",
            again: !second,
            helped: second,
          });
        }}
        hint={(count) => {
          asked.push(count);
          return Promise.resolve({
            mask: null,
            context: BLANKED.context,
            more: true,
          });
        }}
        know={null}
        dispute={null}
        notice={null}
        onDispute={null}
        onNext={() => null}
      />,
    );
    const field = screen.getByLabelText("Your translation");
    expect(screen.queryByText(/the soup\./)).toBeNull();
    await user.type(field, "stir{Enter}");
    // "This sentence" is on the screen for the second try.
    expect(await screen.findByText(/the soup\./)).toBeVisible();
    expect(asked).toEqual([0]);
    expect(field).toHaveFocus();

    await user.clear(field);
    await user.type(field, "stirred{Enter}");
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    expect(sent).toEqual([
      ["stir", false, false],
      ["stirred", true, true],
    ]);
    cleanup();
  });

  test("another form of the translation is right, and the form of the sentence is pointed out", async () => {
    const user = userEvent.setup();
    stage(SHOWN, () => ({
      ...PLAIN,
      correct: true,
      accepted: ["removió", "agitó"],
      step: "next",
      exact: "removió",
      sentence: { ...SENTENCE, book: true },
    }));
    await user.keyboard("removía{Enter}");
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    // Every translation shows, the ones the learner did not give too.
    expect(screen.getByText("Accepted: removió, agitó")).toBeInTheDocument();
    expect(screen.getByText("In this sentence:")).toBeInTheDocument();
    expect(document.querySelector("[data-exact]")?.textContent).toBe("removió");
    expect(screen.getByText("From the book")).toBeInTheDocument();
    // Nowhere to call it bad from: this screen does not offer it.
    expect(screen.queryByRole("button", { name: "Bad sentence" })).toBeNull();
  });

  test("the base translation of a word in another form gets one more try, told the form asked for", async () => {
    const user = userEvent.setup();
    const held = stage({ ...SHOWN, context: null }, (_, second) =>
      second
        ? { ...PLAIN, correct: true, accepted: ["removió"], step: "next" }
        : {
            correct: false,
            accepted: [],
            step: null,
            again: true,
            askedForm: "past",
          },
    );
    // Nothing is pointed at until an answer came in another form.
    expect(document.querySelector("[data-pointed]")).toBeNull();
    await user.keyboard("remover{Enter}");
    // The sentence asks nothing: the form the card shows does.
    expect(await screen.findByText(/I'm after it in the/u)).toHaveTextContent(
      "That's the word, but I'm after it in the past simple. Try once more.",
    );
    expect(screen.queryByText(/this sentence needs/u)).toBeNull();
    expect(document.querySelector("[data-pointed]")?.textContent).toBe(
      "past simple",
    );
    await user.clear(screen.getByLabelText("Your translation"));
    await user.keyboard("removió{Enter}");
    expect(await screen.findByText(/Right/u)).toBeInTheDocument();
    expect(held.sent).toEqual([
      ["remover", false],
      ["removió", true],
    ]);
  });

  test("an -ing form given as an infinitive is told a gerund is asked for, and what one is", async () => {
    const user = userEvent.setup();
    const ing: PracticeItem = {
      ...SHOWN,
      context: null,
      prompt: "stirring",
      verbForm: "ing",
    };
    stage(ing, () => ({
      correct: false,
      accepted: [],
      step: null,
      again: true,
      askedForm: "ing",
    }));
    await user.keyboard("remover{Enter}");
    expect(await screen.findByText(/I'm after it in the/u)).toHaveTextContent(
      "That's the word, but I'm after it in the -ing form: the gerund. Try once more.",
    );
    expect(document.querySelector("[data-pointed]")?.textContent).toBe(
      "-ing form",
    );
    // The term is said in plain words to whoever asks, and gives no answer.
    await user.hover(screen.getByRole("button", { name: "gerund" }));
    const hint = await screen.findByRole("tooltip");
    expect(hint).toHaveTextContent(/-ando or -iendo/u);
    expect(hint).not.toHaveTextContent(/remov/u);
  });

  test("a gerund is only named to a learner whose language has it explained", async () => {
    const user = userEvent.setup();
    render(
      <SittingItem
        nativeLang="pt"
        item={{ ...SHOWN, context: null, prompt: "stirring", verbForm: "ing" }}
        check={() =>
          Promise.resolve({
            correct: false,
            accepted: [],
            step: null,
            again: true,
            askedForm: "ing" as const,
          })
        }
        know={null}
        dispute={null}
        notice={null}
        onDispute={null}
        onNext={() => null}
      />,
    );
    await user.keyboard("mexer{Enter}");
    expect(await screen.findByText(/I'm after it in the/u)).toHaveTextContent(
      "That's the word, but I'm after it in the -ing form. Try once more.",
    );
    expect(screen.queryByRole("button", { name: "gerund" })).toBeNull();
  });

  test("a sentence that has the word in its infinitive says so, and what is accepted is what is pointed out", async () => {
    const user = userEvent.setup();
    stage({ ...SHOWN, prompt: "stirring", verbForm: "ing" }, () => ({
      ...PLAIN,
      correct: false,
      accepted: ["removiendo"],
      step: "next",
      exact: "remover",
      exactBase: true,
    }));
    await user.keyboard("remover{Enter}");
    expect(await screen.findByText("Not quite.")).toBeInTheDocument();
    expect(document.querySelector("[data-accepted]")?.textContent).toBe(
      "removiendo",
    );
    // How the sentence has it, never what the answer should have been.
    expect(document.querySelector("[data-exact]")).toBeNull();
    expect(document.querySelector("[data-exact-base]")).toHaveTextContent(
      "In this sentence it's in the infinitive: remover",
    );
    await user.hover(screen.getByRole("button", { name: "infinitive" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      /-ar, -er or -ir/u,
    );
  });

  test("a right answer beside a sentence in the infinitive points nothing out", async () => {
    const user = userEvent.setup();
    stage({ ...SHOWN, prompt: "stirring", verbForm: "ing" }, () => ({
      ...PLAIN,
      correct: true,
      accepted: ["removiendo"],
      step: "next",
      exact: "remover",
      exactBase: true,
    }));
    await user.keyboard("removiendo{Enter}");
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    expect(screen.getByText("Accepted: removiendo")).toBeInTheDocument();
    expect(document.querySelector("[data-accepted]")).toBeNull();
    expect(document.querySelector("[data-exact-base]")).toHaveTextContent(
      "In this sentence it's in the infinitive: remover",
    );
  });

  test("a miss shows the translations in the form of the sentence, and no base form", async () => {
    const user = userEvent.setup();
    stage(SHOWN, () => ({
      ...PLAIN,
      correct: false,
      accepted: ["removió", "agitó"],
      step: "next",
    }));
    await user.keyboard("mezcla{Enter}");
    expect(
      await screen.findByText("Accepted: removió, agitó"),
    ).toBeInTheDocument();
  });

  test("a verb asked in a sentence says the form it has there", () => {
    const never = (): Checked => ({ correct: false, accepted: [], step: null });
    const form = (item: PracticeItem): string | null => {
      stage(item, never);
      const text =
        document.querySelector("[data-verb-form]")?.textContent ?? null;
      cleanup();
      return text;
    };
    expect(form(SHOWN)).toBe("past simple");
    expect(form(BLANKED)).toBe("past simple");
    expect(form({ ...SHOWN, verbForm: "pastParticiple" })).toBe(
      "past participle",
    );
    // No verb, or a sentence nobody labelled yet: no tag.
    expect(form({ ...SHOWN, verbForm: null })).toBeNull();
  });

  test("the language the word is asked in stands out in its way", () => {
    const never = (): Checked => ({ correct: false, accepted: [], step: null });
    const way = (item: PracticeItem): Array<string | null> => {
      stage(item, never);
      const whole = document.querySelector("[data-way]");
      const texts = [
        whole?.querySelector("[data-from]")?.textContent ?? null,
        whole?.textContent ?? null,
      ];
      cleanup();
      return texts;
    };
    expect(way(SHOWN)).toEqual(["English", "English → Spanish"]);
    expect(way(BLANKED)).toEqual(["Spanish", "Spanish → English"]);
  });

  test("a word too long for the card breaks at its syllables, in its own language", () => {
    const never = (): Checked => ({ correct: false, accepted: [], step: null });
    const heading = (item: PracticeItem): Array<string | null> => {
      stage(item, never);
      // A word that comes with its sentence is read in it: the sentence
      // stands where the word alone would, and breaks as it does.
      const word =
        document.querySelector("[data-lead]") ??
        screen.getByRole("heading", { level: 1 });
      const seen = [
        word.getAttribute("lang"),
        word.className.includes("hyphens-auto") ? "hyphens" : null,
        word.className.includes("wrap-anywhere") ? "wraps" : null,
      ];
      cleanup();
      return seen;
    };
    expect(heading(SHOWN)).toEqual(["en", "hyphens", "wraps"]);
    expect(heading(BLANKED)).toEqual(["es", "hyphens", "wraps"]);
  });

  test("a word that comes with its sentence is read in it, and stands out filled", () => {
    stage(SHOWN, () => ({ correct: false, accepted: [], step: null }));
    const lead = document.querySelector("[data-lead]");
    expect(lead?.className).toContain("text-title");
    const mark = lead?.querySelector("[data-mark]");
    expect(mark?.className).toContain("bg-verb text-on-kind");
    expect(mark?.className).toContain("text-display");
    // The word alone is still the heading, for a reader that cannot see.
    const word = screen.getByRole("heading", { level: 1 });
    expect(word.className).toBe("sr-only");
    expect(word.textContent).toContain(SHOWN.prompt);
    cleanup();
    // With no sentence the word is what is read, large, and nothing leads.
    stage({ ...SHOWN, context: null }, () => ({
      correct: false,
      accepted: [],
      step: null,
    }));
    expect(document.querySelector("[data-lead]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).className).toContain(
      "text-6xl",
    );
  });

  test("a sentence that does not show its word never stands in for it", () => {
    // The word is nowhere marked: the sentence alone would not say what is asked.
    const unmarked = (SHOWN.context ?? []).map((part) => ({
      ...part,
      marked: false,
    }));
    stage({ ...SHOWN, context: unmarked }, () => ({
      correct: false,
      accepted: [],
      step: null,
    }));
    const word = screen.getByRole("heading", { level: 1 });
    expect(word.className).toContain("text-6xl");
    expect(word.textContent).toContain(SHOWN.prompt);
    // The sentence is still there to read, beneath the word.
    expect(document.querySelector("[data-lead]")).toBeNull();
    expect(document.body.textContent).toContain("She stirred the soup.");
  });

  test("the way and the kind of word share the band across the top of the card", () => {
    stage(SHOWN, () => ({ correct: false, accepted: [], step: null }));
    const band = document.querySelector("[data-band]");
    expect(band?.querySelector("[data-way]")).toBeInstanceOf(HTMLElement);
    expect(band?.querySelector("[data-part-of-speech]")?.textContent).toBe(
      "verb",
    );
    // The card is framed in the colour of its kind of word.
    expect(document.querySelector("[data-card]")?.className).toContain(
      "border-verb",
    );
    cleanup();
  });

  test("a verb shows every form it can be asked in, the one asked filled", () => {
    stage(SHOWN, () => ({ correct: false, accepted: [], step: null }));
    const forms = [...document.querySelectorAll("[data-verb-forms] li")];
    expect(forms.map((each) => each.textContent)).toEqual([
      "base form",
      "present",
      "past simple",
      "past participle",
      "-ing form",
    ]);
    const asked = forms.filter(
      (each) => each.getAttribute("aria-current") === "step",
    );
    expect(asked.map((each) => each.textContent)).toEqual(["past simple"]);
    cleanup();
  });

  test("a verb says on the band whether it is regular or irregular", () => {
    const never = (): Checked => ({ correct: false, accepted: [], step: null });
    const regularity = (item: PracticeItem): string | null => {
      stage(item, never);
      const chip = document.querySelector("[data-band] [data-regularity]");
      const text = chip?.textContent ?? null;
      cleanup();
      return text;
    };
    expect(regularity({ ...SHOWN, irregular: false })).toBe("regular");
    expect(regularity({ ...SHOWN, irregular: true })).toBe("irregular");
    // Asked for in English too: it is part of what the verb is.
    expect(regularity({ ...BLANKED, irregular: true })).toBe("irregular");
    // No verb: no chip.
    expect(
      regularity({ ...SHOWN, partOfSpeech: "noun", irregular: null }),
    ).toBeNull();
  });

  test("a word with no form to ask it in has no row of forms", () => {
    stage({ ...SHOWN, partOfSpeech: "noun", verbForm: null }, () => ({
      correct: false,
      accepted: [],
      step: null,
    }));
    expect(document.querySelector("[data-verb-forms]")).toBeNull();
    // A word of no kind worth naming keeps a plain frame.
    cleanup();
    stage({ ...SHOWN, partOfSpeech: null, verbForm: null }, () => ({
      correct: false,
      accepted: [],
      step: null,
    }));
    expect(document.querySelector("[data-part-of-speech]")).toBeNull();
    expect(document.querySelector("[data-card]")?.className).toContain(
      "border-line-strong",
    );
    cleanup();
  });

  test("the word says what kind of word it is, whichever way it is asked", () => {
    const never = (): Checked => ({ correct: false, accepted: [], step: null });
    const tag = (item: PracticeItem): string | null => {
      stage(item, never);
      const text =
        document.querySelector("[data-part-of-speech]")?.textContent ?? null;
      cleanup();
      return text;
    };
    expect(tag(SHOWN)).toBe("verb");
    expect(tag(BLANKED)).toBe("verb");
    // A word nobody labelled, or of no kind worth naming: no tag.
    expect(tag({ ...SHOWN, partOfSpeech: null })).toBeNull();
    expect(tag({ ...SHOWN, partOfSpeech: "other" })).toBeNull();
  });

  test("a sentence called bad takes its answer back and goes on", async () => {
    const user = userEvent.setup();
    const held = stage(
      SHOWN,
      () => ({ ...PLAIN, correct: false, accepted: ["removió"], step: "next" }),
      () => Promise.resolve("another sentence"),
    );
    await user.keyboard("mezcló{Enter}");
    expect(await screen.findByText("Not quite.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Bad sentence" }));
    expect(held.went).toEqual(["another sentence"]);
  });
});

describe("from one word to the next, with animation on", () => {
  useMockBackend();

  const nativeAnimate = Element.prototype.animate;

  // As in `motion.test.tsx`: real exits, on motion's own frame loop.
  beforeEach(() => {
    MotionGlobalConfig.skipAnimations = false;
    Reflect.deleteProperty(Element.prototype, "animate");
    spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    MotionGlobalConfig.skipAnimations = true;
    Element.prototype.animate = nativeAnimate;
    mock.restore();
  });

  function noop(): void {
    // The way out is not taken here.
  }

  /** The field that takes an answer: never one on its way out. */
  function ask(): HTMLInputElement {
    const fields = screen.getAllByRole<HTMLInputElement>("textbox");
    const live = fields.find((each) => each.closest("[inert]") === null);
    if (live === undefined) {
      throw new Error("No field takes an answer.");
    }
    return live;
  }

  /** The word on its way out; null once it is gone. */
  function leaving(): Element | null {
    return document.querySelector("[inert]");
  }

  /**
   * Everything on the screen has finished coming in: what is removed during
   * its entry never finishes its exit in happy-dom, unlike in a browser.
   */
  function settled(): Promise<void> {
    return waitFor(() => {
      const moving = [
        ...document.querySelectorAll<HTMLElement>('[style*="opacity"]'),
      ].filter((each) => each.style.opacity !== "1");
      expect(moving).toHaveLength(0);
    });
  }

  /** The refresh on the screen, its first word done coming in. */
  async function refreshing(voiced = false): Promise<UserEvent> {
    seedMockReadiness();
    const run = (
      <RefreshRun
        chapterId="book-alice-1"
        nativeLang="es"
        onPractise={noop}
        onDone={noop}
      />
    );
    render(voiced ? <SpeechProvider>{run}</SpeechProvider> : run);
    await screen.findByRole("textbox");
    await settled();
    return userEvent.setup({ delay: null });
  }

  /** Answers the word on the screen and goes on, with Enter both times. */
  async function through(user: UserEvent, text: string): Promise<void> {
    await user.keyboard(`${text}{Enter}`);
    await waitFor(() => {
      expect(document.activeElement?.textContent).toContain("Next");
    });
    await settled();
    await user.keyboard("{Enter}");
  }

  test("Enter during an exit answers the new item and never the old one twice", async () => {
    const sent = spyOn(ipc, "answerRefresh");
    const user = await refreshing();

    await through(user, "first");
    expect(leaving() === null).toBe(false);
    await user.keyboard("second{Enter}");
    // Still on its way out: the answer did not wait for it.
    expect(leaving() === null).toBe(false);

    await waitFor(() => {
      expect(sent).toHaveBeenCalledTimes(2);
    });
    expect(sent.mock.calls.map((call) => call[2])).toEqual(["first", "second"]);
    await waitFor(() => {
      expect(leaving() === null).toBe(true);
    });
    expect(sent).toHaveBeenCalledTimes(2);
  });

  test("the next item takes input while the last one leaves", async () => {
    const user = await refreshing();
    const first = ask();

    await through(user, "first");

    expect(leaving()).toContainElement(first);
    const next = ask();
    expect(next).not.toBe(first);
    expect(next).toHaveFocus();
    await user.keyboard("y");
    expect(next).toHaveValue("y");
    expect(first).toHaveValue("first");
    // Its label points at this field, not at the one leaving.
    expect(next.id).not.toBe(first.id);
    expect(screen.getAllByText("Your translation").at(-1)).toHaveAttribute(
      "for",
      next.id,
    );
  });

  test("the next word is read past the exit of the last", async () => {
    resetMockSpeech(true);
    const user = await refreshing(true);
    await waitFor(() => {
      expect(mockSpoken()).toHaveLength(1);
    });

    await through(user, "first");
    await waitFor(() => {
      expect(mockSpoken()).toHaveLength(2);
    });
    const hushed = spyOn(ipc, "ttsStop");
    await waitFor(() => {
      expect(leaving() === null).toBe(true);
    });
    expect(hushed).not.toHaveBeenCalled();
  });
});

describe("telling which word is meant", () => {
  useMockBackend();

  test("asked for in English, a word shows its sentence in the learner's language", () => {
    stage(
      {
        ...BLANKED,
        prompt: "punta",
        partOfSpeech: "noun",
        verbForm: null,
        irregular: null,
        context: null,
        nativeContext: [
          { text: "Con la ", marked: false },
          { text: "punta", marked: true },
          { text: " del zapato.", marked: false },
        ],
      },
      () => ({ ...PLAIN, correct: true, accepted: ["toe"], step: "next" }),
    );
    expect(screen.getByText("punta", { selector: "mark" })).toBeVisible();
    expect(screen.getByText(/del zapato\./)).toBeVisible();
    // Nothing of English is in it, and no blank stands in it.
    expect(document.querySelector("[data-blank]")).toBeNull();
    expect(screen.queryByText(/toe/)).toBeNull();
  });

  test("a word of another kind from its root is told the kind asked for, and what it is", async () => {
    const user = userEvent.setup();
    const held = stage(
      { ...SHOWN, prompt: "kicked", context: null, sentenceId: null },
      (_answer, second) => ({
        ...PLAIN,
        correct: false,
        accepted: second ? ["pateó"] : [],
        step: "next",
        again: !second,
        otherKind: second ? null : { asked: "verb", given: "noun" },
      }),
    );
    await user.type(screen.getByLabelText("Your translation"), "patada{Enter}");
    expect(
      await screen.findByText(
        "Remember: I'm asking for “verb” (past simple), not “noun”. Verb: says an action or a state. Try once more.",
      ),
    ).toBeInTheDocument();
    expect(held.sent).toEqual([["patada", false]]);
  });

  test("a word that is not of the kind asked for, of a kind not known, is told that kind alone", async () => {
    const user = userEvent.setup();
    stage(
      {
        ...SHOWN,
        prompt: "dangerous",
        partOfSpeech: "adjective",
        verbForm: null,
        context: null,
        sentenceId: null,
      },
      (_answer, second) => ({
        ...PLAIN,
        correct: false,
        accepted: second ? ["peligroso"] : [],
        step: "next",
        again: !second,
        otherKind: second ? null : { asked: "adjective", given: "other" },
      }),
    );
    await user.type(
      screen.getByLabelText("Your translation"),
      "peligro{Enter}",
    );
    expect(
      await screen.findByText(
        "Remember: I'm asking for “adjective”. Adjective: describes a noun. Try once more.",
      ),
    ).toBeInTheDocument();
  });

  test("a word written alike to another one climbs from what it is not to its sentence", async () => {
    const user = userEvent.setup();
    const sentence = [
      { text: "A ", marked: false },
      { text: "spinning", marked: true },
      { text: " wheel came at me.", marked: false },
    ];
    const held = stage(
      {
        ...SHOWN,
        prompt: "spinning",
        partOfSpeech: "adjective",
        context: null,
      },
      (answer, _second, rung) => {
        if (rung === 0) {
          return {
            ...PLAIN,
            correct: false,
            accepted: [],
            step: "next",
            again: true,
            ladder: {
              rung: 1,
              hint: {
                meaning: "dando vueltas",
                book: null,
                chapter: 1,
                chapterTitle: "Chapter One",
                asked: "adjective",
                given: "verb",
                askedForm: null,
                givenForm: null,
              },
              context: null,
              short: false,
            },
          };
        }
        if (rung === 1) {
          return {
            ...PLAIN,
            correct: false,
            accepted: [],
            step: "next",
            again: true,
            ladder: { rung: 2, hint: null, context: sentence, short: false },
          };
        }
        return {
          ...PLAIN,
          correct: false,
          accepted: [answer],
          step: "next",
          understood: {
            kind: "adjective",
            kindsDiffer: true,
            tied: false,
            short: false,
            example: null,
            meaning: null,
          },
        };
      },
    );
    const field = screen.getByLabelText("Your translation");
    // The other chapter's meaning: no answer yet, and what it is not.
    await user.type(field, "dando vueltas{Enter}");
    expect(
      await screen.findByText(
        "That's right too, but it's not the one I'm after.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "“dando vueltas” is what it meant in “Chapter One”. Here it means something else.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("What is it like?")).toBeInTheDocument();
    expect(document.querySelector('[data-kind-mark="verb"]')).not.toBeNull();
    // On the steps the kind on the band is what to look at: it is ringed.
    expect(
      document.querySelector("[data-band] [data-part-of-speech]")?.className,
    ).toContain("ring-2");
    expect(
      screen.queryByText("wheel came at me.", { exact: false }),
    ).toBeNull();
    // Missed again: the sentence shows.
    await user.type(field, "girando{Enter}");
    expect(
      await screen.findByText(
        "Read the sentence: it tells you which meaning we're after.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("spinning", { selector: "mark" })).toBeVisible();
    // Right with it: understood, with what to look at next time.
    await user.type(field, "giratoria{Enter}");
    expect(
      await screen.findByText(
        "You got it with the sentence. It will come back so you can get it without.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Tip:")).toBeInTheDocument();
    expect(held.sent.map(([answer]) => answer)).toEqual([
      "dando vueltas",
      "girando",
      "giratoria",
    ]);
  });
  test("a word its tag cannot tell apart comes with its few words and goes straight to its sentence", async () => {
    const user = userEvent.setup();
    const few = [
      { text: "fair", marked: true },
      { text: " hair", marked: false },
    ];
    const sentence = [
      { text: "She tied back her ", marked: false },
      { text: "fair", marked: true },
      { text: " hair.", marked: false },
    ];
    stage(
      {
        ...SHOWN,
        prompt: "fair",
        partOfSpeech: "adjective",
        verbForm: null,
        irregular: null,
        context: few,
      },
      (answer, _second, rung) =>
        rung === 0
          ? {
              ...PLAIN,
              correct: false,
              accepted: [],
              step: "next",
              again: true,
              ladder: { rung: 2, hint: null, context: sentence, short: true },
            }
          : {
              ...PLAIN,
              correct: false,
              accepted: [answer],
              step: "next",
              understood: {
                kind: "adjective",
                kindsDiffer: false,
                tied: true,
                short: true,
                example: [
                  { text: "her ", marked: false },
                  { text: "fair", marked: true },
                  { text: " hair", marked: false },
                ],
                meaning: "rubio",
              },
            },
    );
    // From the start, the few words that fix its sense.
    expect(screen.getByText("hair", { exact: false })).toBeVisible();
    // The word stands out in them, filled in the colour of its kind.
    expect(document.querySelector("[data-mark]")?.className).toContain(
      "bg-adjective text-on-kind",
    );
    const field = screen.getByLabelText("Your translation");
    await user.type(field, "justo{Enter}");
    expect(
      await screen.findByText(
        "That's right too, but it's not the one I'm after. Read the whole sentence.",
      ),
    ).toBeInTheDocument();
    // No card of what it is not: only the whole sentence.
    expect(document.querySelector("[data-sense-hint]")).toBeNull();
    expect(
      screen.getByText("She tied back her", { exact: false }),
    ).toBeVisible();
    await user.type(field, "rubio{Enter}");
    expect(
      await screen.findByText(
        "Right, with the help of the whole sentence. It will come back so you can get it with the short one alone.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "the short sentence under the word tells you which meaning I'm after.",
        { exact: false },
      ),
    ).toBeInTheDocument();
    // And its tip shows them again, the word and what it is in its colour.
    const example = document.querySelector("[data-tip-example]");
    expect(example?.textContent).toContain("her fair hair");
    expect(example?.textContent).toContain("rubio");
    const marks = [...(example?.querySelectorAll("mark") ?? [])];
    expect(marks.map((each) => each.textContent)).toEqual(["fair", "rubio"]);
    expect(
      marks.every((each) => each.className.includes("bg-adjective-soft")),
    ).toBe(true);
  });

  test("two verbs written alike are told apart by their forms", async () => {
    const user = userEvent.setup();
    stage(
      { ...SHOWN, prompt: "found", context: null, verbForm: "base" },
      () => ({
        ...PLAIN,
        correct: false,
        accepted: [],
        step: "next",
        again: true,
        ladder: {
          rung: 1,
          hint: {
            meaning: "encontró",
            book: null,
            chapter: 2,
            chapterTitle: "The Letter",
            asked: "verb",
            given: "verb",
            askedForm: "base",
            givenForm: "past",
          },
          context: null,
          short: false,
        },
      }),
    );
    await user.type(
      screen.getByLabelText("Your translation"),
      "encontró{Enter}",
    );
    const card = await screen.findByText(/is what it meant in/u);
    expect(card).toBeInTheDocument();
    const forms = [...document.querySelectorAll("[data-form-mark]")].map(
      (each) => each.textContent,
    );
    expect(forms).toEqual(["past simple", "base form"]);
  });
  test("a word its tag cannot tell apart asked with its whole sentence says so", async () => {
    const user = userEvent.setup();
    const sentence = [
      { text: "She tied back her ", marked: false },
      { text: "fair", marked: true },
      { text: " hair.", marked: false },
    ];
    stage(
      {
        ...SHOWN,
        prompt: "fair",
        partOfSpeech: "adjective",
        verbForm: null,
        irregular: null,
        context: sentence,
      },
      (answer, _second, rung) =>
        rung === 0
          ? {
              ...PLAIN,
              correct: false,
              accepted: [],
              step: "next",
              again: true,
              ladder: { rung: 2, hint: null, context: sentence, short: false },
            }
          : {
              ...PLAIN,
              correct: false,
              accepted: [answer],
              step: "next",
              understood: {
                kind: "adjective",
                kindsDiffer: false,
                tied: true,
                short: false,
                example: null,
                meaning: null,
              },
            },
    );
    const field = screen.getByLabelText("Your translation");
    await user.type(field, "justo{Enter}");
    // The sentence is on the screen already: nothing says to read it again.
    expect(
      await screen.findByText(
        "That's right too, but it's not the one I'm after. Look at the sentence.",
      ),
    ).toBeInTheDocument();
    // Its tag could not tell it apart: nothing points at it.
    expect(
      document.querySelector("[data-band] [data-part-of-speech]")?.className,
    ).not.toContain("ring-2");
    await user.type(field, "rubio{Enter}");
    expect(
      await screen.findByText(
        "Right, with the help of the sentence. It will come back later.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("the short sentence under the word", { exact: false }),
    ).toBeNull();
  });
});

describe("the card takes on its verdict", () => {
  useMockBackend();

  const BARE: PracticeItem = { ...SHOWN, context: null, sentenceId: null };

  /** The verdict the card shows once `answer` is checked as `checked`. */
  async function verdictOn(
    answer: string,
    checked: Partial<Checked>,
  ): Promise<string | null> {
    const user = userEvent.setup();
    stage(BARE, () => ({
      ...PLAIN,
      sentence: null,
      correct: false,
      accepted: ["remover"],
      step: "next",
      ...checked,
    }));
    const card = document.querySelector("[data-card]");
    expect(card?.getAttribute("data-verdict")).toBeNull();
    if (answer === "") {
      await user.click(screen.getByRole("button", { name: /know/i }));
    } else {
      await user.type(
        screen.getByLabelText("Your translation"),
        `${answer}{Enter}`,
      );
    }
    await screen.findByRole("button", { name: /next/i });
    const verdict = card?.getAttribute("data-verdict") ?? null;
    cleanup();
    return verdict;
  }

  test("right, partial, wrong or only shown", async () => {
    expect(await verdictOn("remover", { correct: true })).toBe("right");
    expect(await verdictOn("remover", { correct: true, helped: true })).toBe(
      "partial",
    );
    expect(await verdictOn("mover", { correct: false })).toBe("wrong");
    expect(await verdictOn("", { correct: false })).toBe("neutral");
  });
});
