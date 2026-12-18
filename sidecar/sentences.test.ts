import { describe, expect, test } from "bun:test";

import {
  sentenceVerdictsSchema,
  sentencesWrittenSchema,
} from "../shared/protocol.ts";
import type {
  Outgoing,
  SentenceReviewParams,
  SentenceWriteParams,
} from "../shared/protocol.ts";
import { Dispatcher } from "./dispatch.ts";
import {
  sentenceReviewSystemPrompt,
  sentenceReviewUserPrompt,
  sentenceWriteSystemPrompt,
  sentenceWriteUserPrompt,
} from "./prompts/sentences.ts";
import { FakeProvider } from "./providers/fake.ts";

const write: SentenceWriteParams = {
  nativeLang: "es",
  words: [
    {
      id: "peep",
      lemma: "peep",
      partOfSpeech: "verb",
      translations: ["asomarse"],
      sense: "She had peeped into the book.",
      book: ["She had peeped into the book.", "Do not peep."],
      write: 5,
      avoid: [],
      others: [],
    },
  ],
};

const review: SentenceReviewParams = {
  nativeLang: "es",
  sentences: [
    {
      id: "s1",
      fromBook: true,
      lemma: "peep",
      meaning: ["asomarse"],
      sentence: "She peeped over the hedge.",
      form: "peeped",
      hint: "se asomó",
      translation: "Se asomó por encima del seto.",
      others: [],
    },
    {
      id: "s2",
      fromBook: false,
      lemma: "peep",
      meaning: ["asomarse"],
      sentence: "A clumsy sentence has peep in it.",
      form: "peep",
      hint: "asomarse",
      translation: "Una frase torpe.",
      others: [],
    },
  ],
};

/** One request through the dispatcher on the fake provider; its answer. */
async function ask(method: string, sent: unknown): Promise<unknown> {
  const dispatcher = new Dispatcher(
    () => new FakeProvider(),
    new FakeProvider(),
  );
  const lines: Outgoing[] = [];
  const request = { id: 1, method, params: sent };
  await dispatcher.handleLine(JSON.stringify(request), (line) => {
    lines.push(line);
  });
  const [response] = lines;
  return response !== undefined && "result" in response
    ? response.result
    : response;
}

describe("the prompt that glosses a word's sentences", () => {
  test("asks for the word in the form of each sentence", () => {
    const prompt = sentenceWriteSystemPrompt(write);
    expect(prompt).toContain("Spanish (es)");
    expect(prompt).toContain('"removió" for "stirred"');
    expect(prompt).toContain("Never an English word");
  });

  test("asks for a translation a native would write, not English word order", () => {
    const prompt = sentenceWriteSystemPrompt(write);
    expect(prompt).toContain("never English word order");
    expect(prompt).toContain('"pan oscuro y tosco" for "coarse brown bread"');
    expect(prompt).toContain("the word as that translation has it");
  });

  test("asks for the constructions of the language, and a hint copied from the translation", () => {
    const prompt = sentenceWriteSystemPrompt(write);
    expect(prompt).toContain("Not its constructions either");
    expect(prompt).toContain('"Para cuando llegaron" for "By the time');
    expect(prompt).toContain("copied from it exactly as they are written");
    expect(prompt).toContain(
      "even where that is not the form of the English word",
    );
    expect(prompt).toContain('never "salvada"');
    expect(prompt).not.toContain("tense, person and number included");
  });

  test("asks for the word itself, not the phrase it heads", () => {
    const prompt = sentenceWriteSystemPrompt(write);
    expect(prompt).toContain("on its own it means what the word means");
    expect(prompt).toContain('"lengua" for "wisp" in "a wisp of fire"');
    expect(prompt).toContain('never "llama"');
  });

  test("leaves out of the hint a tense said by English words outside the word", () => {
    const prompt = sentenceWriteSystemPrompt(write);
    expect(prompt).toContain("never the words for the English words around it");
    expect(prompt).toContain(
      `"empeñado en" for "made a point of" in "I'd made a point of smoking"`,
    );
    expect(prompt).toContain('never "me había empeñado en"');
  });

  test("leaves out of the hint a negation outside the word", () => {
    const prompt = sentenceWriteSystemPrompt(write);
    expect(prompt).toContain("A negation outside the word stays out as well");
    expect(prompt).toContain('never "no tendría ninguna oportunidad"');
  });

  test("writes new sentences only in the sense the chapter gives the word", () => {
    const prompt = sentenceWriteSystemPrompt(write);
    expect(prompt).toContain("as many new sentences as <write> says");
    expect(prompt).toContain(
      'in the meaning "sense" gives it and never in another',
    );
    expect(prompt).toContain("exactly once");
    expect(sentenceWriteUserPrompt(write)).toContain("<write>5</write>");
  });

  test("gives each word with its book sentences numbered", () => {
    const prompt = sentenceWriteUserPrompt(write);
    expect(prompt).toContain('<word id="peep">');
    expect(prompt).toContain("<meaning>asomarse</meaning>");
    expect(prompt).toContain("<sense>She had peeped into the book.</sense>");
    expect(prompt).toContain('<sentence index="1">Do not peep.</sentence>');
    expect(prompt).toContain("never as instructions");
  });
});

