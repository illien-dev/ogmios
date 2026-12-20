import { describe, expect, test } from "bun:test";
import type { ReactNode } from "react";
import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UserEvent } from "@testing-library/user-event";
import type { Ways } from "@shared/domain";
import type { RecallPlan } from "@shared/recall";
import { seedMockReadiness } from "@/lib/ipcMockChapters";
import {
  holdMockSentences,
  setMockSentencesFail,
} from "@/lib/ipcMockSentences";
import { useMockBackend } from "@/test/mockBackend";
import { RecallBoard, RecallScene, useRecallToday } from "./RecallPanel";
import { RecallChoose } from "./RecallChoose";
import { RecallRun } from "./RecallRun";

/** A right answer to each word the seeded shelf has finished. */
const RIGHT: Record<string, string> = {
  waistcoat: "chaleco",
  marmalade: "mermelada",
  peep: "asomarse",
  "rabbit hole": "madriguera",
  tumble: "caerse",
  curtsey: "reverencia",
  "give up": "rendirse",
};

/** The daily review between runs, as the words of the learner show it. */
function Panel({ onStart }: { onStart: (ways: Ways) => void }): ReactNode {
  const recall = useRecallToday();
  return (
    <>
      <nav aria-label="Places" />
      <RecallBoard state={recall.state} />
      <RecallScene recall={recall} nativeLang="es" onStart={onStart} />
    </>
  );
}

type Stage =
  | { name: "panel" }
  | { name: "choose"; ways: Ways }
  | { name: "run"; plan: RecallPlan };

/**
 * The daily review as the app holds it: what to review is chosen first, and
 * then a run takes the whole window.
 */
function Section(): ReactNode {
  const [stage, setStage] = useState<Stage>({ name: "panel" });
  if (stage.name === "run") {
    return (
      <RecallRun
        plan={stage.plan}
        nativeLang="es"
        onChoose={() => {
          setStage({ name: "choose", ways: stage.plan.ways });
        }}
        onDone={() => {
          setStage({ name: "panel" });
        }}
      />
    );
  }
  if (stage.name === "choose") {
    return (
      <RecallChoose
        ways={stage.ways}
        nativeLang="es"
        onStart={(plan) => {
          setStage({ name: "run", plan });
        }}
        onLeave={() => {
          setStage({ name: "panel" });
        }}
      />
    );
  }
  return (
    <Panel
      onStart={(ways) => {
        setStage({ name: "choose", ways });
      }}
    />
  );
}

function prompt(): string {
  return screen.getByRole("heading", { level: 1 }).textContent;
}

/** The seeded shelf, and a run towards Spanish just started. */
async function begin(): Promise<UserEvent> {
  seedMockReadiness();
  const user = userEvent.setup();
  render(<Section />);
  await start(user);
  return user;
}

async function start(user: UserEvent): Promise<void> {
  await user.click(await screen.findByRole("radio", { name: /^English → / }));
  await user.click(screen.getByRole("button", { name: "Start" }));
  // Every word due at once, after saying how many that is.
  await user.click(
    await screen.findByRole("button", { name: /^Review everything due/u }),
  );
  await user.click(
    await screen.findByRole("button", { name: /^Review (all|the) \d+$/u }),
  );
  await screen.findByLabelText("Your translation");
}

