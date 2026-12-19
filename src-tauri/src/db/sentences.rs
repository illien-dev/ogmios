//! The bank of sentences each word is asked with, by the word's key and
//! the chapter whose sense of it each one shows. How often one was shown is
//! counted from the answers that name it; which one comes next is
//! `books::sentences`.

use chrono::{DateTime, Utc};
use rusqlite::types::Type;
use rusqlite::{params, Connection, OptionalExtension, Row};

use super::practice::NOT_KNOWN;
use super::{new_id, ts};
use crate::books::sentences::{affirmed, other_hints, unaided};
use crate::books::vocab;
use crate::domain::{PartOfSpeech, VerbForm};
use crate::error::Result;

/// One sentence of a word's bank.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sentence {
    pub id: String,
    pub key: String,
    /// From the book, not written by the model.
    pub book: bool,
    /// The sentence, in English.
    pub text: String,
    /// The word as the sentence writes it: what fills its blank.
    pub form: String,
    /// That form in the learner's language.
    pub hint: String,
    /// The sentence in the learner's language.
    pub translation: String,
    /// Times it was shown: the answers given to it, anywhere, the ones
    /// understood only with it among them.
    pub shows: u32,
    /// The other English words its hint could be answered with, as the
    /// second look listed them; none while it has not been labelled.
    pub also: Vec<String>,
    /// The word's other translations in the form the hint has, as the
    /// second look listed them; none while it has not been labelled.
    pub hints: Vec<String>,
    /// The form a verb has in the sentence; none for any other word, and
    /// while it has not been labelled.
    pub verb_form: Option<VerbForm>,
    /// The chapter whose sense of the word it shows; none for a word of a
    /// conversation.
    pub chapter_id: Option<String>,
    /// The words of the sentence, besides the word, that fix the sense it
    /// has there; none while it has not been looked at for them.
    pub cue: Option<Vec<String>>,
}

const SENTENCE: &str = "SELECT s.id, s.key, s.source = 'book', s.sentence, s.form, s.hint,
            s.translation,
            (SELECT COUNT(*) FROM word_answers a WHERE a.sentence_id = s.id)
              + (SELECT COUNT(*) FROM word_events e WHERE e.sentence_id = s.id)
              + (SELECT COUNT(*) FROM understood_answers u WHERE u.sentence_id = s.id)
              + (SELECT COUNT(*) FROM understood_recalls r WHERE r.sentence_id = s.id),
            COALESCE(s.also, '[]'), COALESCE(s.hints, '[]'), s.verb_form, s.chapter_id,
            s.cue
     FROM word_sentences s";

/// A list kept as a JSON array in the column `at`.
fn list(row: &Row<'_>, at: usize) -> rusqlite::Result<Vec<String>> {
    let json: String = row.get(at)?;
    serde_json::from_str(&json)
        .map_err(|error| rusqlite::Error::FromSqlConversionFailure(at, Type::Text, error.into()))
}

fn sentence(row: &Row<'_>) -> rusqlite::Result<Sentence> {
    Ok(Sentence {
        id: row.get(0)?,
        key: row.get(1)?,
        book: row.get(2)?,
        text: row.get(3)?,
        form: row.get(4)?,
        hint: row.get(5)?,
        translation: row.get(6)?,
        shows: row.get(7)?,
        also: list(row, 8)?,
        hints: list(row, 9)?,
        verb_form: row.get(10)?,
        chapter_id: row.get(11)?,
        cue: row
            .get::<_, Option<String>>(12)?
            .map(|json| {
                serde_json::from_str(&json).map_err(|error| {
                    rusqlite::Error::FromSqlConversionFailure(12, Type::Text, error.into())
                })
            })
            .transpose()?,
    })
}