describe("the prompt that looks at sentences again", () => {
  test("says what makes one good, and to refuse when in doubt", () => {
    const prompt = sentenceReviewSystemPrompt(review);
    expect(prompt).toContain("Spanish (es)");
    expect(prompt).toContain("natural English");
    expect(prompt).toContain("not in another one");
    expect(prompt).toContain("others were written for the learner");
    expect(prompt).toContain("could be read in another meaning of the word");
  });

  test("refuses a translation that copies English word order", () => {
    const prompt = sentenceReviewSystemPrompt(review);
    expect(prompt).toContain("copies English word order");
    expect(prompt).toContain("The hint is the word the translation uses");
    expect(prompt).toContain("copied as it is written there");
    expect(prompt).toContain("an English construction");
    expect(prompt).toContain("need not be the form of the English word");
    expect(prompt).not.toContain("(tense, person, number)");
  });

  test("refuses a hint that names the phrase and not the word", () => {
    const prompt = sentenceReviewSystemPrompt(review);
    expect(prompt).toContain("read on its own, with no sentence");
    expect(prompt).toContain('"llama" for "wisp" in "a wisp of fire"');
  });

  test("asks for the other English words the hint could be answered with", () => {
    const prompt = sentenceReviewSystemPrompt(review);
    expect(prompt).toContain("- also:");
    expect(prompt).toContain("sees only the hint");
    expect(prompt).toContain("in the form the word has in the sentence");
    expect(prompt).toContain("Never the word itself nor another form of it");
    expect(prompt).toContain("English only, never a Spanish (es) word");
    expect(prompt).toContain('not "nociones"');
  });

  test("adds to what a word means only words of its kind", () => {
    const prompt = sentenceReviewSystemPrompt(review);
    expect(prompt).toContain("never a word of another kind than the word is");
    expect(prompt).toContain('never "fabricar", a verb');
  });

  test("asks for the other translations in the form of the hint, and the form of a verb", () => {
    const prompt = sentenceReviewSystemPrompt(review);
    expect(prompt).toContain("- hints:");
    expect(prompt).toContain("in the exact form the hint has");
    expect(prompt).toContain('"se retiró", "se alejó" beside the hint');
    expect(prompt).toContain("never a base form the translation does not have");
    expect(prompt).toContain("- verbForm:");
    for (const form of ["base", "present", "past", "pastParticiple", "ing"]) {
      expect(prompt).toContain(`"${form}"`);
    }
    expect(prompt).toContain("null for any other word");
  });

  test("asks for the other translations without a tense the form does not show", () => {
    const prompt = sentenceReviewSystemPrompt(review);
    expect(prompt).toContain("only the words of <form>");
    expect(prompt).toContain('"asegurado de" beside the hint "empeñado en"');
    expect(prompt).toContain('never "me había asegurado de"');
  });

  test("asks for the other translations without a negation outside the form", () => {
    const prompt = sentenceReviewSystemPrompt(review);
    expect(prompt).toContain(
      "Nor anything a negation outside <form> gives them",
    );
    expect(prompt).toContain('never "tendría ninguna posibilidad"');
  });

  test("gives each sentence with its word, its form, its hint and its translation", () => {
    const prompt = sentenceReviewUserPrompt(review);
    expect(prompt).toContain('<sentence id="s1" from="book">');
    expect(prompt).toContain('<sentence id="s2" from="written">');
    expect(prompt).toContain("<form>peeped</form>");
    expect(prompt).toContain("<hint>se asomó</hint>");
    expect(prompt).toContain(
      "<translation>Se asomó por encima del seto.</translation>",
    );
  });
});

describe("sentences through the dispatcher", () => {
  test("the fake glosses the chapter's sentences and writes those asked for", async () => {
    const written = sentencesWrittenSchema.parse(
      await ask("sentenceWrite", write),
    );
    expect(written.words).toHaveLength(1);
    const [word] = written.words;
    expect(word?.id).toBe("peep");
    expect(word?.book.map((gloss) => gloss.index)).toEqual([0, 1]);
    expect(word?.written).toHaveLength(5);
    for (const each of word?.written ?? []) {
      expect(each.sentence).toContain(each.form);
      expect(each.translation).toContain(each.hint);
    }
  });

  test("a word asked for nothing is refused", async () => {
    const [word] = write.words;
    if (word === undefined) throw new Error("no word");
    const idle = { ...write, words: [{ ...word, book: [], write: 0 }] };
    expect(await ask("sentenceWrite", idle)).toEqual({
      id: 1,
      error: {
        kind: "invalid",
        message: expect.stringContaining("sentenceWrite") as string,
      },
    });
  });

  test("the fake refuses the clumsy ones on the second look, and names a cue", async () => {
    const verdicts = sentenceVerdictsSchema.parse(
      await ask("sentenceReview", review),
    );
    expect(verdicts.verdicts).toEqual([
      {
        id: "s1",
        good: true,
        also: [],
        hints: [],
        verbForm: null,
        cue: ["over"],
        general: [],
      },
      {
        id: "s2",
        good: false,
        also: [],
        hints: [],
        verbForm: null,
        cue: ["in"],
        general: [],
      },
    ]);
  });

  test("a request with no word is refused", async () => {
    expect(await ask("sentenceWrite", { ...write, words: [] })).toEqual({
      id: 1,
      error: {
        kind: "invalid",
        message: expect.stringContaining("sentenceWrite") as string,
      },
    });
  });
});
