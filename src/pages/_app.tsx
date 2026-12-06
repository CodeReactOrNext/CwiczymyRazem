import "utils/wdyr";
import "styles/globals.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { TooltipProvider } from "assets/components/ui/tooltip";
import ErrorBoundary from "components/ErrorBoundary/ErrorBoundary";
import { domAnimation, LazyMotion, MotionConfig } from "framer-motion";
import { Inter, Teko } from "next/font/google";
import Head from "next/head";
import { SessionProvider } from "next-auth/react";
import { useState } from "react";
import { Provider } from "react-redux";
import { Toaster } from "sonner";
import { store } from "store/store";
import ThemeModeProvider from "wrappers/ThemeModeProvider";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const teko = Teko({
  subsets: ["latin"],
  variable: "--font-teko",
  display: "swap",
});

import Analytics from "components/Analytics/Analytics";
import { DesktopUpdateRequired } from "components/DesktopUpdateRequired";
import { ElectronIntegrations } from "components/ElectronIntegrations";
import { ResponsiveInitializer } from "components/ResponsiveInitializer/ResponsiveInitializer";
import { RouteProgress } from "components/RouteProgress/RouteProgress";
import { DesktopNotifications } from "feature/notifications/components/DesktopNotifications";
import { SessionEntryTransition } from "feature/sessionEntry/SessionEntryTransition";
import useAuthSync from "hooks/useAuthSync";
import useDailyQuestSync from "hooks/useDailyQuestSync";
import { useElectronWindowControls } from "hooks/useElectronWindowControls";
import { LocalizedChrome } from "lib/i18n/LocalizedRegion";
import { transitions } from "lib/motion/motion";
import { useQuerySnapshot } from "lib/querySnapshot/useQuerySnapshot";
import dynamic from "next/dynamic";
import type { AppPropsWithLayout } from "types/page";
import { isAudioDebugOn } from "utils/audio/audioDebugLog";

// Reads `?audiolog=1` off the landing URL, before a redirect drops it (dev only).
isAudioDebugOn();

// Desktop: lets the page's sound play through the native ASIO stream when the
// driver holds the outputs (ASIO4ALL). Its own chunk, loaded only by shells
// that have the bridge — the web build never downloads it. Installed as early
// as possible: an AudioContext made before it plays the old way.
if (typeof window !== "undefined" && window.nativeAudio?.setAppAudioMode) {
  void import("utils/audio/appAudioBridge").then((m) => m.installAppAudioBridge());
}

const PostHogProvider = dynamic(
  () => import("../providers/PostHogProvider").then((m) => m.PostHogProvider),
  { ssr: false }
);

const AuthSyncWrapper = ({ children }: { children: React.ReactNode }) => {
    useAuthSync();
    useQuerySnapshot();
    useDailyQuestSync();
    // There used to be a window.fetch patch here that signed the player out
    // whenever a request to /api/auth/session threw. fetch only throws when the
    // request never got an answer — offline, a dropped connection — so it
    // logged people out for losing wi-fi. An expired session comes back as an
    // empty session and useSession turns "unauthenticated" on its own.

    return <>{children}</>;
}

// Desktop-only chrome (tuner, amp sim, window controls) with the app's full
// English catalog — a separate chunk the web build never downloads.
const ElectronTitleBar = dynamic(
  () => import("components/ElectronTitleBar").then((mod) => mod.ElectronTitleBar),
  { ssr: false },
);

const sharedHead = (
  <Head>
    <meta name='viewport' content='initial-scale=1.0, width=device-width, viewport-fit=cover' />
    <meta name='google-signin-client_id' content={process.env.NEXT_PUBLIC_GOOGLE_QAUTH} />
    <title>Riff Quest — Guitar Practice Tracker</title>
    <meta name='description' content='Riff Quest is a guitar practice app that tracks your sessions, builds smart practice plans, and lets you compete with other guitarists. Practice, track progress, level up.' />
  </Head>
);

const MyApp = ({ Component, pageProps: { session, ...pageProps } }: AppPropsWithLayout) => {
  const getLayout = Component.getLayout ?? ((page) => page);
  const page = getLayout(<Component {...pageProps} />);
  // ElectronTitleBar (below) is a fixed, portalled overlay and takes no
  // layout space on its own — reserve room for it here so page content
  // never renders underneath it.
  const { isElectron } = useElectronWindowControls();

  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
        // How long an answer nobody is looking at stays in memory. Long enough
        // to outlast a practice session: coming back to Home then draws what
        // it had and refetches behind it, instead of starting from skeletons.
        gcTime: 60 * 60 * 1000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  }));

  // One provider tree for every page. The landing page used to get a slimmer copy,
  // so the first in-app page after it (signing in with Google from the hero)
  // remounted everything — SessionProvider included, which then fetched the session
  // all over again behind the loading screen.
  return (
    <SessionProvider session={session}>
      <Provider store={store}>
        <QueryClientProvider client={queryClient}>
          {sharedHead}
          <ErrorBoundary>
            <ThemeModeProvider>
              <AuthSyncWrapper>
                <PostHogProvider />
                <Analytics />
                <ResponsiveInitializer />
                <TooltipProvider>
                  <div className={`${teko.variable} ${inter.variable} min-h-screen bg-zinc-950 text-foreground ${isElectron ? "pt-10" : ""}`}>
                    <LocalizedChrome>
                      {isElectron && <ElectronTitleBar />}
                      <ElectronIntegrations />
                      <DesktopNotifications />
                      <DesktopUpdateRequired />
                    </LocalizedChrome>
                    <Toaster position='top-right' offset={isElectron ? { top: 52, right: 16 } : undefined} toastOptions={{
                        className: "bg-zinc-200 text-zinc-950 border border-zinc-300 shadow-xl font-medium"
                    }} />
                    <div id='overlays'></div>
                    <LazyMotion features={domAnimation}>
                      {/* App-wide motion defaults (src/lib/motion): anything animated
                          without its own transition moves on the shared curve, and
                          "reduce motion" in the OS turns transforms off everywhere. */}
                      <MotionConfig transition={transitions.base} reducedMotion='user'>
                        <RouteProgress />
                        <SessionEntryTransition />
                        {page}
                      </MotionConfig>
                    </LazyMotion>
                  </div>
                </TooltipProvider>
              </AuthSyncWrapper>
              <ReactQueryDevtools initialIsOpen={false} />
            </ThemeModeProvider>
          </ErrorBoundary>
        </QueryClientProvider>
      </Provider>
    </SessionProvider>
  );
}

export default MyApp;