/// The sentences a word can be asked with: looked at and found good, and
/// not called bad since. With a `chapter`, only those of that chapter's
/// sense of it; without, those of every chapter. The oldest first.
pub fn bank(conn: &Connection, key: &str, chapter: Option<&str>) -> Result<Vec<Sentence>> {
    let mut stmt = conn.prepare_cached(&format!(
        "{SENTENCE} WHERE s.key = ?1 AND s.reviewed AND NOT s.discarded
           AND (?2 IS NULL OR s.chapter_id = ?2)
         ORDER BY s.created_at, s.rowid"
    ))?;
    let rows = stmt.query_map(params![key, chapter], sentence)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// One sentence a word can be asked with; none for one that is not in its
/// bank any more, or never was.
pub fn usable(conn: &Connection, id: &str) -> Result<Option<Sentence>> {
    Ok(conn
        .query_row(
            &format!("{SENTENCE} WHERE s.id = ?1 AND s.reviewed AND NOT s.discarded"),
            [id],
            sentence,
        )
        .optional()?)
}

/// A sentence and the form the word has in it, whatever became of it since
/// it was asked with.
pub fn text(conn: &Connection, id: &str) -> Result<Option<(String, String)>> {
    Ok(conn
        .query_row(
            "SELECT sentence, form FROM word_sentences WHERE id = ?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?)
}

/// The other English words the hint of a sentence could be answered with,
/// whatever became of the sentence since it was asked with.
pub fn also(conn: &Connection, id: &str) -> Result<Vec<String>> {
    let kept: Option<String> = conn
        .query_row(
            "SELECT COALESCE(also, '[]') FROM word_sentences WHERE id = ?1",
            [id],
            |row| row.get(0),
        )
        .optional()?;
    Ok(kept
        .map(|json| serde_json::from_str(&json))
        .transpose()?
        .unwrap_or_default())
}

/// Every form the word has in a sentence it was ever given.
pub fn forms(conn: &Connection, key: &str) -> Result<Vec<String>> {
    let mut stmt = conn
        .prepare_cached("SELECT DISTINCT form FROM word_sentences WHERE key = ?1 AND form != ''")?;
    let rows = stmt.query_map([key], |row| row.get(0))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Whether the word was ever given a sentence of this chapter, whatever
/// came of it: one that was is not asked about again there.
pub fn given(conn: &Connection, key: &str, chapter: &str) -> Result<bool> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM word_sentences
                        WHERE key = ?1 AND chapter_id = ?2 AND source = 'book')",
        [key, chapter],
        |row| row.get(0),
    )?)
}

/// Whether the model was asked to write sentences for the word in this
/// chapter's sense, whatever came of it.
pub fn written(conn: &Connection, key: &str, chapter: &str) -> Result<bool> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM sentence_writes WHERE key = ?1 AND chapter_id = ?2)",
        [key, chapter],
        |row| row.get(0),
    )?)
}

/// The model was asked to write sentences for the word in this chapter's
/// sense: it is not asked again.
pub fn wrote(conn: &Connection, key: &str, chapter: &str, now: DateTime<Utc>) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO sentence_writes (key, chapter_id, created_at) VALUES (?1, ?2, ?3)",
        params![key, chapter, ts(now)],
    )?;
    Ok(())
}

/// More sentences were asked for the word in this chapter's sense, after
/// the first ones.
pub fn refilled(conn: &Connection, key: &str, chapter: &str, now: DateTime<Utc>) -> Result<()> {
    conn.execute(
        "INSERT INTO sentence_refills (key, chapter_id, created_at) VALUES (?1, ?2, ?3)",
        params![key, chapter, ts(now)],
    )?;
    Ok(())
}

/// How many sentences the model wrote for the word in this chapter's sense,
/// kept or refused: what counts toward the most it is written.
pub fn written_count(conn: &Connection, key: &str, chapter: &str) -> Result<u32> {
    Ok(conn.query_row(
        "SELECT COUNT(*) FROM word_sentences
         WHERE key = ?1 AND chapter_id = ?2 AND source = 'model'",
        [key, chapter],
        |row| row.get(0),
    )?)
}

