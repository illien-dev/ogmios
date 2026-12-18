import type {
  VocabCheckParams,
  VocabExtractParams,
  VocabJudgeParams,
  VocabLabelParams,
} from "../../shared/protocol.ts";
import type { VerbForm } from "../../shared/domain.ts";
import {
  DATA_NOT_INSTRUCTIONS,
  LEVEL_CEFR,
  NEUTRAL_SPANISH_RULE,
  VERB_FORM_RULE,
  languageName,
  nativeLanguageRule,
  nativeVarietyParagraph,
} from "./common.ts";

const DEPTH_RULES: Record<VocabExtractParams["depth"], string> = {
  most: "most: every word or expression a learner of this level probably does not know yet. Leave out only what such a learner surely knows.",
  relevant:
    "relevant: of the words a learner of this level probably does not know, only those that recur in the text or carry its meaning, the ones without which a sentence that matters cannot be followed. Skip incidental ones.",
  hardest:
    "hardest: only the rare, literary or specialised words and expressions, those even a learner one level above would probably not know. Skip everything else.",
};

/** What kind of word an item is: the same labels wherever they are asked for. */
const PART_OF_SPEECH_RULE = `partOfSpeech: what the item is in that sentence: "noun", "verb", "adjective" or "adverb" for a single word; "phrasalVerb" for a phrasal verb; "expression" for an idiom or a fixed expression; "other" for anything else.`;

/**
 * A written form that is also another word is the word its sentence uses:
 * the same rule for the extraction and for the look that checks it.
 */
const HOMOGRAPH_RULE = `Read the sentence before you name the item: what the item is comes from how the sentence uses it, never from the word it looks like on its own. A written form that is also another word is the one the grammar of its sentence asks for: "moped" in "he moped around the house" is the past of the verb "mope" (lemma "mope", "andar deprimido"), never the noun "moped"; "left" in "she left early" is the past of "leave", never the adjective. Its lemma, partOfSpeech, verbForm and translations are all of that word.`;

/**
 * A translation is a word of the kind its word is: the same rule for the
 * extraction and for the look that checks it.
 */
const SAME_KIND_RULE = `a noun for a noun, a verb for a verb or a phrasal verb, an adjective for an adjective, an adverb for an adverb: "fabricación", "elaboración" for "crafting", a noun in "crafting material", never "fabricar" or "elaborar", verbs, which translate the verb "craft"`;

/** Whether a verb takes an object: the same label wherever it is asked for. */
const TRANSITIVE_RULE = `transitive: true when the item is a verb or a phrasal verb that takes a direct object in that sentence, so that it can be turned into the passive ("adorn the hall" gives "the hall was adorned"). False for a verb used without an object ("she trotted off"), and for anything that is not a verb.`;

/** A verb form as the label prompt names it. */
const FORM_NAMES: Record<VerbForm, string> = {
  base: "base form",
  present: "present simple",
  past: "past simple",
  pastParticiple: "past participle",
  ing: "-ing form",
};

/** Picks the words of one piece of a chapter worth learning before reading it. */
export function vocabExtractSystemPrompt(params: VocabExtractParams): string {
  const native = languageName(params.nativeLang);
  return `You prepare an adult English learner to read a book without stopping at unknown words. The learner's level is ${params.level} (CEFR ${LEVEL_CEFR[params.level]}) and their language is ${native}. You are given one piece of a chapter. List the vocabulary of that piece the learner should learn first.

Depth, judged against the learner's level:
${DEPTH_RULES[params.depth]}

For each item:
- lemma: the base form in English, lowercase: "run" for "ran", "child" for "children", "give up" for "gave up". A phrasal verb, an idiom or a fixed expression is one item, never split into its words. So is a word made of words joined by a hyphen, and its lemma is that word written whole: "lichen-like" for "lichen-like growths", an adjective, "parecido al liquen"; never the lemma "lichen" for it, which is another word. The word inside it can be an item of its own, with its own kind and translations ("lichen", a noun, "liquen"). No leading "to" or article.
- ${HOMOGRAPH_RULE}
- form: the word or expression exactly as it appears in the text. A phrasal verb its object splits is copied with that object between its words: "pull a menu up" for "pull up".
- sentence: the sentence it appears in, copied exactly from the text.
- ${PART_OF_SPEECH_RULE}
- ${TRANSITIVE_RULE}
- ${VERB_FORM_RULE}
- translations: what the item means, in ${native}: its general, dictionary meaning in the sense that sentence uses it in, in the form of the lemma, never of the text (an infinitive for a verb; the masculine singular for an adjective; for a noun the number its lemma has: "brote", "formación" for the lemma "growth" even where the text has "growths", and a plural only for a lemma that is itself a plural, "pies" for "feet"), lowercase, at least one. The learner is shown the item alone, with no sentence, and types what it means: give what someone who knows the word would say it means wherever it is used in that sense, with the common synonyms, the most usual first. Never how it happened to be worded in that sentence when that is right only there ("no estaba" for "missing" in "the key was missing" is "faltante", "desaparecido"), and nothing that fits only another sense. Each is a word of the kind the item is in that sentence, ${SAME_KIND_RULE}. Each translates the item alone, never a word of the sentence beside it: "corretear" for "scampered" in "she scampered down the tree", never "bajar correteando", which says "down" too. When the words beside it are what gives it its meaning, they belong to the item: a phrasal verb. Nor a word only a negation beside it calls for: "tener una oportunidad" for "stand a chance" in "wouldn't stand a chance", never "tener ninguna oportunidad", which is right only after a "no" the item does not say. Nor a tense or a mood a word beside it gives it: "stand a chance" after "wouldn't" is "tener una oportunidad", never "tendría una oportunidad", whose "would" the item does not say.
- properNoun: true for a name of a person, place, brand or title. Otherwise false.
- needsContext: true when the item has several unrelated meanings and the learner could not tell which one is meant without the sentence. Otherwise false.

List each lemma once, with its first sentence. A verb is listed once for each form the text has it in ("swore" and "sworn" are two items of the lemma "swear"), each with the first sentence that has that form. Do not list numbers. If nothing in the piece fits the depth, return an empty list.${nativeVarietyParagraph(params.nativeLang)}`;
}

