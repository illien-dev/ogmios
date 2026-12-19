import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { RecallStep } from "@shared/domain";
import type { RecallPlan } from "@shared/recall";
import { SittingItem } from "@/features/books/SittingItem";
import {
  SittingEnd,
  SittingFrame,
  SittingStage,
  SittingWait,
} from "@/features/books/SittingParts";
import { errorMessage } from "@/lib/errors";
import {
  answerRecall,
  discardRecallSentence,
  hintRecall,
  startRecall,
} from "@/lib/ipc";

/** The run on the screen, and how many words it has shown here. */
interface Run {
  id: string;
  step: RecallStep;
  turn: number;
}

interface RoundProps {
  plan: RecallPlan;
  nativeLang: string;
  /** Another run, for the words still due. */
  onMore: () => void;
  /** Back to choosing what to review. */
  onChoose: () => void;
  onDone: () => void;
}

/** One run, from its first word to its summary. */
function Round({
  plan,
  nativeLang,
  onMore,
  onChoose,
  onDone,
}: RoundProps): ReactNode {
  const { t } = useTranslation();
  const [run, setRun] = useState<Run | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const { ways, effort, size } = plan;
  useEffect(() => {
    let live = true;
    startRecall({ ways, effort, size })
      .then((recall) => {
        if (live) {
          setRun({ id: recall.id, step: recall.step, turn: 0 });
        }
      })
      .catch((error: unknown) => {
        if (live) {
          setFailure(errorMessage(error));
        }
      });
    return () => {
      live = false;
    };
  }, [ways, effort, size]);

  /** Names what is on the screen: a new word is a new step. */
  const stepNow = (): string => {
    if (run === null) {
      return "wait";
    }
    return run.step.type === "summary" ? "summary" : String(run.turn);
  };

  const asking = (): ReactNode => {
    if (run === null) {
      return <SittingWait failure={failure} />;
    }
    const { id, step } = run;
    if (step.type === "summary") {
      const { right, missed, left } = step.summary;
      const back = { label: t("recall.back"), onChoose: onDone };
      const choose = { label: t("recall.chooseAgain"), onChoose };
      const again = {
        label:
          effort === null
            ? t("recall.more")
            : t("recall.another", { name: t(`recall.effort.${effort}.name`) }),
        onChoose: onMore,
      };
      const more = left > 0;
      return (
        <SittingEnd
          title={t("recall.summary")}
          lead={t("recall.right", { count: right })}
          leadGrade={right > 0 ? "right" : undefined}
          rest={
            missed > 0
              ? t("recall.missed", { count: missed })
              : t("recall.allRight")
          }
          restGrade={missed > 0 ? "wrong" : undefined}
          first={more ? again : back}
          other={choose}
        />
      );
    }
    return (
      <SittingItem
        nativeLang={nativeLang}
        item={step.item}
        check={(
          answer: string,
          second: boolean,
          hinted: boolean,
          rung: number,
        ) => answerRecall(id, step.item, answer, second, hinted, rung)}
        hint={(asked) => hintRecall(id, step.item, asked)}
        bad={(result) => discardRecallSentence(id, result.answerId)}
        know={null}
        dispute={null}
        notice={null}
        onDispute={null}
        onNext={(next) => {
          setRun({ id, step: next, turn: run.turn + 1 });
        }}
      />
    );
  };

  return (
    <SittingFrame
      leave={t("recall.leave")}
      progress={run?.step.progress ?? null}
      onClose={onDone}
    >
      <SittingStage step={stepNow()}>
        <div className="flex min-h-full items-center px-4 pt-2 pb-16">
          <div className="mx-auto w-full max-w-2xl">{asking()}</div>
        </div>
      </SittingStage>
    </SittingFrame>
  );
}

interface RecallRunProps {
  plan: RecallPlan;
  nativeLang: string;
  /** Back to choosing what to review, from the summary. */
  onChoose: () => void;
  /** Leaving, at any moment or from the summary. */
  onDone: () => void;
}

/**
 * A run of the daily recall: the learned words that are due, of any book or
 * conversation, of the effort and as many as its plan says, asked with the
 * form practice asks with: each once in a run of one way, and a word of a
 * book from both sides in a run of both, where it counts once. A right
 * answer sends the word further away, a miss brings it back tomorrow, and
 * neither touches the chapter it came from. Leaving keeps every answer: the
 * words not asked are still due, and so is one asked from one side alone.
 */
export function RecallRun({
  plan,
  nativeLang,
  onChoose,
  onDone,
}: RecallRunProps): ReactNode {
  const [round, setRound] = useState(0);
  return (
    <Round
      key={round}
      plan={plan}
      nativeLang={nativeLang}
      onMore={() => {
        setRound((held) => held + 1);
      }}
      onChoose={onChoose}
      onDone={onDone}
    />
  );
}
