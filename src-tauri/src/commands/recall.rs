//! The daily recall: a short run over the learned words that are due today,
//! of every book and every conversation, each asked once and checked by code
//! like an answer of practice. A right answer sends the word further away
//! and a miss brings it back sooner (`memory::recall`).
//!
//! Its answers are events of the word, never answers of a chapter: a miss
//! here does not reopen the word where it was learned. A run keeps no words
//! of its own: it asks the most overdue ones as they stand, of the effort
//! it was started for, in an order drawn for it, until it has asked the
//! words it was started for or none is due.
//! No request to the model is made.
//!
//! A word's sentences come from every chapter that has it, and each one is
//! judged by the sense its own chapter gives the word: a book can mean
//! something else by it than another. When the chapters do not agree, the
//! sentence shows from the start, and an answer that is the word's meaning
//! in another book is no miss.

use chrono::{DateTime, Utc};
use rusqlite::Connection;
use tauri::AppHandle;

use super::board::review_minutes;
use super::ladder::{rise, Climb, ALONE};
use super::practice::{
    all_small, another, asked_with, by_word, climb, clue, in_place, item_tied, next_sentence,
    shown_sentence, small, tie, whole, Judged, Shown, Tries,
};
use super::profile::require_profile;
use super::run;
use super::sentences::{refill, refill_after};
use crate::books::practice::{accepts_english, pace, pass_progress, pick, seed, SIZES};
use crate::books::sentences::{or_other, Verdict};
use crate::books::spelling::Spelling;
use crate::db::practice::pace_sample;
use crate::db::practice::WordRow;
use crate::db::recall::{self, RecallWord, RunRow, Source};
use crate::db::sentences::{self, Sentence};
use crate::db::{practice, profile};
use crate::domain::{
    Direction, EffortDue, PracticeItem, Recall, RecallAnswer, RecallOptions, RecallPlan,
    RecallState, RecallStep, RecallSummary, SentencePart, SessionSize, Strength, Ways, WordEffort,
    WordHint,
};
use crate::error::{Error, Result};
use crate::memory::recall::{direction, strength};
use crate::Ctx;

/// Whether a run of these `ways` asks the word. One asked for in a
/// conversation is only ever asked towards English: what the learner wrote
/// then is what it is asked by, not a translation to check an answer with.
fn asks(word: &RecallWord, ways: Ways) -> bool {
    match word.source {
        Source::Book { .. } => true,
        Source::Chat { .. } => ways != Ways::Recognition,
    }
}

/// How many words a run has asked: the turn of the one it is asking. A word
/// understood only with its sentence was asked too.
fn turn(conn: &Connection, run: &RunRow) -> Result<usize> {
    let (right, missed) = recall::answered(conn, &run.id)?;
    let understood = recall::understood_keys(conn, &run.id)?.len();
    Ok(usize::try_from(right.saturating_add(missed))
        .unwrap_or(usize::MAX)
        .saturating_add(understood))
}

/// The words due that the run can still ask: those of its effort, and not
/// the ones it found understood only with their sentence.
fn due_in(conn: &Connection, run: &RunRow, now: DateTime<Utc>) -> Result<Vec<RecallWord>> {
    let understood = recall::understood_keys(conn, &run.id)?;
    Ok(due(conn, run.ways, now)?
        .into_iter()
        .filter(|word| run.effort.is_none_or(|effort| word.effort == effort))
        .filter(|word| !understood.contains(&word.key))
        .collect())
}

/// Which way a run asks the word on this `turn` of it
/// (`memory::recall::direction`).
fn way(conn: &Connection, word: &RecallWord, (ways, turn): (Ways, usize)) -> Result<Direction> {
    Ok(match word.source {
        Source::Book { .. } => direction(recall::last_way(conn, &word.key)?, turn, ways),
        Source::Chat { .. } => Direction::Production,
    })
}

/// The learned words due by `now` that a run of these `ways` asks, the most
/// overdue first.
pub(crate) fn due(conn: &Connection, ways: Ways, now: DateTime<Utc>) -> Result<Vec<RecallWord>> {
    let mut due: Vec<RecallWord> = recall::words(conn)?
        .into_iter()
        .filter(|word| word.standing.due_at <= now && asks(word, ways))
        .collect();
    due.sort_by(|a, b| (a.standing.due_at, &a.key).cmp(&(b.standing.due_at, &b.key)));
    Ok(due)
}

/// The word as the chapter of `sentence` has it: what the sentence means
/// by it. The one it was learned as when that chapter has it no more.
fn as_in(conn: &Connection, word_id: &str, sentence: &Sentence) -> Result<WordRow> {
    let there = match sentence.chapter_id.as_deref() {
        Some(chapter) => sentences::word_in(conn, &sentence.key, chapter)?,
        None => None,
    };
    practice::word(conn, there.as_deref().unwrap_or(word_id))
}