describe("the daily recall", () => {
  useMockBackend();

  test("goes by one name, the one the navigation gives it", async () => {
    render(<Section />);

    await screen.findByRole("heading", { name: "Daily review" });
    expect(screen.queryByRole("heading", { name: "Review" })).toBeNull();
  });

  test("shows the word's card on its own, with no box around it", async () => {
    await begin();

    // The card is the only box: as in a sitting, nothing frames it again.
    expect(
      screen.getByLabelText("Your translation").closest(".glass"),
    ).toBeNull();
  });

  test("with nothing learned it says where its words come from", async () => {
    render(<Section />);
    expect(
      await screen.findByText(
        "Words you finish in a book or ask for in a conversation come back here.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  test("asks the words that are due and sends the right ones away", async () => {
    seedMockReadiness();
    const user = userEvent.setup();
    render(<Section />);
    const waiting = await screen.findByText(/^\d+ words are waiting today$/u);
    const due = Number.parseInt(waiting.textContent, 10);
    expect(screen.getByText(`${String(due)} new`)).toBeInTheDocument();
    expect(screen.getByRole("navigation")).toBeInTheDocument();

    // A run takes the whole window, the keyboard in the answer.
    await start(user);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByLabelText("Your translation")).toHaveFocus();
    // Its words are learned: nothing to say "I know this" or "I was right" to.
    expect(screen.queryByRole("button", { name: "I know this" })).toBeNull();

    for (let asked = 0; asked < due; asked += 1) {
      const word = prompt();
      await user.keyboard(`${RIGHT[word] ?? ""}{Enter}`);
      expect(await screen.findByText("Right.")).toBeInTheDocument();
      await user.keyboard("{Enter}");
    }
    expect(
      await screen.findByRole("heading", { name: "Reviewed" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`${String(due)} words remembered`),
    ).toBeInTheDocument();
    expect(screen.getByText("Nothing slipped.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Another round" })).toBeNull();

    // Back between runs: nothing is due, and every word is a step stronger.
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText("Nothing to review today. Come back tomorrow."),
    ).toBeInTheDocument();
    expect(screen.getByText(`${String(due)} settling`)).toBeInTheDocument();
    expect(screen.getByText("0 new")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  test("a run of both ways asks its words for their English first", async () => {
    seedMockReadiness();
    const user = userEvent.setup();
    render(<Section />);
    await user.click(await screen.findByRole("radio", { name: "Both" }));
    await user.click(screen.getByRole("button", { name: "Start" }));
    // The hardest words, as few as are offered: chosen already.
    await screen.findByRole("heading", { name: "What will you review today?" });
    await user.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByLabelText("Your translation");

    // Towards English, the side hardest to recall: one word and the next.
    const towardsEnglish = async (): Promise<void> => {
      const [english] = Object.entries(RIGHT).find(
        ([, spanish]) => spanish === prompt(),
      ) ?? [""];
      expect(english).not.toBe("");
      await user.keyboard(`${english}{Enter}`);
      expect(await screen.findByText("Right.")).toBeInTheDocument();
    };
    await towardsEnglish();
    await user.keyboard("{Enter}");
    await screen.findByLabelText("Your translation");
    await towardsEnglish();
  });

  test("a word that keeps slipping asks for nothing but the word", async () => {
    const user = await begin();
    const word = prompt();
    const miss = async (): Promise<void> => {
      expect(prompt()).toBe(word);
      await user.keyboard("nope{Enter}");
      expect(await screen.findByText("Not quite.")).toBeInTheDocument();
    };
    const again = async (): Promise<void> => {
      await user.click(
        screen.getByRole("button", { name: "Leave the review" }),
      );
      await start(user);
    };

    await miss();
    const fields = screen.queryAllByRole("textbox").length;
    await again();
    await miss();
    await again();
    await miss();
    // The third miss makes it one that keeps slipping: no field for a note
    // of the learner's own, they have to remember it themselves.
    expect(screen.queryAllByRole("textbox")).toHaveLength(fields);
    expect(screen.getByRole("button", { name: "Next" })).toHaveFocus();
  });

  test("a run with a miss says so and offers another round", async () => {
    const user = await begin();
    await user.keyboard("nope{Enter}");
    expect(await screen.findByText("Not quite.")).toBeInTheDocument();
    await user.keyboard("{Enter}");
    while (screen.queryByRole("heading", { name: "Reviewed" }) === null) {
      await user.keyboard(`${RIGHT[prompt()] ?? ""}{Enter}`);
      expect(await screen.findByText("Right.")).toBeInTheDocument();
      await user.keyboard("{Enter}");
    }
    expect(screen.getByText("1 word comes back tomorrow")).toBeInTheDocument();
    const more = screen.getByRole("button", { name: "Another round" });
    expect(more).toHaveFocus();

    // The other round asks the word that slipped, and only it.
    await user.keyboard("{Enter}");
    await screen.findByLabelText("Your translation");
    await user.keyboard(`${RIGHT[prompt()] ?? ""}{Enter}`);
    expect(await screen.findByText("Right.")).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(await screen.findByText("1 word remembered")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Done" })).toHaveFocus();
  });

  test("a run waits for the words' sentences to be prepared", async () => {
    seedMockReadiness();
    const release = holdMockSentences();
    render(<Section />);
    const go = await screen.findByRole("button", { name: "Start" });
    expect(go).toBeDisabled();
    expect(
      screen.getByText("Preparing your words' sentences…"),
    ).toBeInTheDocument();
    release();
    await waitFor(() => {
      expect(go).toBeEnabled();
    });
  });

  test("sentences that cannot be prepared let a run start, and say so", async () => {
    seedMockReadiness();
    setMockSentencesFail("no key");
    render(<Section />);
    expect(
      await screen.findByText(/sentences could not be prepared/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  });
});