/// How many times the model was asked to write sentences for the word in
/// this chapter's sense since `since`, the first time included.
pub fn writes_since(
    conn: &Connection,
    key: &str,
    chapter: &str,
    since: DateTime<Utc>,
) -> Result<u32> {
    Ok(conn.query_row(
        "SELECT (SELECT COUNT(*) FROM sentence_writes
                 WHERE key = ?1 AND chapter_id = ?2 AND created_at >= ?3)
              + (SELECT COUNT(*) FROM sentence_refills
                 WHERE key = ?1 AND chapter_id = ?2 AND created_at >= ?3)",
        params![key, chapter, ts(since)],
        |row| row.get(0),
    )?)
}

/// The sentences the word was asked with in the sitting or the run
/// `sitting_id`, of practice or of the recall.
pub fn shown_during(conn: &Connection, key: &str, sitting_id: &str) -> Result<Vec<String>> {
    let mut stmt = conn.prepare_cached(
        "SELECT DISTINCT s.id FROM word_sentences s WHERE s.key = ?1 AND (
           EXISTS (SELECT 1 FROM word_answers a WHERE a.sentence_id = s.id AND a.sitting_id = ?2)
           OR EXISTS (SELECT 1 FROM word_events e WHERE e.sentence_id = s.id AND e.sitting_id = ?2)
           OR EXISTS (SELECT 1 FROM understood_answers u
                      WHERE u.sentence_id = s.id AND u.sitting_id = ?2)
           OR EXISTS (SELECT 1 FROM understood_recalls r
                      WHERE r.sentence_id = s.id AND r.sitting_id = ?2))",
    )?;
    let rows = stmt.query_map([key, sitting_id], |row| row.get(0))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// The sentence the word was asked with the last time, anywhere; none if
/// it never was asked with one.
pub fn last_shown(conn: &Connection, key: &str) -> Result<Option<String>> {
    Ok(conn
        .query_row(
            "SELECT shown.id FROM (
               SELECT s.id, a.created_at AS at FROM word_answers a
                 JOIN word_sentences s ON s.id = a.sentence_id WHERE s.key = ?1
               UNION ALL
               SELECT s.id, e.created_at FROM word_events e
                 JOIN word_sentences s ON s.id = e.sentence_id WHERE s.key = ?1
               UNION ALL
               SELECT s.id, u.created_at FROM understood_answers u
                 JOIN word_sentences s ON s.id = u.sentence_id WHERE s.key = ?1
               UNION ALL
               SELECT s.id, r.created_at FROM understood_recalls r
                 JOIN word_sentences s ON s.id = r.sentence_id WHERE s.key = ?1
             ) shown ORDER BY shown.at DESC LIMIT 1",
            [key],
            |row| row.get(0),
        )
        .optional()?)
}

/// Whether the chapter is of a deleted book: the sentences of its text are
/// not asked about any more.
pub fn archived(conn: &Connection, chapter: &str) -> Result<bool> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM book_chapters c
                        JOIN archived_books a ON a.book_id = c.book_id WHERE c.id = ?1)",
        [chapter],
        |row| row.get(0),
    )?)
}

/// What a sentence is kept with.
pub struct NewSentence<'a> {
    pub key: &'a str,
    /// The chapter whose sense of the word it shows; none for a word of a
    /// conversation.
    pub chapter: Option<&'a str>,
    pub book: bool,
    pub sentence: &'a str,
    pub form: &'a str,
    pub hint: &'a str,
    pub translation: &'a str,
}

/// Keeps a sentence, to be looked at before it is used. One the word
/// already has is left as it is.
pub fn add(conn: &Connection, new: &NewSentence<'_>, now: DateTime<Utc>) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO word_sentences
           (id, key, source, sentence, form, hint, translation, created_at, chapter_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            new_id(),
            new.key,
            if new.book { "book" } else { "model" },
            new.sentence,
            new.form,
            new.hint,
            new.translation,
            ts(now),
            new.chapter
        ],
    )?;
    Ok(())
}

