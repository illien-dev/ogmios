//! When a learned word comes back, and how strong it is: the daily recall.
//!
//! A word is learned once, in a chapter or by asking for it in a
//! conversation. From then on it stands on a step, read off what happened to
//! it since, oldest first ([`standing`]): a right answer of the recall takes
//! it one up, a miss one down, and using it in a conversation, which no
//! exercise can stand in for, [`USE_STEPS`] up. The step says how many days
//! pass before it is asked again, and how strong it is. Nothing here touches
//! the database or the clock.

use chrono::{DateTime, Duration, Utc};

use crate::books::vocab::tokens;
use crate::domain::{Direction, Strength, Ways, WordEffort};

/// Days until a word comes back, by its step; the last one from then on.
pub const DAYS: [i64; 5] = [1, 3, 7, 21, 60];
/// The same for a word that keeps slipping, missed [`STUBBORN_MISSES`]
/// times or more ([`WordEffort::Hard`]): it is seen more often.
pub const STUBBORN_DAYS: [i64; 5] = [1, 2, 4, 10, 30];
/// Misses, in practice and in the recall together, that make a word one
/// that keeps slipping.
pub const STUBBORN_MISSES: u32 = 3;
/// Steps a word goes up when the learner uses it in a conversation.
pub const USE_STEPS: u32 = 2;
/// The step a word is settling from: it has come back once and held.
pub const SETTLING_STEP: u32 = 1;
/// The step a word is firm from: it held after three weeks away.
pub const FIRM_STEP: u32 = 4;
/// Words a run asked at most before the learner chose how many: what a run
/// stored before then reads as (`recall_sittings.size`), and what the tests
/// start their runs with.
#[cfg(test)]
pub const SIZE: usize = 10;
/// Learned words the partner is given to use in a conversation.
pub const CHAT_WORDS: usize = 5;

/// What happened to a learned word.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mark {
    /// Answered right in the recall.
    Right,
    /// Missed in the recall.
    Miss,
    /// Used by the learner in a conversation.
    Used,
}

impl Mark {
    pub fn as_str(self) -> &'static str {
        match self {
            Mark::Right => "right",
            Mark::Miss => "miss",
            Mark::Used => "used",
        }
    }

    pub fn parse(text: &str) -> Option<Self> {
        Some(match text {
            "right" => Mark::Right,
            "miss" => Mark::Miss,
            "used" => Mark::Used,
            _ => return None,
        })
    }
}

/// One thing that happened to a word, and when.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Event {
    pub mark: Mark,
    pub at: DateTime<Utc>,
}

/// How a word stands: its step, and when it is due again.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Standing {
    pub step: u32,
    pub due_at: DateTime<Utc>,
}

/// Every miss of a word: those of practice and those among `events`.
pub fn misses(practice_misses: u32, events: &[Event]) -> u32 {
    let recalled = events
        .iter()
        .filter(|event| event.mark == Mark::Miss)
        .count();
    practice_misses.saturating_add(u32::try_from(recalled).unwrap_or(u32::MAX))
}

/// How much a word with these `misses` cost: hard from the misses that
/// make it one that keeps slipping, so a hard word is a stubborn one; easy
/// when it was never missed; in between otherwise. Misses are never taken
/// back: the effort is the word's history, not how it stands today.
pub fn effort(misses: u32) -> WordEffort {
    if misses >= STUBBORN_MISSES {
        WordEffort::Hard
    } else if misses > 0 {
        WordEffort::Mid
    } else {
        WordEffort::Easy
    }
}

/// Where a word learned at `learned_at` stands after `events`, oldest
/// first. It is due the days of its step after the last thing that happened
/// to it, or after it was learned; a `stubborn` one sooner.
pub fn standing(learned_at: DateTime<Utc>, events: &[Event], stubborn: bool) -> Standing {
    let step = events.iter().fold(0_u32, |step, event| match event.mark {
        Mark::Right => step.saturating_add(1),
        Mark::Miss => step.saturating_sub(1),
        Mark::Used => step.saturating_add(USE_STEPS),
    });
    let days = if stubborn { STUBBORN_DAYS } else { DAYS };
    let at = usize::try_from(step).map_or(days.len() - 1, |step| step.min(days.len() - 1));
    let last = events.last().map_or(learned_at, |event| event.at);
    Standing {
        step,
        due_at: last + Duration::days(days[at]),
    }
}

/// How strong a word on this step is.
pub fn strength(step: u32) -> Strength {
    if step >= FIRM_STEP {
        Strength::Firm
    } else if step >= SETTLING_STEP {
        Strength::Settling
    } else {
        Strength::New
    }
}

/// The other side of a word than this one.
pub fn other(side: Direction) -> Direction {
    match side {
        Direction::Recognition => Direction::Production,
        Direction::Production => Direction::Recognition,
    }
}

/// Whether an answer to one side of a word asked from both in a run moves
/// the word. The word counts once: it goes up only with both sides right,
/// and down with a miss on either. `first` is how its first side went in the
/// run, none while this is that side. A first side missed counts at once and
/// one answered right waits for the other, which then decides; after a first
/// side missed, the second is only practice.
pub fn counts(first: Option<bool>, right: bool) -> bool {
    first.unwrap_or(!right)
}

