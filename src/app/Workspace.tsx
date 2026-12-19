import type { ReactNode } from "react";
import type { Book, Profile, Settings } from "@shared/domain";
import { BookHome } from "@/features/books/BookHome";
import { BooksScreen } from "@/features/books/BooksScreen";
import { chapterOn } from "@/features/books/currentChapter";
import { Conversation } from "@/features/conversation/Conversation";
import { Practice } from "@/features/drills/Practice";
import { Home } from "@/features/home/Home";
import { ListeningScreen } from "@/features/listening/ListeningScreen";
import { ProgressScreen } from "@/features/progress/ProgressScreen";
import { RecallChoose } from "@/features/recall/RecallChoose";
import { RecallRun } from "@/features/recall/RecallRun";
import { ReportScreen } from "@/features/report/ReportScreen";
import { SettingsScreen } from "@/features/settings/SettingsScreen";
import { SpeechProvider } from "@/features/speech/speech";
import { UpdateProvider } from "@/features/update/update";
import { Setup } from "@/features/setup/Setup";
import { StructureRun } from "@/features/structures/StructureRun";
import { Today } from "@/features/today/Today";
import type { ThemeChoice } from "@/lib/theme";
import type { Navigate, Route } from "./routes";
import { Shell } from "./Shell";

export { Onboarding } from "@/features/onboarding/Onboarding";

interface WorkspaceProps {
  profile: Profile;
  settings: Settings;
  theme: ThemeChoice;
  route: Route;
  /** Everything that comes back today. */
  due: number;
  books: Book[];
  /** The chapter the learner is on. */
  currentId: string | null;
  /** The shelf has been read once. */
  loaded: boolean;
  navigate: Navigate;
  /** Out of an activity or Settings: back to where it was started from. */
  leave: () => void;
  pick: (chapterId: string) => void;
  setTheme: (theme: ThemeChoice) => void;
  setProfile: (profile: Profile) => void;
  setSettings: (settings: Settings) => void;
}

/**
 * The app once it is open: every screen, in the frame they share. Fetched
 * while the intro plays, so the first frame waits for none of it.
 */
export function Workspace({
  profile,
  settings,
  theme,
  route,
  due,
  books,
  currentId,
  loaded,
  navigate,
  leave,
  pick,
  setTheme,
  setProfile,
  setSettings,
}: WorkspaceProps): ReactNode {
  const current = chapterOn(books, currentId);

  const screen = (() => {
    switch (route.name) {
      case "today":
        return <Today current={current} navigate={navigate} />;
      case "home":
        return (
          <Home
            settings={settings}
            onSettingsChange={setSettings}
            navigate={navigate}
          />
        );
      case "book":
        return (
          <BookHome
            loaded={loaded}
            books={books}
            current={current}
            tab={route.tab ?? "words"}
            nativeLang={profile.nativeLang}
            todayDue={due}
            navigate={navigate}
            onPick={pick}
          />
        );
      case "setup":
        return (
          <Setup profile={profile} preset={route.preset} navigate={navigate} />
        );
      case "conversation":
        return (
          <Conversation
            setup={route.setup}
            sttModel={settings.sttModel}
            navigate={navigate}
          />
        );
      case "report":
        return (
          <ReportScreen
            sessionId={route.sessionId}
            initial={route.report}
            origin={route.origin}
            navigate={navigate}
          />
        );
      case "practice":
        return (
          <Practice
            patternId={route.patternId}
            format={route.format}
            navigate={navigate}
            onLeave={leave}
          />
        );
      case "books":
        return (
          <BooksScreen
            nativeLang={profile.nativeLang}
            shelf={books}
            bookId={route.bookId}
            chapterId={route.chapterId ?? null}
            practising={route.practising === true}
            refresh={route.refresh === true}
            triage={route.triage === true}
            translating={route.translating ?? null}
            navigate={navigate}
            onPick={pick}
          />
        );
      case "recall":
        return route.running === null ? (
          <RecallChoose
            ways={route.ways ?? "both"}
            nativeLang={profile.nativeLang}
            onStart={(plan) => {
              navigate({ name: "recall", running: plan });
            }}
            onLeave={leave}
          />
        ) : (
          <RecallRun
            plan={route.running}
            nativeLang={profile.nativeLang}
            onChoose={() => {
              navigate({
                name: "recall",
                running: null,
                ways: route.running?.ways,
              });
            }}
            onDone={leave}
          />
        );
      case "structures":
        return (
          <StructureRun
            key={route.running}
            sittingId={route.running}
            onLeave={leave}
            onAgain={(next) => {
              navigate({ name: "structures", running: next });
            }}
          />
        );
      case "listening":
        return (
          <ListeningScreen
            running={route.running ?? null}
            reading={route.reading ?? null}
            navigate={navigate}
            onLeave={leave}
          />
        );
      case "progress":
        return (
          <ProgressScreen
            tab={route.tab ?? "words"}
            nativeLang={profile.nativeLang}
            navigate={navigate}
          />
        );
      case "settings":
        return (
          <SettingsScreen
            profile={profile}
            settings={settings}
            theme={theme}
            onThemeChange={setTheme}
            onProfileChange={setProfile}
            onSettingsChange={setSettings}
          />
        );
      default:
        return null;
    }
  })();

  return (
    <SpeechProvider>
      <UpdateProvider>
        <Shell route={route} navigate={navigate} onClose={leave} due={due}>
          {screen}
        </Shell>
      </UpdateProvider>
    </SpeechProvider>
  );
}