/// A sentence of the chapter that is never to be asked with, kept so that
/// it is not asked about again: one whose gloss the code refused.
pub fn refuse(
    conn: &Connection,
    (key, chapter): (&str, &str),
    sentence: &str,
    now: DateTime<Utc>,
) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO word_sentences
           (id, key, source, sentence, form, hint, translation, reviewed, discarded, created_at,
            chapter_id)
         VALUES (?1, ?2, 'book', ?3, '', '', '', 1, 1, ?4, ?5)",
        params![new_id(), key, sentence, ts(now), chapter],
    )?;
    Ok(())
}

/// The sentences waiting to be looked at, the oldest first.
pub fn unreviewed(conn: &Connection) -> Result<Vec<Sentence>> {
    let mut stmt = conn.prepare_cached(&format!(
        "{SENTENCE} WHERE NOT s.reviewed ORDER BY s.created_at, s.rowid"
    ))?;
    let rows = stmt.query_map([], sentence)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// What the second look says of a sentence beside whether it is good.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Labels {
    /// The other English words its hint could be answered with.
    pub also: Vec<String>,
    /// The word's other translations, in the form the hint has.
    pub hints: Vec<String>,
    /// The form a verb has in it.
    pub verb_form: Option<VerbForm>,
    /// The words of it that fix the sense its word has there.
    pub cue: Vec<String>,
    /// What its hint says that its word means anywhere, in its base form.
    pub general: Vec<String>,
}

/// A sentence was looked at: a good one can be asked with from now on.
pub fn review(conn: &Connection, id: &str, good: bool, labels: &Labels) -> Result<()> {
    conn.execute(
        "UPDATE word_sentences SET reviewed = 1, discarded = ?2, also = NULL WHERE id = ?1",
        params![id, !good],
    )?;
    label(conn, id, labels)
}