/// How many questions a run of these `ways` asks for its words: a word of a
/// book from both sides in a run of both, and any other once.
pub fn questions(book: usize, chat: usize, ways: Ways) -> usize {
    let sides = if ways == Ways::Both { 2 } else { 1 };
    book.saturating_mul(sides).saturating_add(chat)
}

/// Which way a word is first asked in a run of these `ways`: the one way of
/// a run of one, and by turns in a run of both. A word starts from the other
/// side than it began from the `last` time it was asked, right or missed;
/// one never asked goes by the `turn` of the run it is asked on, so that a
/// run of new words starts from both sides. In a run of both it is then
/// asked from the [`other`] side too.
pub fn direction(last: Option<Direction>, turn: usize, ways: Ways) -> Direction {
    let from_english = match (ways, last) {
        (Ways::Recognition, _) => true,
        (Ways::Production, _) => false,
        (Ways::Both, Some(last)) => last == Direction::Production,
        (Ways::Both, None) => turn.is_multiple_of(2),
    };
    if from_english {
        Direction::Recognition
    } else {
        Direction::Production
    }
}

/// Whether a run of words is in a text, both cut into tokens
/// (`books::vocab::tokens`).
fn has(text: &[String], run: &[String]) -> bool {
    !run.is_empty() && text.windows(run.len()).any(|window| window == run)
}