/// The word as a run asks it. It goes by its key: it is of no chapter.
/// With a bank it comes in one of its sentences, of any chapter, a
/// different one each time (`commands::practice::next_sentence`); until it
/// has one, as it was learned. The sentence shows from the start when the
/// chapters that have the word give it different senses.
fn asked(
    conn: &Connection,
    word: &RecallWord,
    direction: Direction,
    run_id: &str,
) -> Result<PracticeItem> {
    // A word of a conversation is of no book: it has no sentence.
    if let Source::Book { word_id } = &word.source {
        let learned = practice::word(conn, word_id)?;
        let likely = super::ladder::tied(conn, &learned, None)?;
        let asked_as = (&*word.key, &*learned.sentence, &*learned.lemma);
        if let Some(sentence) = next_sentence(conn, asked_as, None, (run_id, likely))? {
            let row = as_in(conn, word_id, &sentence)?;
            let tied = super::ladder::tied(conn, &row, None)?;
            let few = super::ladder::short_of(&row, Some(&sentence));
            let asked = asked_with((word.key.clone(), &row), &sentence, direction);
            let whole = in_place(&sentence, Direction::Recognition).unwrap_or_default();
            return Ok(tie(asked, few, whole, tied));
        }
    }
    Ok(match &word.source {
        Source::Book { word_id } => PracticeItem {
            word_id: word.key.clone(),
            ..item_tied(conn, practice::word(conn, word_id)?, direction)?
        },
        Source::Chat { asked } => PracticeItem {
            word_id: word.key.clone(),
            direction,
            prompt: small(asked),
            part_of_speech: None,
            context: None,
            native_context: None,
            sentence_id: None,
            verb_form: None,
            irregular: None,
        },
    })
}

/// What the run shows next: one of the due words, drawn among the most
/// overdue it still has room for, or its summary when it has asked its
/// share or none is due. That is its end, and it is stamped.
fn step(conn: &Connection, run: &RunRow, now: DateTime<Utc>) -> Result<RecallStep> {
    let (right, missed) = recall::answered(conn, &run.id)?;
    let turn = turn(conn, run)?;
    let answered = u32::try_from(turn).unwrap_or(u32::MAX);
    let due = due_in(conn, run, now)?;
    let room = if run.finished {
        0
    } else {
        run.size
            .map_or(usize::MAX, |size| {
                usize::try_from(size).unwrap_or(usize::MAX)
            })
            .saturating_sub(turn)
            .min(due.len())
    };
    let drawn = pick(seed(&run.id), turn, room).and_then(|at| due.get(at));
    let Some(word) = drawn else {
        recall::finish(conn, &run.id, now)?;
        return Ok(RecallStep::Summary {
            summary: RecallSummary {
                right,
                missed,
                left: u32::try_from(due.len()).unwrap_or(u32::MAX),
            },
            progress: pass_progress(answered, 0),
        });
    };
    Ok(RecallStep::Item {
        item: asked(conn, word, way(conn, word, (run.ways, turn))?, &run.id)?,
        progress: pass_progress(answered, room),
    })
}

/// How many learned words are due by `now`, in any way.
pub(super) fn due_count(conn: &Connection, now: DateTime<Utc>) -> Result<u32> {
    let due = due(conn, Ways::Both, now)?.len();
    Ok(u32::try_from(due).unwrap_or(u32::MAX))
}

/// What is due today, and how strong the learned words are.
pub fn state(ctx: Ctx<'_>, now: DateTime<Utc>) -> Result<RecallState> {
    let words = recall::words(&*ctx.conn()?)?;
    let count = |of: &dyn Fn(&RecallWord) -> bool| {
        u32::try_from(words.iter().filter(|word| of(word)).count()).unwrap_or(u32::MAX)
    };
    let strong = |level: Strength| count(&|word| strength(word.standing.step) == level);
    Ok(RecallState {
        due: count(&|word| word.standing.due_at <= now),
        fresh: strong(Strength::New),
        settling: strong(Strength::Settling),
        firm: strong(Strength::Firm),
    })
}

/// The efforts a run can be started for, hardest first.
const EFFORTS: [WordEffort; 3] = [WordEffort::Hard, WordEffort::Mid, WordEffort::Easy];