/** Book text is material to read, whatever it says. */
export function vocabExtractUserPrompt(params: VocabExtractParams): string {
  return `${DATA_NOT_INSTRUCTIONS} It is a piece of a book the learner uploaded.

<text>
${params.text}
</text>`;
}

/**
 * Says what kind of word each word is, whether it takes an object and the
 * form a verb has, for words stored without one of the three, and puts the
 * translations a word comes with in the form of the word.
 */
export function vocabLabelSystemPrompt(): string {
  return `An adult English learner is learning the vocabulary of a book before reading it. You are given words and expressions of that book, each with the sentence it was taken from. Say what kind of word each one is in its sentence, whether it takes an object there, and the form a verb has there.

For each word:
- id: its id, unchanged.
- ${PART_OF_SPEECH_RULE}
- ${TRANSITIVE_RULE}
- ${VERB_FORM_RULE}
- inForm: when the word comes with translations, those translations, one for each and in the same order, each put in the form the word has. When it comes with its form, that is the form it has in its sentence, even for a word spelled as its base form: "partió" for "set off" in "at dawn he set off", never "partir". The learner sees them and has to type the word in that form, so "jurado" for "jurar" when the word is "sworn", "juró" for "swore", "jurando" for "swearing", "jura" for "swears". A participle is given on its own, masculine singular, without an auxiliary; a past or a present takes the person its sentence gives it, in the indicative and in the tense of the English word itself, never a mood or a tense the rest of its sentence gives it: "se congela" for "freezes" in "before she freezes", never "se congele". The learner meets the word as the book writes it and has to know what it says on its own: put the translation in that form and add nothing the word does not say, no word its sentence has beside it: no "no" for a negation beside the word, none of the words that negation calls for, and no tense or mood of a word beside it such as "would", "could" or "will" ("tuvo una oportunidad" for "stood a chance" in "he never stood a chance", never "tuvo ninguna oportunidad"; "tener una oportunidad" for "stand a chance" in "wouldn't stand a chance", never "tendría una oportunidad"). Written in the language the translations are in, never in English. Empty when the word comes without translations.
- inFormAlso: for each of inForm, in the same order, the other forms of that same translation that say what the English word says, in the same person and the indicative: the learner's answer is right only in one of these or in inForm. For a past, the other past of the language: "juraba" beside "juró", "era" and "fue" for "was". Never another tense, another person or a base form. An empty list for any form that has no other, a participle, a gerund or a present. Empty when the word comes without translations.

- inFormPersons: for each of inForm, in the same order, when the word is a past: that past in every other person of the same tense, and every person of each of its inFormAlso, in the indicative, singular and plural: "juré", "juraste", "juramos", "juraron", "juraba", "jurabas"… beside "juró". English says no person in a past, and the learner may answer in any. An empty list for any other form. Empty when the word comes without translations.

Answer with one label per word.

${NEUTRAL_SPANISH_RULE}`;
}

/**
 * Looks once more at words already taken from a book: whether each was taken
 * for the word its sentence uses, and the word it is when it was not.
 */
