import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { SenseTip } from "@shared/domain";
import { Presence } from "@/components/motion/Presence";
import { Reveal } from "@/components/motion/Reveal";
import { SpeakButton } from "@/features/speech/SpeakButton";
import { Term } from "./FormLine";
import { SenseTipLine } from "./SenseHelp";

/** What a verdict is drawn from: the part of a checked answer it shows. */
interface Said {
  correct: boolean;
  accepted: string[];
  understood?: SenseTip | null;
  exact?: string | null;
  exactBase?: boolean;
}

interface VerdictProps {
  result: Said;
  /** The English answer, where there is one to hear. */
  heard: string | null;
  nativeLang: string;
}

/**
 * What comes under a verdict: what is accepted, and what the sentence says
 * for the word when that is none of it. That is pointed out, unless it is
 * only the infinitive of a verb asked for in another form: then it is said
 * to be, and after a miss what is accepted is what is pointed out.
 */
export function Verdict({
  result,
  heard,
  nativeLang,
}: VerdictProps): ReactNode {
  const { t } = useTranslation();
  const exact = result.exact ?? null;
  const inBase = result.exactBase === true;
  const some = result.accepted.length > 0;
  // English → native only: there is no English answer to hear beside it.
  const pointed = some && inBase && !result.correct;
  const accepted = result.accepted.join(", ");
  const understood = result.understood ?? null;
  if (understood !== null) {
    return (
      <div className="flex flex-col items-center gap-2">
        <SenseTipLine tip={understood} />
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <Presence>
        {pointed && (
          <Reveal key="pointed" as="p" className="text-ink">
            {t("books.sitting.acceptedLabel")}{" "}
            <strong
              data-accepted
              className="inline-block rounded-sm bg-partial-soft px-1.5 font-medium text-partial motion-safe:animate-point"
            >
              {accepted}
            </strong>
          </Reveal>
        )}
        {some && !pointed && (
          <Reveal key="accepted" as="p" className="text-ink">
            {t("books.sitting.accepted", { text: accepted })}
            <Presence>
              {heard !== null && (
                <Reveal key="heard" as="span" kind="fade">
                  <SpeakButton text={heard} className="ml-1" />
                </Reveal>
              )}
            </Presence>
          </Reveal>
        )}
      </Presence>
      <Presence>
        {exact !== null && inBase && (
          <Reveal key="exactBase" as="p" className="text-ink-soft">
            <span data-exact-base>
              <Trans
                t={t}
                i18nKey="books.sitting.exactBase"
                components={{
                  term: <Term term="infinitive" nativeLang={nativeLang} />,
                }}
              />{" "}
              <span className="text-ink">{exact}</span>
            </span>
          </Reveal>
        )}
        {exact !== null && !inBase && (
          <Reveal key="exact" as="p" className="text-ink-soft">
            {t("books.sitting.exact")}{" "}
            <strong
              data-exact
              className="inline-block rounded-sm bg-partial-soft px-1.5 font-medium text-partial motion-safe:animate-point"
            >
              {exact}
            </strong>
          </Reveal>
        )}
      </Presence>
    </div>
  );
}
