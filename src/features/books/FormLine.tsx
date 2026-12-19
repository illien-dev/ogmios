import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { VerbForm } from "@shared/domain";
import { Tooltip } from "@/components/ui/Tooltip";
import type { retryKey } from "./retryLine";

/** A grammar term of the learner's language that a card says by name. */
type GrammarTerm = "gerund" | "infinitive";

/**
 * Whether the learner's language is one its grammar terms are explained in:
 * what a term says names the endings of that language, so it is true of no
 * other.
 */
function explained(nativeLang: string): boolean {
  return nativeLang.toLowerCase().split("-")[0] === "es";
}

interface TermProps {
  term: GrammarTerm;
  /** The learner's first language: the one the term is about. */
  nativeLang: string;
  children?: ReactNode;
}

/**
 * A grammar term in a line of the card, said in a few plain words to whoever
 * points at it, and dotted under so that it shows it can be. Its examples
 * are never the word asked: it explains, and gives no answer away. A learner
 * whose language is not explained reads the term alone.
 */
export function Term({ term, nativeLang, children }: TermProps): ReactNode {
  const { t } = useTranslation();
  const told = explained(nativeLang);
  // With nothing to say, a tooltip is the bare words it wraps.
  return (
    <Tooltip
      hint={told ? t(`books.sitting.term.${term}`) : ""}
      tabIndex={-1}
      data-term={term}
      className={told ? "underline decoration-dotted underline-offset-4" : ""}
    >
      {children}
    </Tooltip>
  );
}

type FormKey =
  | "books.sitting.baseForm"
  | "books.sitting.namedForm"
  | "books.sitting.gerundForm";

/**
 * The line that tells an answer English → native it is the word in another
 * form than the one asked for, by the name of that form: its base form, the
 * form the card shows, or, for an "-ing" form in a language that has it
 * explained, the gerund it is there.
 */
export function formKey(asked: VerbForm, nativeLang: string): FormKey {
  if (asked === "base") {
    return "books.sitting.baseForm";
  }
  return asked === "ing" && explained(nativeLang)
    ? "books.sitting.gerundForm"
    : "books.sitting.namedForm";
}

interface FormLineProps {
  line: FormKey | ReturnType<typeof retryKey>;
  /** The form asked for, where the line names it. */
  form: VerbForm | null;
  nativeLang: string;
}

/**
 * Why an answer is none yet, as one run of text: the form asked for stands
 * out in it, and a grammar term in it says what it is when pointed at.
 */
export function FormLine({ line, form, nativeLang }: FormLineProps): ReactNode {
  const { t } = useTranslation();
  return (
    <span>
      <Trans
        t={t}
        i18nKey={line}
        values={{
          form: form === null ? "" : t(`books.sitting.verbForm.${form}`),
        }}
        components={{
          b: <strong className="font-extrabold" />,
          term: (
            <Term
              term={
                line === "books.sitting.gerundForm" ? "gerund" : "infinitive"
              }
              nativeLang={nativeLang}
            />
          ),
        }}
      />
    </span>
  );
}
