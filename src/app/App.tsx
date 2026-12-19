import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Profile, Settings } from "@shared/domain";
import { Notice } from "@/components/ui/Notice";
import { errorMessage } from "@/lib/errors";
import { setUiLang } from "@/lib/i18n/i18n";
import { getProfile, getSettings } from "@/lib/ipc";
import { useTheme } from "@/lib/theme";
import type { Route } from "./routes";
import { showsNav } from "./routes";
import { BootStage } from "./BootStage";
import { Intro, Loading, playsIntro } from "./Intro";
import { useShelf } from "./useShelf";
import type * as Opened from "./Workspace";

/** Where the app opens, and where an activity with nowhere to go back ends. */
const START: Route = { name: "today" };

type Boot =
  | { state: "loading" }
  | { state: "failed"; message: string }
  | {
      state: "ready";
      profile: Profile | null;
      settings: Settings;
      /** The screens: fetched beside the profile, behind the first frame. */
      opened: typeof Opened;
    };

export function App(): ReactNode {
  const { t } = useTranslation();
  const [boot, setBoot] = useState<Boot>({ state: "loading" });
  /** The opening animation, once per launch, while the app loads behind it. */
  const [intro, setIntro] = useState(playsIntro);
  const [route, setRoute] = useState<Route>(START);
  /**
   * The last screen beside the navigation: where an activity, or Settings,
   * goes back to.
   */
  const [origin, setOrigin] = useState<Route>(START);
  const [theme, setTheme] = useTheme();
  const onboarded = boot.state === "ready" && boot.profile?.onboarded === true;
  const { due, books, currentId, loaded, pick } = useShelf(route, onboarded);

  useEffect(() => {
    let live = true;
    Promise.all([getProfile(), getSettings(), import("./Workspace")])
      .then(async ([profile, settings, opened]) => {
        if (profile !== null) {
          // Before the app shows: it never opens in one language to change.
          await setUiLang(profile.uiLang);
        }
        if (live) {
          setBoot({ state: "ready", profile, settings, opened });
        }
      })
      .catch((error: unknown) => {
        if (live) {
          setBoot({ state: "failed", message: errorMessage(error) });
        }
      });
    return () => {
      live = false;
    };
  }, []);

  if (intro) {
    return (
      <BootStage name="intro">
        <Intro
          ready={boot.state !== "loading"}
          onDone={() => {
            setIntro(false);
          }}
        />
      </BootStage>
    );
  }
  if (boot.state === "loading") {
    return (
      <BootStage name="loading">
        <Loading />
      </BootStage>
    );
  }
  if (boot.state === "failed") {
    return (
      <BootStage name="failed">
        <div className="grid h-full place-items-center p-8">
          <Notice tone="danger" className="max-w-lg">
            {t("app.loadFailed", { message: boot.message })}
          </Notice>
        </div>
      </BootStage>
    );
  }

  const { profile, settings } = boot;
  const { Onboarding, Workspace } = boot.opened;
  const setProfile = (next: Profile): void => {
    void setUiLang(next.uiLang);
    setBoot({ ...boot, profile: next });
  };
  const setSettings = (next: Settings): void => {
    setBoot({ ...boot, settings: next });
  };

  if (profile?.onboarded !== true) {
    return (
      <BootStage name="onboarding">
        <Onboarding
          settings={settings}
          onDone={(done, nextSettings) => {
            setBoot({ ...boot, profile: done, settings: nextSettings });
            setRoute(START);
            setOrigin(START);
          }}
        />
      </BootStage>
    );
  }

  const navigate = (next: Route): void => {
    if (showsNav(next) && next.name !== "settings") {
      setOrigin(next);
    }
    setRoute(next);
  };
  /** Out of an activity or Settings: back to where it was started from. */
  const leave = (): void => {
    setRoute(origin);
  };

  return (
    <BootStage name="app">
      <Workspace
        profile={profile}
        settings={settings}
        theme={theme}
        route={route}
        due={due}
        books={books}
        currentId={currentId}
        loaded={loaded}
        navigate={navigate}
        leave={leave}
        pick={pick}
        setTheme={setTheme}
        setProfile={setProfile}
        setSettings={setSettings}
      />
    </BootStage>
  );
}