/// Whether the learner used a word in a conversation of their own accord:
/// one of their turns has one of its `forms`, and the partner's turn just
/// before it does not. Saying back what was just heard is no proof of
/// knowing it. Each turn is whether it is the learner's, and its tokens.
pub fn is_used(forms: &[String], turns: &[(bool, Vec<String>)]) -> bool {
    let forms: Vec<Vec<String>> = forms.iter().map(|form| tokens(form)).collect();
    let said = |text: &[String]| forms.iter().any(|form| has(text, form));
    turns.iter().enumerate().any(|(at, (learner, text))| {
        let heard = at
            .checked_sub(1)
            .and_then(|before| turns.get(before))
            .is_some_and(|(theirs, before)| !theirs && said(before));
        *learner && said(text) && !heard
    })
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;

    use super::*;
    use Mark::{Miss, Right, Used};

    fn day(n: i64) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 1, 1, 12, 0, 0)
            .single()
            .expect("valid date")
            + Duration::days(n)
    }

    fn ev(mark: Mark, at: i64) -> Event {
        Event { mark, at: day(at) }
    }

    fn stands(events: &[Event]) -> (u32, DateTime<Utc>) {
        let standing = standing(day(0), events, false);
        (standing.step, standing.due_at)
    }

    #[test]
    fn a_word_just_learned_is_due_the_next_day() {
        assert_eq!(stands(&[]), (0, day(1)));
    }

    #[test]
    fn each_right_answer_takes_it_a_step_up_and_further_away() {
        assert_eq!(stands(&[ev(Right, 1)]), (1, day(4)));
        assert_eq!(stands(&[ev(Right, 1), ev(Right, 4)]), (2, day(11)));
        assert_eq!(
            stands(&[ev(Right, 1), ev(Right, 4), ev(Right, 11)]),
            (3, day(32))
        );
    }

    #[test]
    fn a_miss_takes_it_one_step_down_never_below_the_first() {
        assert_eq!(
            stands(&[ev(Right, 1), ev(Right, 4), ev(Miss, 11)]),
            (1, day(14))
        );
        assert_eq!(stands(&[ev(Miss, 1), ev(Miss, 2)]), (0, day(3)));
    }

    #[test]
    fn past_the_last_step_it_keeps_the_longest_wait() {
        let events: Vec<Event> = (0..8).map(|n| ev(Right, n * 100)).collect();
        assert_eq!(stands(&events), (8, day(760)));
    }

    #[test]
    fn using_it_in_a_conversation_counts_twice() {
        assert_eq!(stands(&[ev(Used, 2)]), (2, day(9)));
    }

    #[test]
    fn it_is_due_from_the_last_thing_that_happened_to_it() {
        // Answered late: the wait starts at the answer, not at the due day.
        assert_eq!(stands(&[ev(Right, 30)]), (1, day(33)));
    }

    #[test]
    fn a_word_that_keeps_slipping_comes_back_sooner() {
        let events = [ev(Right, 1), ev(Right, 4)];
        assert_eq!(standing(day(0), &events, true).due_at, day(8));
    }

    #[test]
    fn effort_is_read_off_every_miss_and_hard_is_stubborn() {
        assert_eq!(
            effort(misses(0, &[ev(Right, 1), ev(Used, 2)])),
            WordEffort::Easy
        );
        assert_eq!(effort(misses(1, &[])), WordEffort::Mid);
        assert_eq!(
            effort(misses(1, &[ev(Miss, 1), ev(Right, 2)])),
            WordEffort::Mid
        );
        assert_eq!(effort(misses(2, &[ev(Miss, 1)])), WordEffort::Hard);
        // A right answer takes no miss back: the effort is its history.
        let slipped = [
            ev(Miss, 1),
            ev(Miss, 2),
            ev(Miss, 3),
            ev(Right, 4),
            ev(Right, 5),
        ];
        assert_eq!(effort(misses(0, &slipped)), WordEffort::Hard);
        // Three misses in all make a word one that keeps slipping; a use is
        // no miss.
        assert_eq!(misses(2, &[ev(Right, 1), ev(Used, 2)]), 2);
        assert_eq!(
            misses(1, &[ev(Miss, 1), ev(Right, 2), ev(Miss, 5)]),
            STUBBORN_MISSES
        );
    }

    #[test]
    fn strength_is_read_off_the_step() {
        let strengths: Vec<Strength> = (0..=5).map(strength).collect();
        assert_eq!(
            strengths,
            [
                Strength::New,
                Strength::Settling,
                Strength::Settling,
                Strength::Settling,
                Strength::Firm,
                Strength::Firm
            ]
        );
    }

    #[test]
    fn a_run_of_both_ways_asks_a_word_by_turns() {
        let (there, back) = (Direction::Recognition, Direction::Production);
        // From the other side than the last time, whatever the turn.
        assert_eq!(direction(Some(there), 0, Ways::Both), back);
        assert_eq!(direction(Some(back), 1, Ways::Both), there);
        assert_eq!(direction(Some(back), 0, Ways::Recognition), there);
        assert_eq!(direction(Some(there), 1, Ways::Production), back);
    }

    #[test]
    fn a_run_of_both_ways_asks_its_new_words_from_both_sides() {
        let sides: Vec<Direction> = (0..4)
            .map(|turn| direction(None, turn, Ways::Both))
            .collect();
        assert_eq!(
            sides,
            [
                Direction::Recognition,
                Direction::Production,
                Direction::Recognition,
                Direction::Production
            ]
        );
        assert_eq!(
            direction(None, 1, Ways::Recognition),
            Direction::Recognition
        );
        assert_eq!(direction(None, 0, Ways::Production), Direction::Production);
    }

    #[test]
    fn a_word_asked_from_both_sides_counts_once() {
        // First side: a miss counts at once, a right answer waits for the other.
        assert!(counts(None, false));
        assert!(!counts(None, true));
        // Second side after a right one: it decides, right or missed.
        assert!(counts(Some(true), true));
        assert!(counts(Some(true), false));
        // Second side after a miss: the word is counted already.
        assert!(!counts(Some(false), true));
        assert!(!counts(Some(false), false));
    }

    #[test]
    fn the_other_side_of_each_side() {
        assert_eq!(other(Direction::Recognition), Direction::Production);
        assert_eq!(other(Direction::Production), Direction::Recognition);
    }

    #[test]
    fn a_run_of_both_ways_asks_a_book_word_twice() {
        assert_eq!(questions(10, 0, Ways::Both), 20);
        assert_eq!(questions(3, 2, Ways::Both), 8);
        assert_eq!(questions(3, 2, Ways::Production), 5);
        assert_eq!(questions(3, 0, Ways::Recognition), 3);
        assert_eq!(questions(usize::MAX, 1, Ways::Both), usize::MAX);
    }

    fn talk(turns: &[(bool, &str)]) -> Vec<(bool, Vec<String>)> {
        turns
            .iter()
            .map(|(learner, text)| (*learner, tokens(text)))
            .collect()
    }

    #[test]
    fn a_word_is_used_when_the_learner_says_it_unprompted() {
        let forms = ["stir".to_owned(), "stirred".to_owned()];
        let used = |turns: &[(bool, &str)]| is_used(&forms, &talk(turns));
        assert!(used(&[
            (false, "What did you cook?"),
            (true, "I Stirred the soup.")
        ]));
        // The partner's use is not the learner's.
        assert!(!used(&[(false, "Did you stir it?"), (true, "Yes, I did.")]));
        // Said back right after hearing it: no proof.
        assert!(!used(&[(false, "Did you stir it?"), (true, "I stir it.")]));
        // Heard earlier, said later of their own accord.
        assert!(used(&[
            (false, "Did you stir it?"),
            (true, "Yes."),
            (false, "And then?"),
            (true, "Then I stirred again.")
        ]));
        // Part of another word is not the word.
        assert!(!used(&[(true, "It was stirring.")]));
    }

    #[test]
    fn an_expression_is_used_only_whole() {
        let forms = ["give up".to_owned()];
        assert!(is_used(&forms, &talk(&[(true, "I never give up.")])));
        assert!(!is_used(&forms, &talk(&[(true, "I give it up.")])));
        assert!(!is_used(&[], &talk(&[(true, "Anything.")])));
    }

    #[test]
    fn marks_round_trip_as_text() {
        for mark in [Right, Miss, Used] {
            assert_eq!(Mark::parse(mark.as_str()), Some(mark));
        }
        assert_eq!(Mark::parse("other"), None);
    }
}