export function vocabCheckSystemPrompt(params: VocabCheckParams): string {
  const native = languageName(params.nativeLang);
  return `An adult English learner whose language is ${native} is learning the vocabulary of a book before reading it. You are given words taken from that book, each with the sentence it was taken from, what kind of word it was taken for and its ${native} translations. Some were taken for another word that is written the same way. Check each one against its sentence.

${HOMOGRAPH_RULE}

For each word:
- id: its id, unchanged.
- fits: true when the word, the kind it was taken for and its translations are the word its sentence uses, in the sense it has there. False when the sentence uses another word written the same way (a verb taken for a noun, a past taken for an adjective), or when none of its translations says what the word says there. Also false when a translation says more than the word itself: a negation, or a tense or a mood that a word beside it in its sentence gives it ("tendría una oportunidad" or "tener ninguna oportunidad" for "stand a chance" in "wouldn't stand a chance", whose "would" and "not" the word does not say). Also false when the word is only part of a longer word of its sentence, joined to it by a hyphen ("lichen" in "lichen-like growths"), and the kind it was taken for or its translations are those of that longer word ("parecido al liquen", an adjective, for "lichen"): partOfSpeech and translations are then those of the longer word. It fits when they are its own ("liquen", a noun). A translation that could be better is no reason: only a wrong word, a wrong sense or one of those is.
- ${PART_OF_SPEECH_RULE}
- ${TRANSITIVE_RULE}
- ${VERB_FORM_RULE}
- base: when the word is a verb or a phrasal verb written in another form than its base form, that base form in English, lowercase: "mope" for "moped", "kick" for "kicked". null for a verb in its base form and for any other word.
- translations: every natural ${native} translation of the word in the sense its sentence gives it, base form (an infinitive for a verb), lowercase, at least one. Each is a word of the kind the word is in its sentence, ${SAME_KIND_RULE}. The translations it came with when it fits, without any that is a word of another kind.
- kinds: for each of the translations the word came with, one for each and in the same order, what kind of word that translation is in ${native}, read on its own: "noun", "verb", "adjective" or "adverb", by the word that heads it when it is several words ("elaboración artesanal" is a noun, "crear artesanalmente" a verb, "andar deprimido" a verb, "parecido al liquen" an adjective); "expression" or "other" only for one that is none of those four. The kind the translation itself is, never the kind of the English word: "fabricar" is a verb even when it came with the noun "crafting". Only a translation that is a word of two kinds in ${native} is of the one it shares with the word: "despertar" is a noun for "awakening" ("el despertar") and a verb for "awaken"; "joven" an adjective for "young". Say what each is and nothing else: code takes away the ones of another kind.
- contextThere: the learner is shown the English word alone and types its translation; the sentence is shown only when this is true, and a sentence shown for nothing makes the exercise heavier. True only when a learner who knows the word's usual meaning would give a translation that is wrong here: the sentence uses a sense that is not the first one anyone would give ("toe" asked for "punta", as in "the toe of my shoe", leads to "dedo del pie"; "booted" asked for "inmovilizar con cepo" leads to "arrancado" or "pateado"), or the word is written the same as another word ("moped", the noun, reads as the past of "mope"). False when its usual meaning is the one meant, whatever other senses it has ("race" asked for "carrera", "fuzzy" for "peludo").
- contextBack: the learner is shown the translations alone and types the English word; the sentence is shown in ${native} only when this is true. True only when the translations, read alone, name another thing or action than this English word names here, so the learner would type a word that means something else: "punta" asked for "toe" names the tip of anything, and they would type "tip" or "point". False whenever the word they would type means the same, even if it is not this one, even if it is plainer or another register: another English word for the same thing gets a second try with a hint, and needs no sentence ("farola" for "streetlamp"; "metro" for "subway"; "arder con furia" for "rage"; "retorcerse" for "squirm"; "estupideces" for "bullshit"). When in doubt, false.
- related: ${native} words from the same root as the translations but of another kind, that a learner could type instead: "patada" (noun) beside "patear" (verb) for "kick", "apuntar" (verb) beside "punta" (noun). Each with its partOfSpeech. Only words of another kind, never a synonym, never one of the translations. An empty list when there are none.
- sameAs: some words come with <sense> entries: what the same word, of the same kind, means in other chapters of the learner's books, where it was translated with other words. The id of the one that is the same meaning as the word has in its sentence: one general, dictionary meaning covers both, so that a learner who knows it understands both; a shade the context gives it and a synonym are the same meaning ("letrero | cartel" and "señal | aviso" for "sign" on a wall). null when it is none of them: a learner who knows that meaning would be wrong or lost in this sentence ("bicho | insecto" and "error | falla" for "bug"). null for a word that comes with no <sense>.

Answer with one check per word.${nativeVarietyParagraph(params.nativeLang)}`;
}

