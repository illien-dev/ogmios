-- Migration 47: every word is looked at again for the kind of its translations.

-- "crafting", a noun in "crafting material", was kept with "fabricar" and
-- "elaborar" beside "fabricación": verbs, taken for right on a card that
-- asks for a noun. The look now says what kind of word each translation is,
-- and code takes from a word the ones of another kind (`db::words::check`).
-- Only a noun, a verb, an adjective and an adverb are told apart: an
-- expression is said in words of any kind, and is left as it is. Their
-- answers and how far they are stay.
UPDATE chapter_words SET checked = 0
WHERE checked = 1
  AND (part_of_speech IS NULL
    OR part_of_speech IN ('noun', 'verb', 'phrasalVerb', 'adjective', 'adverb'));