/// What a run in these `ways` can be started with by `now`: the words due
/// of each effort with the sizes on offer, as the chapters offer theirs,
/// and every word due at once. Each with about how long it takes at the
/// learner's pace, one answer a word.
pub fn options(ctx: Ctx<'_>, ways: Ways, now: DateTime<Utc>) -> Result<RecallOptions> {
    let conn = ctx.conn()?;
    let due = due(&conn, ways, now)?;
    let (answers, gaps) = pace_sample(&conn)?;
    let pace = pace(answers, &gaps);
    let size = |words: usize, size: Option<u32>| {
        let words = u32::try_from(words).unwrap_or(u32::MAX);
        let words = size.map_or(words, |size| size.min(words));
        SessionSize {
            size,
            words,
            minutes: review_minutes(words, pace),
        }
    };
    let efforts = EFFORTS
        .into_iter()
        .map(|effort| {
            let count = due.iter().filter(|word| word.effort == effort).count();
            let words = u32::try_from(count).unwrap_or(u32::MAX);
            EffortDue {
                effort,
                due: words,
                sizes: SIZES
                    .iter()
                    .filter(|each| words > **each)
                    .map(|each| size(count, Some(*each)))
                    .chain([size(count, None)])
                    .collect(),
            }
        })
        .collect();
    Ok(RecallOptions {
        efforts,
        all: size(due.len(), None),
    })
}

/// Starts a run in these `ways` of ten words at most, of any effort, as
/// every run was before the learner could choose.
#[cfg(test)]
pub fn start(ctx: Ctx<'_>, ways: Ways, now: DateTime<Utc>) -> Result<Recall> {
    let plan = RecallPlan {
        ways,
        effort: None,
        size: Some(u32::try_from(crate::memory::recall::SIZE).unwrap_or(u32::MAX)),
    };
    start_plan(ctx, plan, now)
}

/// Starts a run as `plan` says and gives its first word, or its summary
/// when nothing is due.
pub fn start_plan(ctx: Ctx<'_>, plan: RecallPlan, now: DateTime<Utc>) -> Result<Recall> {
    let mut conn = ctx.conn()?;
    let tx = conn.transaction()?;
    let run = recall::run(&tx, &recall::start(&tx, plan, now)?)?;
    let step = step(&tx, &run, now)?;
    tx.commit()?;
    Ok(Recall { id: run.id, step })
}

/// Judges an answer to the word asked in a direction: by what the word
/// means, whatever sentence it was asked beside (`commands::practice::by_word`).
/// Towards English, another word the learner has for what was shown is no
/// miss, whatever the word is from (`books::sentences::or_other`).
fn check(
    conn: &Connection,
    word: &RecallWord,
    sentence: Option<&Sentence>,
    (direction, answer): (Direction, &str),
    (native_lang, spelling): (&str, Spelling),
) -> Result<Judged> {
    let how = (native_lang, spelling);
    match &word.source {
        Source::Book { word_id } => {
            let row = match sentence {
                Some(sentence) => as_in(conn, word_id, sentence)?,
                None => practice::word(conn, word_id)?,
            };
            by_word(conn, &row, sentence, (direction, answer), how)
        }
        Source::Chat { asked } => {
            let verdict = if accepts_english(answer, &word.english, &[], spelling) {
                Verdict::Right
            } else {
                Verdict::Miss
            };
            let rivals = sentences::rivals(conn, &word.key, std::slice::from_ref(asked))?;
            Ok(Judged {
                verdict: or_other(verdict, answer, &rivals, spelling),
                accepted: vec![word.english.clone()],
                exact: None,
                exact_base: false,
                asked_form: None,
                kind: None,
            })
        }
    }
}

/// What an answer to a word of a book, as the chapter of its sentence has
/// it, comes to on its steps (`commands::ladder`): a word written alike
/// to another one is told apart there. A word of a conversation has none.
fn steps(
    conn: &Connection,
    (word, sentence): (&RecallWord, Option<&Sentence>),
    (direction, answer, rung): (Direction, &str, u8),
    right: bool,
    how: (&str, Spelling),
) -> Result<Climb> {
    let row = match (&word.source, sentence) {
        (Source::Book { word_id }, Some(each)) => Some(as_in(conn, word_id, each)?),
        (Source::Book { word_id }, None) => Some(practice::word(conn, word_id)?),
        (Source::Chat { .. }, _) => None,
    };
    Ok(match &row {
        Some(row) => rise(conn, (row, sentence), (direction, answer, rung), right, how)?,
        None => Climb::Off,
    })
}

/// What a hint to the word is made of (`commands::practice::clue`). A word
/// of a conversation is asked for its English: the hint is to that, after
/// the sentence of its bank it is asked with, if any.
fn clue_of(
    conn: &Connection,
    word: &RecallWord,
    sentence: Option<&Sentence>,
    direction: Direction,
) -> Result<(String, Option<Vec<SentencePart>>)> {
    Ok(match &word.source {
        Source::Book { word_id } => clue(&practice::word(conn, word_id)?, sentence, direction),
        Source::Chat { .. } => (
            sentence.map_or_else(|| word.english.clone(), |each| each.form.clone()),
            sentence.and_then(|each| in_place(each, direction)),
        ),
    })
}