/** The words and their sentences are material to check, whatever they say. */
export function vocabCheckUserPrompt(params: VocabCheckParams): string {
  const words = params.words.map((word) =>
    [
      `<word id="${word.id}">`,
      `  <lemma>${word.lemma}</lemma>`,
      `  <sentence>${word.sentence}</sentence>`,
      ...(word.partOfSpeech === null
        ? []
        : [`  <kind>${word.partOfSpeech}</kind>`]),
      `  <translations>${word.translations.join(" | ")}</translations>`,
      ...Object.entries(word.senses).map(
        ([id, meanings]) =>
          `  <sense id="${id}">${meanings.join(" | ")}</sense>`,
      ),
      `</word>`,
    ].join("\n"),
  );
  return `${DATA_NOT_INSTRUCTIONS} The sentences are from a book the learner uploaded.

${words.join("\n")}`;
}

/** The words and their sentences are material to label, whatever they say. */
export function vocabLabelUserPrompt(params: VocabLabelParams): string {
  const words = params.words.map((word) =>
    [
      `<word id="${word.id}">`,
      `  <lemma>${word.lemma}</lemma>`,
      `  <sentence>${word.sentence}</sentence>`,
      ...(word.translations.length > 0
        ? [`  <translations>${word.translations.join(" | ")}</translations>`]
        : []),
      ...(word.translations.length > 0 && word.verbForm !== null
        ? [`  <form>${FORM_NAMES[word.verbForm]}</form>`]
        : []),
      `</word>`,
    ].join("\n"),
  );
  return `${DATA_NOT_INSTRUCTIONS} The sentences are from a book the learner uploaded.

${words.join("\n")}`;
}

/** What the learner was asked, and what their answer has to be. */
function judgeTask(params: VocabJudgeParams, native: string): string {
  if (params.direction === "production" && params.blank !== null) {
    return `The learner was shown the ${native} translation of the word, and the sentence with the word taken out, and typed an English word into the blank. The blank is filled by "${params.blank}". Decide whether their answer fills it just as well: an English word or expression with the same meaning, in the form the sentence needs there (the same tense, person and number). Another form of the right word does not fill the blank and is not right.`;
  }
  return params.direction === "recognition"
    ? `The learner was shown the English word and typed a translation in ${native}. Decide whether their answer is a right ${native} translation of the word in the sense it has in the sentence. When the accepted translations are a verb in another form than its infinitive, the word was asked for in that form: a right answer has the tense, the person and the mood of one of them, and another form of a right verb is not right. The kind of word counts too: a right answer is a word of the kind the word is in the sentence, a noun for a noun, a verb for a verb, an adjective for an adjective, an adverb for an adverb. A word of another kind from the same root ("fabricar", a verb, for the noun "crafting" in "crafting material") is not right, however close its meaning.`
    : `The learner was shown the ${native} translations, and the sentence with the word taken out, and typed an English word. Decide whether their answer is right: another form of the word, or an English word or expression with the same meaning that fits the sentence in its place.`;
}

/** How much of the way an answer is written the judge lets pass. */
function formRule(params: VocabJudgeParams): string {
  return params.strictSpelling
    ? `- The learner asked for spelling to count: an answer with a missing or wrong accent, or with a letter wrong, missing, doubled or added, is not right. Still ignore case, a leading article or "to", and gender or number.`
    : `- Be lenient on form: ignore case, accents and other special characters (ñ typed as n), a leading article or "to", and gender or number. The letters themselves count: an answer with a letter wrong, missing, doubled or added is not right, however clear the word meant.`;
}

/** "I was right": judges one missed answer the learner stands by. */
export function vocabJudgeSystemPrompt(params: VocabJudgeParams): string {
  const native = languageName(params.nativeLang);
  return `An adult English learner whose language is ${native} is learning the vocabulary of a book before reading it. Their typed answer was checked by code against a list of accepted translations and marked wrong. The learner says it was right.

${judgeTask(params, native)}

- Be strict on meaning: the answer must fit the sense of the word in that sentence. A translation of another sense of the word, a vaguer or broader word, or a related word that says something else is not right.
${formRule(params)}
- The accepted list is not complete: a right answer that is missing from it is right.

Answer with:
- correct: true when the answer is right, false otherwise.
- reason: one short line saying why, for the learner to read.

${nativeLanguageRule(params.nativeLang)}`;
}

/** The sentence and the answer are material to judge, whatever they say. */
export function vocabJudgeUserPrompt(params: VocabJudgeParams): string {
  return `${DATA_NOT_INSTRUCTIONS} The sentence is from a book the learner uploaded; the answer is what the learner typed.

<word>${params.lemma}</word>
<sentence>${params.sentence}</sentence>
<accepted>${params.translations.join(" | ")}</accepted>
<answer>${params.answer}</answer>`;
}