/// The sentences asked with that were looked at before one of its labels
/// was asked for, the oldest first: the other English words for their hint,
/// the word's other translations in the form of the hint, or what the hint
/// says the word means anywhere; and, for a word some other word is written
/// alike to, the words that fix its sense.
pub fn unlabelled(conn: &Connection) -> Result<Vec<Sentence>> {
    let mut stmt = conn.prepare_cached(&format!(
        "{SENTENCE} WHERE s.reviewed AND NOT s.discarded
           AND (s.also IS NULL OR s.hints IS NULL OR s.general IS NULL
                OR (s.cue IS NULL AND EXISTS (
                      SELECT 1 FROM chapter_words w
                      JOIN chapter_words o ON o.key = w.key
                      WHERE w.key = s.key AND o.sense_id IS NOT w.sense_id)))
         ORDER BY s.created_at, s.rowid"
    ))?;
    let rows = stmt.query_map([], sentence)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// What the second look says of a sentence ([`Labels`]). The other English
/// words it already has are kept: a sentence labelled again for something
/// else does not lose them to a look that says nothing of it.
pub fn label(conn: &Connection, id: &str, labels: &Labels) -> Result<()> {
    conn.execute(
        "UPDATE word_sentences
         SET also = COALESCE(also, ?2), hints = ?3, verb_form = ?4, cue = ?5, general = ?6
         WHERE id = ?1",
        params![
            id,
            serde_json::to_string(&labels.also)?,
            serde_json::to_string(&labels.hints)?,
            labels.verb_form,
            serde_json::to_string(&labels.cue)?,
            serde_json::to_string(&labels.general)?
        ],
    )?;
    // What a sentence says its word means anywhere, its sense means: right
    // beside every sentence, and with none (`db::senses`).
    let of: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT key, chapter_id FROM word_sentences WHERE id = ?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    if let Some((key, Some(chapter))) = of {
        if let Some(word) = word_in(conn, &key, &chapter)? {
            for text in &labels.general {
                super::senses::add(conn, &word, text)?;
            }
        }
    }
    Ok(())
}

/// A sentence is glossed again, and looked at again: it keeps its place in
/// the bank and the answers given to it, with what it is now said to be.
pub fn regloss(conn: &Connection, sentence: &Sentence, labels: &Labels) -> Result<()> {
    conn.execute(
        "UPDATE word_sentences
         SET hint = ?2, translation = ?3, also = ?4, hints = ?5, verb_form = ?6, cue = ?7
         WHERE id = ?1",
        params![
            sentence.id,
            sentence.hint,
            sentence.translation,
            serde_json::to_string(&labels.also)?,
            serde_json::to_string(&labels.hints)?,
            labels.verb_form,
            serde_json::to_string(&labels.cue)?
        ],
    )?;
    Ok(())
}

/// Gives every sentence kept its hint and its other hints without the words
/// of the learner's `lang` for English ones outside its form
/// (`books::sentences::unaided`): a sentence glossed before this was asked
/// for is asked as one glossed now. Changes nothing the second time; how
/// many sentences it changed.
///
/// A sentence already looked at also loses what a negation outside its
/// form gives its hints (`books::sentences::affirmed`): "tendría ninguna
/// oportunidad" for "stand a chance" in "wouldn't stand a chance". One not
/// looked at yet keeps it until it is, so that it is looked at as the
/// words its translation has.
pub fn unaid(conn: &Connection, lang: &str) -> Result<usize> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, form, hint, COALESCE(hints, '[]'), hints IS NULL, key, sentence, reviewed,
                chapter_id
         FROM word_sentences WHERE hint != ''",
    )?;
    let rows = stmt
        .query_map([], |row| {
            Ok(Kept {
                id: row.get(0)?,
                form: row.get(1)?,
                hint: row.get(2)?,
                hints: list(row, 3)?,
                unlabelled: row.get(4)?,
                key: row.get(5)?,
                sentence: row.get(6)?,
                reviewed: row.get(7)?,
                chapter_id: row.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut changed = 0_usize;
    for row in rows {
        let (mut new_hint, mut new_hints) = unaided_all(&row, lang, &[]);
        if row.reviewed && (new_hint != row.hint || new_hints != row.hints) {
            // The word's own translations decide what is its own: read only
            // for the few sentences a negation outside the form changes.
            let (_, base) = meaning(conn, &row.key, row.chapter_id.as_deref())?;
            (new_hint, new_hints) = unaided_all(&row, lang, &base);
        }
        if new_hint == row.hint && new_hints == row.hints {
            continue;
        }
        // One not labelled yet stays so: the next run labels it.
        let json = (!row.unlabelled)
            .then(|| serde_json::to_string(&new_hints))
            .transpose()?;
        conn.execute(
            "UPDATE word_sentences SET hint = ?2, hints = ?3 WHERE id = ?1",
            params![row.id, new_hint, json],
        )?;
        changed += 1;
    }
    Ok(changed)
}

/// A sentence kept, as [`unaid`] reads it.
struct Kept {
    id: String,
    key: String,
    sentence: String,
    form: String,
    hint: String,
    hints: Vec<String>,
    unlabelled: bool,
    reviewed: bool,
    chapter_id: Option<String>,
}

/// The hint and the other hints of a sentence kept, without the words for
/// English ones outside its form and, once it was looked at, without what
/// a negation outside it gives them; `base` is the word's translations.
fn unaided_all(row: &Kept, lang: &str, base: &[String]) -> (String, Vec<String>) {
    // Without its "no" first: the auxiliary after it is then the first word.
    let clear = |hint: &str| {
        let hint = if row.reviewed {
            affirmed(hint, (&row.form, &row.sentence), base, lang)
        } else {
            hint.to_owned()
        };
        unaided(&hint, &row.form, lang)
    };
    let hint = clear(&row.hint);
    let listed: Vec<String> = row.hints.iter().map(|each| clear(each)).collect();
    let hints = other_hints(&listed, (&hint, &row.form, lang), &[]);
    (hint, hints)
}

/// The other words the learner has that are shown as one of these
/// `translations`, in every form their chapters write them: what a learner
/// asked for the word of `key` in English may well type instead of it.
pub fn rivals(conn: &Connection, key: &str, translations: &[String]) -> Result<Vec<String>> {
    let mut stmt = conn.prepare_cached(
        "SELECT DISTINCT w.lemma, w.forms FROM chapter_words w
         JOIN word_translations t ON t.word_id = w.id AND t.source = 'extraction'
         WHERE w.key != ?1 AND t.text IN (SELECT value FROM json_each(?2))
         ORDER BY w.created_at, w.id",
    )?;
    let rows = stmt
        .query_map(params![key, serde_json::to_string(translations)?], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })?
        .collect::<rusqlite::Result<Vec<(String, String)>>>()?;
    let mut all = Vec::new();
    for (lemma, forms) in rows {
        all.push(lemma);
        all.extend(serde_json::from_str::<Vec<String>>(&forms)?);
    }
    Ok(all)
}

/// The learner called the sentence bad: it is not asked with again.
pub fn discard(conn: &Connection, id: &str) -> Result<()> {
    conn.execute(
        "UPDATE word_sentences SET discarded = 1 WHERE id = ?1",
        [id],
    )?;
    Ok(())
}

/// What kind of word a chapter's word is, when the chapter says.
pub fn part_of_speech(conn: &Connection, word_id: &str) -> Result<Option<PartOfSpeech>> {
    Ok(conn.query_row(
        "SELECT part_of_speech FROM chapter_words WHERE id = ?1",
        [word_id],
        |row| row.get(0),
    )?)
}

/// The words of a chapter the learner has not said they know, each with its
/// key: the ones still to learn first, most frequent first.
pub fn chapter_keys(conn: &Connection, chapter_id: &str) -> Result<Vec<(String, String)>> {
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT w.id, w.key FROM chapter_words w
         WHERE w.chapter_id = ?1 AND {NOT_KNOWN}
         ORDER BY w.done_at IS NOT NULL, w.occurrences DESC, w.key"
    ))?;
    let rows = stmt.query_map([chapter_id], |row| Ok((row.get(0)?, row.get(1)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// The text of a chapter: the only one whose sentences show its sense of
/// its words.
pub fn chapter_text(conn: &Connection, chapter_id: &str) -> Result<String> {
    Ok(conn.query_row(
        "SELECT text FROM book_chapters WHERE id = ?1",
        [chapter_id],
        |row| row.get(0),
    )?)
}

/// The word of `key` as a chapter has it; none when that chapter does not.
pub fn word_in(conn: &Connection, key: &str, chapter: &str) -> Result<Option<String>> {
    Ok(conn
        .query_row(
            "SELECT id FROM chapter_words WHERE key = ?1 AND chapter_id = ?2",
            [key, chapter],
            |row| row.get(0),
        )
        .optional()?)
}

/// What a word is called and what it means, by its key: as `chapter` says
/// when it has the word, otherwise as the first chapter that has it says,
/// the translation the learner answers with most first; or, for a word of a
/// conversation, as it was asked for there. A key nothing has any more is
/// its own name.
pub fn meaning(
    conn: &Connection,
    key: &str,
    chapter: Option<&str>,
) -> Result<(String, Vec<String>)> {
    let of_book: Option<(String, String)> = conn
        .query_row(
            "SELECT id, lemma FROM chapter_words WHERE key = ?1
             ORDER BY chapter_id IS NOT ?2, created_at, id LIMIT 1",
            params![key, chapter],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    if let Some((word_id, lemma)) = of_book {
        let part = part_of_speech(conn, &word_id)?;
        let used = super::words::Used::load(conn, Some(key))?;
        return Ok((lemma, used.order(conn, (key, &word_id), part)?));
    }
    let mut stmt = conn.prepare_cached(
        "SELECT english, asked FROM vocab WHERE asked IS NOT NULL ORDER BY created_at, rowid",
    )?;
    let asked = stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(asked
        .into_iter()
        .find(|(english, _)| vocab::key(english) == key)
        .map_or_else(
            || (key.to_owned(), Vec::new()),
            |(english, asked)| (english, vec![asked]),
        ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_a_sentence_says_its_word_means_anywhere_is_right_in_every_chapter() {
        use crate::db::words::tests::{book, word};
        use crate::domain::Depth;

        let conn = crate::db::open_in_memory().expect("db");
        crate::db::profile::save_profile(&conn, &crate::db::profile::tests::profile())
            .expect("profile");
        let chapters = book(&conn, "b", &["one", "two"]);
        let now = chrono::Utc::now();
        for chapter in &chapters {
            let lichen = [word("lichen-like", &["parecido al liquen"], 1)];
            crate::db::words::finish(&conn, chapter, Depth::Most, &lichen, now).expect("finish");
        }
        let new = NewSentence {
            key: "lichen like",
            chapter: Some(&chapters[0]),
            book: false,
            sentence: "The cave floor had lichen-like patches.",
            form: "lichen-like",
            hint: "similares al liquen",
            translation: "El suelo tenía manchas similares al liquen.",
        };
        add(&conn, &new, now).expect("add");
        let waiting = unreviewed(&conn).expect("waiting").remove(0);
        let labels = Labels {
            general: vec!["similar al liquen".into(), "Parecidos al liquen".into()],
            ..Labels::default()
        };
        review(&conn, &waiting.id, true, &labels).expect("review");
        // Looked at for it: not put to the look again.
        assert_eq!(unlabelled(&conn).expect("unlabelled").len(), 0);

        for chapter in &chapters {
            let id = word_in(&conn, "lichen like", chapter)
                .expect("id")
                .expect("word");
            let row = crate::db::practice::word(&conn, &id).expect("word");
            // Right from now on, in both chapters; one it had is not twice.
            assert_eq!(
                row.translations,
                ["parecido al liquen", "similar al liquen"]
            );
            // It is asked with what the chapters were prepared with, and
            // the synonym is listed as accepted once it is answered.
            assert_eq!(row.listed(), ["parecido al liquen"]);
            assert_eq!(row.accepted(), ["parecido al liquen", "similar al liquen"]);
        }
    }

    #[test]
    fn the_sentences_shown_in_a_run_and_the_last_one_are_known() {
        let conn = crate::db::open_in_memory().expect("db");
        conn.execute_batch(
            "INSERT INTO recall_sittings (id, started_at) VALUES ('r1', '2026-01-01'),
                                                              ('r2', '2026-01-02');
             INSERT INTO word_sentences
               (id, key, source, sentence, form, hint, translation, created_at,
                reviewed, discarded)
             VALUES ('a', 'fair', 'model', 'A fair trial.', 'fair', 'justo', 'Un juicio justo.',
                     '2026-01-01', 1, 0),
                    ('b', 'fair', 'model', 'A fair deal.', 'fair', 'justo', 'Un trato justo.',
                     '2026-01-01', 1, 0);
             INSERT INTO word_events (key, kind, direction, answer, sitting_id, created_at,
                                      sentence_id)
             VALUES ('fair', 'right', 'recognition', 'justo', 'r1', '2026-01-01T10:00', 'a'),
                    ('fair', 'miss', 'recognition', 'x', 'r2', '2026-01-02T10:00', 'b');",
        )
        .expect("rows");
        assert_eq!(shown_during(&conn, "fair", "r1").expect("shown"), ["a"]);
        assert_eq!(
            shown_during(&conn, "fair", "r3").expect("shown"),
            Vec::<String>::new()
        );
        assert_eq!(
            last_shown(&conn, "fair").expect("last").as_deref(),
            Some("b")
        );
    }
}