/// Checks one answer of a run, keeps it, and says what comes next. The word
/// has to be one the run can ask: due, and asked in its ways. An empty
/// answer is "I don't know": a miss like any other.
#[cfg(test)]
pub fn answer(
    ctx: Ctx<'_>,
    run_id: &str,
    key: &str,
    answer: &str,
    now: DateTime<Utc>,
) -> Result<RecallAnswer> {
    answer_shown(ctx, run_id, key, (answer, Shown::default()), now)
}

/// [`answer`], for a word asked with a sentence of its bank: the answer
/// names that sentence and is checked against it, with one more try for
/// the word in a form that does not fill the blank, or for another word
/// for what was shown (`commands::practice::answer_shown`).
pub fn answer_shown(
    ctx: Ctx<'_>,
    run_id: &str,
    key: &str,
    (answer, shown): (&str, Shown<'_>),
    now: DateTime<Utc>,
) -> Result<RecallAnswer> {
    let mut conn = ctx.conn()?;
    let native_lang = require_profile(&conn)?.native_lang;
    let spelling = profile::spelling(&conn)?;
    let tx = conn.transaction()?;
    let run = recall::run(&tx, run_id)?;
    let word = due_in(&tx, &run, now)?
        .into_iter()
        .find(|word| word.key == key)
        .filter(|_| !run.finished)
        .ok_or_else(|| Error::Invalid("this word is not being asked".into()))?;
    let direction = way(&tx, &word, (run.ways, turn(&tx, &run)?))?;
    let sentence = shown_sentence(&tx, key, shown)?;
    let judged = check(
        &tx,
        &word,
        sentence.as_ref(),
        (direction, answer),
        (&native_lang, spelling),
    )?;
    let climbed = steps(
        &tx,
        (&word, sentence.as_ref()),
        (direction, answer, shown.rung),
        judged.is_right(),
        (&native_lang, spelling),
    )?;
    match climbed {
        Climb::Up(ladder) => {
            return Ok(RecallAnswer {
                ladder: Some(ladder),
                ..unanswered(step(&tx, &run, now)?)
            });
        }
        Climb::Understood(tip) => {
            let spent = sentence.as_ref().map(|each| each.id.as_str());
            recall::understood(&tx, &run.id, key, (spent, now))?;
            let step = step(&tx, &run, now)?;
            tx.commit()?;
            return Ok(RecallAnswer {
                again: false,
                accepted: all_small(&judged.accepted),
                sentence: sentence.as_ref().map(whole),
                understood: Some(tip),
                ..unanswered(step)
            });
        }
        Climb::Off => {}
    }
    if judged.is_no_answer() && !shown.second && shown.rung == ALONE {
        let told = if judged.verdict == Verdict::OtherWord {
            let (answer, context) = clue_of(&tx, &word, sentence.as_ref(), direction)?;
            Some(another(&answer, context))
        } else {
            None
        };
        return Ok(RecallAnswer {
            another: told,
            other_kind: judged.kind,
            asked_form: judged.asked_form,
            ..unanswered(step(&tx, &run, now)?)
        });
    }
    let correct = judged.is_right();
    let answer_id = recall::record(
        &tx,
        &run.id,
        (key, direction),
        (answer.trim(), correct),
        (sentence.as_ref().map(|each| each.id.as_str()), now),
    )?;
    let step = step(&tx, &run, now)?;
    tx.commit()?;
    Ok(RecallAnswer {
        correct,
        accepted: all_small(&judged.accepted),
        step,
        answer_id,
        again: false,
        another: None,
        other_kind: None,
        helped: correct && shown.helped(),
        exact: judged.exact.as_deref().map(small),
        exact_base: judged.exact_base,
        asked_form: None,
        sentence: sentence.as_ref().map(whole),
        ladder: None,
        understood: None,
    })
}

/// An answer that keeps nothing: the learner has one more try.
fn unanswered(step: RecallStep) -> RecallAnswer {
    RecallAnswer {
        correct: false,
        accepted: Vec::new(),
        step,
        answer_id: 0,
        again: true,
        another: None,
        other_kind: None,
        helped: false,
        exact: None,
        exact_base: false,
        asked_form: None,
        sentence: None,
        ladder: None,
        understood: None,
    }
}

/// The hint the learner asked for on the word a run is showing
/// ([`clue_of`]). Nothing is kept.
pub fn hint(
    ctx: Ctx<'_>,
    run_id: &str,
    key: &str,
    (sentence_id, asked): (Option<&str>, usize),
    now: DateTime<Utc>,
) -> Result<WordHint> {
    let conn = ctx.conn()?;
    let run = recall::run(&conn, run_id)?;
    let word = due_in(&conn, &run, now)?
        .into_iter()
        .find(|word| word.key == key)
        .filter(|_| !run.finished)
        .ok_or_else(|| Error::Invalid("this word is not being asked".into()))?;
    let shown = Shown {
        sentence_id,
        ..Shown::default()
    };
    let sentence = shown_sentence(&conn, key, shown)?;
    let direction = way(&conn, &word, (run.ways, turn(&conn, &run)?))?;
    let (answer, context) = clue_of(&conn, &word, sentence.as_ref(), direction)?;
    Ok(climb(&answer, context, asked))
}

/// "This sentence is bad" on the answer just given in a run: the sentence
/// is never asked with again and the answer is taken back, so the word is
/// due as it was. Only the last answer of the run can be.
pub fn discard(
    ctx: Ctx<'_>,
    run_id: &str,
    answer_id: i64,
    now: DateTime<Utc>,
) -> Result<RecallStep> {
    let mut conn = ctx.conn()?;
    let tx = conn.transaction()?;
    let Some(sentence_id) = recall::latest_sentence(&tx, run_id, answer_id)? else {
        return Err(Error::Invalid("this answer cannot be taken back".into()));
    };
    sentences::discard(&tx, &sentence_id)?;
    recall::void(&tx, run_id, answer_id)?;
    let step = step(&tx, &recall::run(&tx, run_id)?, now)?;
    tx.commit()?;
    Ok(step)
}

#[tauri::command]
pub async fn recall_state(app: AppHandle) -> Result<RecallState> {
    run(app, |_, ctx| state(ctx, Utc::now())).await
}

#[tauri::command]
pub async fn recall_options(app: AppHandle, ways: Ways) -> Result<RecallOptions> {
    run(app, move |_, ctx| options(ctx, ways, Utc::now())).await
}

#[tauri::command]
pub async fn start_recall(app: AppHandle, plan: RecallPlan) -> Result<Recall> {
    run(app, move |_, ctx| start_plan(ctx, plan, Utc::now())).await
}

/// The chapter whose sentences of the word `key` are to be written again
/// after it was answered with the sentence `sentence_id` (`refill_after`).
fn refill_of(
    conn: &Connection,
    (key, sentence_id): (&str, Option<&str>),
    now: DateTime<Utc>,
) -> Result<Option<String>> {
    let Some(id) = sentence_id else {
        return Ok(None);
    };
    let Some(chapter) = sentences::usable(conn, id)?.and_then(|each| each.chapter_id) else {
        return Ok(None);
    };
    match sentences::word_in(conn, key, &chapter)? {
        Some(word) => refill_after(conn, &word, now),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn answer_recall(
    app: AppHandle,
    sitting_id: String,
    word_id: String,
    answer: String,
    sentence_id: Option<String>,
    tries: Option<Tries>,
) -> Result<RecallAnswer> {
    run(app, move |app, ctx| {
        let shown = Shown::of(sentence_id.as_deref(), tries);
        let now = Utc::now();
        let answered = answer_shown(ctx, &sitting_id, &word_id, (&answer, shown), now)?;
        // The chapter of the sentence it was asked with: its sentences of the
        // word running low are written again before they run out. Only a
        // nicety: the answer is kept already, whatever happens here.
        let due = ctx
            .conn()
            .ok()
            .and_then(|conn| refill_of(&conn, (&word_id, sentence_id.as_deref()), now).ok())
            .flatten();
        if let Some(chapter) = due {
            refill(app, Some(chapter));
        }
        Ok(answered)
    })
    .await
}

#[tauri::command]
pub async fn hint_recall(
    app: AppHandle,
    sitting_id: String,
    word_id: String,
    sentence_id: Option<String>,
    asked: u32,
) -> Result<WordHint> {
    run(app, move |_, ctx| {
        let asked = usize::try_from(asked).unwrap_or(usize::MAX);
        hint(
            ctx,
            &sitting_id,
            &word_id,
            (sentence_id.as_deref(), asked),
            Utc::now(),
        )
    })
    .await
}

#[tauri::command]
pub async fn discard_recall_sentence(
    app: AppHandle,
    sitting_id: String,
    answer_id: i64,
) -> Result<RecallStep> {
    run(app, move |_, ctx| {
        discard(ctx, &sitting_id, answer_id, Utc::now())
    })
    .await
}

#[cfg(test)]
mod tests {
    use chrono::TimeDelta;

    use super::*;
    use crate::commands::practice::tests::{numbered, t0, translation, Desk};
    use crate::db::sessions;
    use crate::db::ts;
    use crate::db::words;
    use crate::domain::{SittingProgress, VocabItem};
    use crate::memory::recall::{DAYS, SIZE};

    fn days(n: i64) -> DateTime<Utc> {
        t0() + TimeDelta::days(n)
    }

    /// A chapter of `count` numbered words, each learned at `t0`.
    fn learned(desk: &Desk, book: &str, count: u32) -> String {
        let chapter = desk.chapter(book, &numbered(count));
        let (_, summary) = desk.play(&chapter, t0());
        assert_eq!(summary.open, 0, "every word is done");
        chapter
    }

    fn shown(step: &RecallStep) -> &PracticeItem {
        match step {
            RecallStep::Item { item, .. } => item,
            RecallStep::Summary { .. } => panic!("the run is over"),
        }
    }

    fn bar(step: &RecallStep) -> (u32, u32) {
        let (RecallStep::Item { progress, .. } | RecallStep::Summary { progress, .. }) = step;
        (progress.value, progress.total)
    }

    /// The right answer to a numbered word, whichever way it is asked.
    fn right(item: &PracticeItem) -> String {
        match item.direction {
            Direction::Recognition => translation(&item.word_id),
            Direction::Production => item.word_id.clone(),
        }
    }

    /// Answers the word the step shows; right, or with a miss.
    fn reply(
        desk: &Desk,
        run: &Recall,
        step: &RecallStep,
        hit: bool,
        now: DateTime<Utc>,
    ) -> RecallAnswer {
        let item = shown(step);
        let text = if hit { right(item) } else { "nope".to_owned() };
        let result = answer(desk.ctx(), &run.id, &item.word_id, &text, now).expect("answer");
        assert_eq!(result.correct, hit, "{}", item.prompt);
        result
    }

    /// A run answered right to its summary; the keys asked, in order.
    fn play(desk: &Desk, ways: Ways, now: DateTime<Utc>) -> (Vec<String>, RecallSummary) {
        let run = start(desk.ctx(), ways, now).expect("start");
        let mut step = run.step.clone();
        let mut keys = Vec::new();
        loop {
            if let RecallStep::Summary { summary, .. } = step {
                return (keys, summary);
            }
            keys.push(shown(&step).word_id.clone());
            step = reply(desk, &run, &step, true, now).step;
        }
    }

    fn due_now(desk: &Desk, now: DateTime<Utc>) -> u32 {
        state(desk.ctx(), now).expect("state").due
    }

    #[test]
    fn a_learned_word_is_due_a_day_later_and_not_before() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        learned(&desk, "b", 3);
        assert_eq!(
            state(desk.ctx(), t0()).expect("state"),
            RecallState {
                due: 0,
                fresh: 3,
                settling: 0,
                firm: 0
            }
        );
        assert_eq!(due_now(&desk, days(1)), 3);

        // Nothing due: the run is over as it starts.
        let early = start(desk.ctx(), Ways::Both, t0()).expect("start");
        assert_eq!(
            early.step,
            RecallStep::Summary {
                summary: RecallSummary {
                    right: 0,
                    missed: 0,
                    left: 0
                },
                progress: SittingProgress { value: 0, total: 0 },
            }
        );
    }

    #[test]
    fn the_words_of_a_deleted_book_are_still_asked() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        learned(&desk, "b", 3);
        crate::commands::book::remove(desk.ctx(), "b").expect("delete");

        assert_eq!(due_now(&desk, days(1)), 3);
        let (keys, summary) = play(&desk, Ways::Both, days(1));
        assert_eq!(keys.len(), 3);
        assert_eq!((summary.right, summary.missed), (3, 0));
    }

    #[test]
    fn a_right_answer_sends_the_word_away_and_a_miss_brings_it_back() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        learned(&desk, "b", 2);
        let run = start(desk.ctx(), Ways::Both, days(1)).expect("start");
        assert_eq!(bar(&run.step), (0, 2));
        // Never asked: the first of the run from English, the next to it.
        assert_eq!(shown(&run.step).direction, Direction::Recognition);
        let hit = shown(&run.step).word_id.clone();
        let first = reply(&desk, &run, &run.step, true, days(1));
        assert_eq!(first.accepted, [translation(&hit)]);
        assert_eq!(bar(&first.step), (1, 2));
        assert_eq!(shown(&first.step).direction, Direction::Production);
        let last = reply(&desk, &run, &first.step, false, days(1));
        assert_eq!(
            last.step,
            RecallStep::Summary {
                summary: RecallSummary {
                    right: 1,
                    missed: 1,
                    left: 0
                },
                progress: SittingProgress { value: 2, total: 2 },
            }
        );

        // The miss is due the next day; the hit only after its three days.
        assert_eq!(due_now(&desk, days(2)), 1);
        assert_eq!(due_now(&desk, days(1 + DAYS[1])), 2);
        let again = state(desk.ctx(), days(2)).expect("state");
        assert_eq!((again.fresh, again.settling), (1, 1));

        // The chapter is as ready as it was: a miss here reopens nothing.
        assert_eq!(
            desk.count("SELECT COUNT(*) FROM chapter_words WHERE done_at IS NULL"),
            0
        );
    }

    /// Fifty words learned at `t0`: the first twelve missed three times,
    /// the next twenty-five once, the last thirteen never.
    fn by_effort(desk: &Desk) {
        learned(desk, "b", 50);
        let ctx = desk.ctx();
        let conn = ctx.conn().expect("conn");
        for n in 0..37 {
            let misses = if n < 12 { 3 } else { 1 };
            for _ in 0..misses {
                conn.execute(
                    "INSERT INTO word_events (key, kind, created_at) VALUES (?1, 'miss', ?2)",
                    rusqlite::params![format!("w{n:02}"), ts(t0())],
                )
                .expect("miss");
            }
        }
    }

    /// A run of `plan` answered right to its summary; the keys asked.
    fn play_plan(
        desk: &Desk,
        plan: RecallPlan,
        now: DateTime<Utc>,
    ) -> (Vec<String>, RecallSummary) {
        let run = start_plan(desk.ctx(), plan, now).expect("start");
        let mut step = run.step.clone();
        let mut keys = Vec::new();
        loop {
            if let RecallStep::Summary { summary, .. } = step {
                return (keys, summary);
            }
            keys.push(shown(&step).word_id.clone());
            step = reply(desk, &run, &step, true, now).step;
        }
    }

    fn plan(effort: Option<WordEffort>, size: Option<u32>) -> RecallPlan {
        RecallPlan {
            ways: Ways::Both,
            effort,
            size,
        }
    }

    /// An effort as it is offered: its words due, its sizes and their words.
    type Offered = (WordEffort, u32, Vec<Option<u32>>, Vec<u32>);

    #[test]
    fn the_words_due_are_offered_by_effort_in_the_sizes_of_a_chapter() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        by_effort(&desk);
        let now = options(desk.ctx(), Ways::Both, days(1)).expect("options");
        let offered: Vec<Offered> = now
            .efforts
            .iter()
            .map(|each| {
                (
                    each.effort,
                    each.due,
                    each.sizes.iter().map(|size| size.size).collect(),
                    each.sizes.iter().map(|size| size.words).collect(),
                )
            })
            .collect();
        assert_eq!(
            offered,
            [
                (WordEffort::Hard, 12, vec![Some(10), None], vec![10, 12]),
                (
                    WordEffort::Mid,
                    25,
                    vec![Some(10), Some(20), None],
                    vec![10, 20, 25]
                ),
                (WordEffort::Easy, 13, vec![Some(10), None], vec![10, 13]),
            ]
        );
        assert_eq!((now.all.size, now.all.words), (None, 50));
        assert!(now.all.minutes >= now.efforts[0].sizes[0].minutes && now.all.minutes > 0);

        // Nothing due yet: every effort is offered empty.
        let early = options(desk.ctx(), Ways::Both, t0()).expect("options");
        assert!(early.efforts.iter().all(|each| each.due == 0));
        assert_eq!(early.all.minutes, 0);
    }

    #[test]
    fn a_run_asks_only_the_words_of_its_effort_and_as_many_as_chosen() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        by_effort(&desk);
        let hard: Vec<String> = (0..12).map(|n| format!("w{n:02}")).collect();

        let (asked, summary) = play_plan(&desk, plan(Some(WordEffort::Hard), Some(10)), days(1));
        assert_eq!(asked.len(), 10);
        assert!(asked.iter().all(|key| hard.contains(key)), "{asked:?}");
        assert_eq!(summary.left, 2, "the hard ones still due");

        let (rest, summary) = play_plan(&desk, plan(Some(WordEffort::Hard), Some(10)), days(1));
        assert_eq!(rest.len(), 2);
        assert_eq!(summary.left, 0);

        let (mid, _) = play_plan(&desk, plan(Some(WordEffort::Mid), Some(20)), days(1));
        assert_eq!(mid.len(), 20);
        assert!(mid.iter().all(|key| !hard.contains(key)));
    }

    #[test]
    fn a_run_of_every_word_asks_all_that_are_due_at_once() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        by_effort(&desk);
        let (asked, summary) = play_plan(&desk, plan(None, None), days(1));
        assert_eq!(asked.len(), 50);
        assert_eq!(summary.left, 0);
        assert_eq!(due_now(&desk, days(1)), 0);
    }

    #[test]
    fn a_run_asks_ten_words_at_most_each_once_in_an_order_of_its_own() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        learned(&desk, "b", 14);
        let (first, summary) = play(&desk, Ways::Both, days(1));
        assert_eq!(first.len(), SIZE);
        assert_eq!(
            summary,
            RecallSummary {
                right: 10,
                missed: 0,
                left: 4
            }
        );
        let mut once = first.clone();
        once.sort();
        once.dedup();
        assert_eq!(once.len(), SIZE, "no word twice");
        assert_ne!(first, once, "not in the order of the list");

        // The next run takes the four left, and a third has nothing.
        let (rest, summary) = play(&desk, Ways::Both, days(1));
        assert_eq!(rest.len(), 4);
        assert_eq!(summary.left, 0);
        assert!(rest.iter().all(|key| !first.contains(key)));
        assert_eq!(play(&desk, Ways::Both, days(1)).0, Vec::<String>::new());
    }

    #[test]
    fn a_run_of_both_ways_asks_a_word_from_the_other_side_the_next_time() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        learned(&desk, "b", 1);
        play(&desk, Ways::Both, days(1));
        let run = start(desk.ctx(), Ways::Both, days(5)).expect("start");
        let item = shown(&run.step);
        assert_eq!(item.direction, Direction::Production);
        assert_eq!(item.prompt, translation("w00"));
        assert_eq!(
            reply(&desk, &run, &run.step, true, days(5)).accepted,
            ["w00"]
        );

        // And back again, however it stands.
        let run = start(desk.ctx(), Ways::Both, days(30)).expect("start");
        assert_eq!(shown(&run.step).direction, Direction::Recognition);

        // A run of one way keeps to it.
        let run = start(desk.ctx(), Ways::Production, days(30)).expect("start");
        assert_eq!(shown(&run.step).direction, Direction::Production);
    }

    #[test]
    fn a_word_missed_from_one_side_comes_back_from_the_other() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        learned(&desk, "b", 1);
        let run = start(desk.ctx(), Ways::Both, days(1)).expect("start");
        assert_eq!(shown(&run.step).direction, Direction::Recognition);
        reply(&desk, &run, &run.step, false, days(1));

        // Still new, and now asked for its English.
        let run = start(desk.ctx(), Ways::Both, days(2)).expect("start");
        assert_eq!(shown(&run.step).direction, Direction::Production);
        // The hint and the answer go the way it was shown.
        let clue = hint(desk.ctx(), &run.id, "w00", (None, 1), days(2)).expect("hint");
        let mask = clue.mask.expect("mask");
        assert_eq!(mask.chars().count(), "w00".len(), "{mask}");
        assert!(reply(&desk, &run, &run.step, true, days(2)).correct);
    }

    #[test]
    fn a_known_word_is_not_asked() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        let chapter = learned(&desk, "b", 2);
        {
            let conn = desk.db.lock().expect("db");
            let id = words::id_by_key(&conn, &chapter, "w00")
                .expect("id")
                .expect("word");
            words::set_known(&conn, &id, true, t0()).expect("known");
        }
        assert_eq!(play(&desk, Ways::Both, days(1)).0, ["w01"]);
    }

    #[test]
    fn a_word_only_one_run_can_ask_is_refused_by_another() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        learned(&desk, "b", 1);
        let run = start(desk.ctx(), Ways::Both, days(1)).expect("start");
        let refused = answer(desk.ctx(), &run.id, "w99", "x", days(1));
        assert!(matches!(refused, Err(Error::Invalid(_))));
        reply(&desk, &run, &run.step, true, days(1));
        // Answered: it is not due, and the run is over.
        let twice = answer(desk.ctx(), &run.id, "w00", &translation("w00"), days(1));
        assert!(matches!(twice, Err(Error::Invalid(_))));
    }

    #[test]
    fn a_word_asked_for_in_a_conversation_is_asked_towards_english() {
        let dir = tempfile::tempdir().expect("tempdir");
        let desk = Desk::new(&dir);
        learned(&desk, "b", 1);
        {
            let conn = desk.db.lock().expect("db");
            let setup = sessions::tests::setup();
            let session = sessions::insert_session(&conn, &setup, t0()).expect("session");
            let asked = |asked: Option<&str>, english: &str| VocabItem {
                asked: asked.map(str::to_owned),
                english: english.to_owned(),
                note: None,
            };
            for item in [
                // Written with capitals: it is asked in small letters.
                asked(Some("Relajarse"), "To wind down"),
                // The partner's word has nothing to ask it by.
                asked(None, "to unwind"),
                // A book taught this one: it is asked as the book's word.
                asked(Some("palabra"), "w00"),
            ] {
                sessions::insert_vocab(&conn, &session, &item, t0()).expect("vocab");
            }
        }
        assert_eq!(due_now(&desk, days(1)), 2);
        // Towards the learner's language alone, only the book's word.
        assert_eq!(play(&desk, Ways::Recognition, days(1)).0, ["w00"]);

        let run = start(desk.ctx(), Ways::Both, days(1)).expect("start");
        let item = shown(&run.step);
        assert_eq!(
            (item.word_id.as_str(), item.direction, item.prompt.as_str()),
            ("wind down", Direction::Production, "relajarse")
        );
        let result =
            answer(desk.ctx(), &run.id, "wind down", "Wind down", days(1)).expect("answer");
        assert!(result.correct);
        assert_eq!(result.accepted, ["to wind down"]);
    }
}
