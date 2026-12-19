-- Migration 48: a run of both ways asks a word of a book from both sides.

-- Whether an answer of the recall moves the word. A word asked from both
-- sides in a run counts once (`memory::recall::counts`): its first side
-- answered right waits for the other, and the side asked after a miss is
-- only practice. Both are kept, to know what the run has asked and to take
-- an answer back, and neither counts. Every answer given before this was the
-- only one of its word in its run: it counts, as it did.
ALTER TABLE word_events
  ADD COLUMN counts INTEGER NOT NULL DEFAULT 1 CHECK (counts IN (0, 1));
