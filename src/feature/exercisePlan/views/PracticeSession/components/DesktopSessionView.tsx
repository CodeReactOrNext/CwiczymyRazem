import { TooltipProvider } from "assets/components/ui/tooltip";
import { cn } from "assets/lib/utils";
import type { Exercise,ExercisePlan, ScoredRun } from "feature/exercisePlan/types/exercise.types";
import { useElectronWindowControls } from "hooks/useElectronWindowControls";
import RatingPopUp from "layouts/RatingPopUpLayout/RatingPopUpLayout";
import type { NextRouter } from "next/router";
import type { Dispatch, SetStateAction } from "react";
import React from "react";

import type { AudioTrackConfig } from "../../../hooks/useTablatureAudio";
import type { BackingTrack, TablatureMeasure } from "../../../types/exercise.types";
import { useNoteMatchingContext } from "../contexts/NoteMatchingContext";
import { useSessionUI } from "../contexts/SessionUIContext";
import type { RiddleProgress } from "../hooks/useRiddleSequenceMatcher";
import { useStageModeStore } from "../stage/stageModeStore";
import { StageRoom } from "../stage/StageRoom";
import type { SessionRun } from "../utils/planRuns";
import { BackgroundAmbiance } from "./BackgroundAmbiance";
import { ExerciseContentArea } from "./ExerciseContentArea";
import { ExerciseHeroHeader } from "./ExerciseHeroHeader";
import { ExerciseProgress } from "./ExerciseProgress";
import { ExerciseQuickActionsBar } from "./ExerciseQuickActionsBar";
import { GpTrackSelector } from "./GpTrackSelector";
import { LeaderboardButton } from "./LeaderboardButton";
import { LearnModeButton } from "./LearnModeButton";
import { MediaControlsToolbar } from "./MediaControlsToolbar";
import { RestsButton } from "./RestsButton";
import { SessionBottomBar } from "./SessionBottomBar";
import type { SessionVerdictSlot, VerdictTone } from "./SessionVerdict";
import { SpeedsMasteredButton } from "./SpeedsMasteredButton";
import { StartGate, type StartGateMic, useGateIntro, useStartGate } from "./StartGate";
import { TablatureViewMenu } from "./TablatureViewMenu";

interface DesktopSessionViewProps {
  reportResult:             any;
  scoredRuns:               ScoredRun[];
  /** The session's exercises as played, for the summary's "How you played". */
  playedRuns:               SessionRun[];
  /** Set only in exam mode: whether the exam was passed (the summary stops celebrating when not). */
  examPassed?:              boolean;
  currentUserStats:         any;
  previousUserStats:        any;
  activityDataToUse:        any;
  router:                   NextRouter;
  handleRestartFullSession: () => void;
  plan:                     ExercisePlan;
  currentExercise:          Exercise;
  activeExercise:           Exercise;
  category:                 string;
  currentExerciseIndex:     number;
  completedExercises:       number[];
  exerciseTimes:            Record<number, number>;
  /** The exercise opens behind the start gate over its tab. */
  hasTabGate:               boolean;
  /** The exercise on screen has run its clock down. */
  isTimeUp:                 boolean;
  gateMic?:                 StartGateMic;
  /** The answer to a run that just ended, in place of the bottom bar's transport. */
  verdict?:                 SessionVerdictSlot;
  roundVerdict?:            { tone: VerdictTone; strip: React.ReactNode };
  handleExerciseSelect:     (idx: number) => void;
  isMicEnabled:             boolean;
  allGpTracks:              BackingTrack[] | null;
  showAlphaTabScore:        boolean;
  selectedGpTrackIdx:       number;
  setSelectedGpTrackIdx:    (idx: number) => void;
  handleToggleAlphaTabScore:() => void;
  effectiveRawGpFile:       File | undefined;
  /** The tab came out of a song package: it has no note values to write as notation. */
  isRecordingTab?:          boolean;
  activeTablature:          TablatureMeasure[] | undefined;
  isAudioPlaying:           boolean;
  metronomeStartTime:       number | null;
  effectiveBpm:             number;
  isAudioMuted:             boolean;
  countInRemaining:         number;
  frequencyRef:             React.MutableRefObject<number>;
  volumeRef:                React.MutableRefObject<number>;
  isListening:              boolean;
  metronomeAudioContext:    AudioContext | null | undefined;
  effectiveAudioStartTime:  number | null;
  tabResetKey:              number;
  isRiddleRevealed:         boolean;
  hasPlayedRiddleOnce:      boolean;
  earTrainingScore:         number;
  earTrainingHighScore:     number | null;
  handleRevealRiddle:       () => void;
  /** Ear training's own Play/Stop — replays the phrase from the top, unlike the session toggle. */
  onPlayRiddle:             () => void;
  riddleProgress:           RiddleProgress | null;
  isPlaying:                boolean;
  handleToggleTimer:        () => void;
  startTimer:               () => void;
  stopTimer:                () => void;
  setVideoDuration:         (d: number | null) => void;
  setTimerTime:             (t: number) => void;
  handleNextExerciseClick:  () => Promise<void>;
  onAudioToggle:            () => void;
  onMicToggle:              () => void;
  onRecalibrate:            () => void;
  speedMultiplier:              number;
  handleSpeedMultiplierChange:    (v: number) => void;
  metronome:                any;
  isMetronomeMuted:         boolean;
  setIsMetronomeMuted:      (v: boolean) => void;
  audioTracks:              AudioTrackConfig[];
  trackConfigs:             Record<string, { volume: number; isMuted: boolean }>;
  setTrackConfigs:          Dispatch<SetStateAction<Record<string, { volume: number; isMuted: boolean }>>>;
  /** Dynamic backing-track ids (e.g. other Guitar Pro tracks), used to map `trackConfigs`
   *  onto the notation viewer's underlying score tracks. */
  backingTrackIds:          string[];
  masterVolume:             number;
  setMasterVolume:          (v: number) => void;
  examMode:                 { requiredBpm: number; nodeId?: string } | undefined;
  isExamMode:               boolean;
  /** Dev-only (non-production): fast-tracks the exam-finish flow instantly, using
   *  whatever score/accuracy has been racked up so far. Undefined outside exam mode. */
  onDevPassExam?:           () => void;
  isScaleExam:              boolean;
  exerciseKey:              number;
  isLastExercise:           boolean;
  handleRestart:            () => void;
  /** Clears the run's score and starts its clock over — a seek by hand does it. */
  resetRunScore?:           () => void;
  canFinishSession:         boolean;
  hasLoggedPractice:        boolean;
  jumpToExercise:           (idx: number) => void;
  isFinishing:              boolean | undefined;
  isSubmittingReport:       boolean;
  onFinishSession:          (options?: { earlyFinish?: boolean }) => Promise<void>;
  onClose:                  () => void;
  skipExitDialog:           boolean;
  planHasTablature:         boolean;
  planHasGpFile:            boolean;
  planHasStrumming:         boolean;
  /** A recording plays under the tab — the [ ] nudge keys are live. */
  hasBackingTrack?:         boolean;
  songSectionMapSlot?:      React.ReactNode;
  /** Takes the place of the exercise's goals above the tab — a boss fight's arena. */
  heroSlot?:                React.ReactNode;
  /** The mic setup wizard covers the session — the tab needn't draw under it. */
  setupOpen?:               boolean;
  skillRewardSkillId?:      string;
  skillRewardAmount?:       number;
}

export const DesktopSessionView = React.memo(function DesktopSessionView(p: DesktopSessionViewProps) {
  const { openLeaderboard } = useSessionUI();
  // Null until the viewport has been looked at, so a phone never mounts this
  // whole view — tab worker included — only to hide it a moment later.
  const [isMobile, setIsMobile] = React.useState<boolean | null>(null);
  // The Electron desktop shell draws its own always-on-top titlebar (h-10,
  // see ElectronTitleBar) that's portalled to document.body above every
  // in-app z-index — this view's own `pt-4` isn't enough to clear it, so the
  // hero header rendered underneath. Add the extra 40px only when running
  // inside Electron; the web build has no titlebar and needs none of this.
  const { isElectron } = useElectronWindowControls();

  // Learn mode keeps the tab in view (its clock runs from the bar's key), and a
  // boss fight has its own arena — neither gets the gate.
  const { learn } = useNoteMatchingContext();
  const startGate = useStartGate(p.isPlaying);
  const gateIntro = useGateIntro(p.currentExercise);
  const nextExercise = p.plan.exercises[p.currentExerciseIndex + 1];

  // Stage mode: only the tab and the score, in a room (StageRoom). A plain tab
  // on a desktop screen can go there; a game mode, an exam, a lesson and the
  // phone keep the session they have.
  const stageRequested = useStageModeStore((s) => s.on);
  const setStageRequested = useStageModeStore((s) => s.setOn);
  const stageAvailable = !isMobile && !!p.activeTablature?.length && !p.showAlphaTabScore
    && !p.setupOpen && !p.heroSlot
    && !p.isExamMode && !learn?.enabled && !p.reportResult
    && p.currentExercise.riddleConfig?.mode !== "sequenceRepeat";
  // The end of a run is answered on the bottom bar, which the stage has put away.
  // A rest isn't an end: the stage's own Play carries on from it.
  const isResting = p.verdict?.kind === "rest";
  const onBreak = p.verdict?.kind === "break";
  const stageInterrupted = !stageAvailable || (!!p.verdict && !isResting) || !!p.roundVerdict || p.isTimeUp;
  const stage = stageRequested && !stageInterrupted;
  React.useEffect(() => {
    if (stageRequested && stageInterrupted) setStageRequested(false);
  }, [stageRequested, stageInterrupted, setStageRequested]);
  // The next session opens the ordinary way.
  React.useEffect(() => () => setStageRequested(false), [setStageRequested]);
  const enterStage = React.useCallback(() => setStageRequested(true), [setStageRequested]);
  const exitStage = React.useCallback(() => setStageRequested(false), [setStageRequested]);

  const showStartGate = startGate.open && !isMobile && !learn?.enabled && !p.heroSlot && !stage
    && !p.setupOpen && !p.reportResult && !onBreak
    // A riddle's tab is the answer — it only comes up to be read.
    && p.currentExercise.riddleConfig?.mode !== "sequenceRepeat";

  // A run that has ended keeps its score for the summary, whatever the playhead does after.
  const runEnded = (!!p.verdict && !isResting) || !!p.roundVerdict || p.isTimeUp;
  const { resetRunScore } = p;
  // Every seek made by hand comes through here: a click on the tab, "From the
  // start", the minimap. Each starts the run over, so a passage can't be played
  // twice for points, nor a hard one skipped while the score stands.
  const handleTablatureSeek = React.useCallback((beatPosition: number) => {
    const playing = p.metronome.isPlaying;
    // An exam's playhead doesn't move mid-play — nothing changes, the run stands.
    if (playing && p.isExamMode) return;
    if (!runEnded) resetRunScore?.();
    if (!playing) {
      p.metronome.seekToBeats?.(beatPosition);
      return;
    }
    // Live seek during playback: restart at the new position (same pattern as loop restart).
    // Ignoring the seek while the visuals still jump desyncs the playhead from the audio.
    p.metronome.stopMetronome();
    p.metronome.seekToBeats(beatPosition);
    setTimeout(() => p.metronome.startMetronome({ skipCountIn: true }), 0);
  }, [p.metronome, p.isExamMode, runEnded, resetRunScore]);

  const handleLoopRestart = React.useCallback((loopStartBeat: number) => {
    p.metronome.stopMetronome();
    p.metronome.seekToBeats(loopStartBeat);
    setTimeout(() => p.metronome.startMetronome({ skipCountIn: true }), 0);
  }, [p.metronome]);

  // Same rule as useUIState's isMobileView (a short viewport is a phone in
  // landscape, however wide it is) — that hook is what hands the session to the
  // mobile modal, so anything narrower here would leave this view mounted,
  // sounding and fighting the modal for the same exercise.
  React.useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768 || window.innerHeight <= 500);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  // A challenge's play-along: the video stands under the tab, and what the run
  // locks — the track, the tempo, the speed — has no keys. Not on a phone's
  // hidden copy of this view: a video nobody sees must not play.
  const isVideoRun = !!p.plan.challenge && isMobile === false;

  // On a phone the session is the mobile modal's, and this view stays an empty
  // hidden box. Hidden is not idle: its panels kept their animation loops, its
  // tree re-rendered with every beat and hit, and its summary put a second
  // celebration (and summary sound) over the phone's own. Notation is the one
  // exception — on a phone opened with it as the view, this copy's AlphaTab is
  // what makes the sound.
  const showsContent = isMobile === false || (isMobile === true && p.showAlphaTabScore);

  const hasMetronome  = !!p.currentExercise.metronomeSpeed;
  // activeTablature, not just the plan's own exercises: configurable scale/chord
  // practice has no tab of its own — it's generated after the dialog — and reading
  // only the plan left those sessions without playback, volume and mic controls.
  const hasActiveTablature = !!p.activeTablature?.length;
  const hasAudioTrack =
    !!(hasActiveTablature || p.planHasTablature || p.planHasGpFile || p.planHasStrumming) &&
    !p.currentExercise.disableBackingTrack;
  const hasMicControls =
    (hasActiveTablature || p.planHasTablature || p.planHasGpFile || p.planHasStrumming || !!p.currentExercise.customGoal) && !p.currentExercise.disableMic;
  const hasPlaybackControls = hasMetronome || hasAudioTrack || hasMicControls;

  const playbackControls = hasPlaybackControls ? (
    <>
      <MediaControlsToolbar
        hasMetronome={hasMetronome}
        hasAudioTrack={hasAudioTrack}
        hasMicControls={hasMicControls}
        speedMultiplier={p.speedMultiplier} onSpeedMultiplierChange={p.handleSpeedMultiplierChange}
        isAudioMuted={p.isAudioMuted} isRiddleMode={p.currentExercise.riddleConfig?.mode === "sequenceRepeat"}
        onAudioToggle={p.onAudioToggle} isMicEnabled={p.isMicEnabled}
        onMicToggle={p.onMicToggle} onRecalibrate={p.onRecalibrate}
        // Master volume only boosts the AlphaTab (Guitar Pro) synth — no GP file, no control.
        masterVolume={p.effectiveRawGpFile ? p.masterVolume : undefined}
        onMasterVolumeChange={p.effectiveRawGpFile ? p.setMasterVolume : undefined}
        soundLocked={!!p.plan.challenge}
        metronome={p.metronome} isMetronomeMuted={p.isMetronomeMuted} setIsMetronomeMuted={p.setIsMetronomeMuted}
        audioTracks={p.audioTracks} setTrackConfigs={p.setTrackConfigs}
        frequencyRef={p.frequencyRef} volumeRef={p.volumeRef}
        disableTuner={p.currentExercise.disableTuner}
        baseBpm={p.metronome?.bpm}
        examMode={p.isExamMode}
        showBackingInExam={p.isScaleExam}
        takeTitle={p.currentExercise.title}
        trailing={
          <>
            {/* Waits on each note instead of keeping time; absent where the exercise has no tab. */}
            <LearnModeButton />
            {/* One menu for every tab view: flat tablature, notation.
                Notation is a practice-only convenience, so it's dropped in exams. */}
            {/* An ear-training riddle keeps its tab hidden until the answer is in, and
                its melody is played by the session's own synth — notation would both
                spoil the phrase and take the sound away with it. */}
            {p.currentExercise.riddleConfig?.mode !== "sequenceRepeat"
              && (!!p.activeTablature?.length || (!p.isExamMode && !!p.effectiveRawGpFile)) && (
              <TablatureViewMenu
                showAlphaTabScore={p.showAlphaTabScore}
                hasTablature={!!p.activeTablature?.length}
                canNotation={!p.isExamMode && !p.isRecordingTab && (!!p.effectiveRawGpFile || !!p.activeTablature?.length)}
                onToggleNotation={p.handleToggleAlphaTabScore}
              />
            )}
            <SpeedsMasteredButton exercise={p.currentExercise} examMode={p.isExamMode} />
            <RestsButton />
            {/* The exercise's board, with the player's place once they hold a score. */}
            <LeaderboardButton exercise={p.currentExercise} examMode={p.isExamMode} />
          </>
        }
      />
      {/* TEMPO island: the BPM slider and the playback-speed picker are one bar —
          the picker sits inside ExerciseQuickActionsBar, right after the BPM it scales. */}
      {hasMetronome && !p.isExamMode && !isVideoRun && (
        <div className="flex w-full justify-center">
          <div className="w-[680px] max-w-full [&>*]:!mb-0">
            <ExerciseQuickActionsBar
              exercise={p.currentExercise}
              metronome={p.metronome}
              examMode={p.isExamMode}
              speedMultiplier={p.speedMultiplier}
              onSpeedMultiplierChange={p.handleSpeedMultiplierChange}
            />
          </div>
        </div>
      )}
    </>
  ) : undefined;

  // A plan song carries its cover, while the song practice page uses imageUrl.
  const stageCover = p.currentExercise.songData?.coverUrl ?? (p.plan.song ? p.currentExercise.imageUrl ?? undefined : undefined);

  return (
    <div
      // Hides MobileBottomNav on tablets, see globals.css.
      data-desktop-session={isMobile === false ? "" : undefined}
      data-session-scroller
      className={cn(" fixed inset-0 z-[999999] bg-zinc-950", stage || onBreak ? "overflow-hidden" : "overflow-y-auto", isMobile !== false && "hidden")}>
      {showsContent && (<>
      <BackgroundAmbiance category={p.category as any} isPlayalong={p.currentExercise.isPlayalong} visible={!p.reportResult && !stage} />
      {stage && (
        <StageRoom
          title={p.currentExercise.songData?.title ?? p.currentExercise.title}
          bpm={p.effectiveBpm}
          coverUrl={stageCover}
          isPlaying={p.isPlaying}
          live={p.isMicEnabled}
          belowTitlebar={isElectron}
          onTogglePlay={p.handleToggleTimer}
          onExit={exitStage}
        />
      )}
      <TooltipProvider>
        <div>
          <div className={cn("mx-auto max-w-[2400px] px-6 pb-64 pt-4 relative z-10", p.reportResult && "max-w-7xl px-4 pb-0 pt-2", isElectron && (p.reportResult ? "pt-[72px]" : "pt-[56px]"))}>
            {p.reportResult && p.currentUserStats && p.previousUserStats ? (
              <div className="animate-in fade-in duration-slow slide-in-from-bottom-4">
                <RatingPopUp
                  ratingData={p.reportResult} currentUserStats={p.currentUserStats}
                  previousUserStats={p.previousUserStats} onClick={p.onClose}
                  activityData={p.activityDataToUse} hideWrapper={true}
                  scoredRuns={p.scoredRuns}
                  playedRuns={p.playedRuns}
                  examPassed={p.examPassed}
                  onRestart={p.handleRestartFullSession}
                />
              </div>
            ) : (
              <>
                {/* A game mode's arena carries the identity; the title row would repeat it. */}
                {!p.heroSlot && !stage && (
                <div className={cn("space-y-5", isVideoRun ? "mb-4" : "mb-8")}>
                  <ExerciseProgress
                    plan={p.plan} currentExerciseIndex={p.currentExerciseIndex}
                    completedExercises={p.completedExercises} exerciseTimes={p.exerciseTimes}
                    onExerciseSelect={p.handleExerciseSelect}
                  />
                  <div>
                    <ExerciseHeroHeader
                      variant="header"
                      exercise={p.currentExercise}
                      activeExercise={p.activeExercise}
                      plan={p.plan}
                    />
                  </div>
                </div>
                )}

                <div className={cn("flex flex-col items-center justify-center text-center", p.currentExercise.isPlayalong ? "mb-6 mt-0" : "mb-12 mt-4")}>
                  {/* Above the content: a boss's arena hangs its boss down over
                      the top of the tab, past the overlays laid on the tab;
                      how far, and the gap under it, are the arena's. */}
                  {p.heroSlot && (
                    <div className="relative z-30 w-full">{p.heroSlot}</div>
                  )}
                  {!p.heroSlot && !stage && (
                    <ExerciseHeroHeader
                      variant="goals"
                      exercise={p.currentExercise}
                      activeExercise={p.activeExercise}
                      plan={p.plan}
                    />
                  )}
                  {p.allGpTracks && !p.showAlphaTabScore && !stage && !isVideoRun && (
                    <GpTrackSelector tracks={p.allGpTracks} selectedIdx={p.selectedGpTrackIdx} onChange={p.setSelectedGpTrackIdx} />
                  )}
                  <ExerciseContentArea
                    activeTablature={p.activeTablature} currentExercise={p.currentExercise}
                    activeExercise={p.activeExercise} rawGpFile={p.effectiveRawGpFile}
                    showAlphaTabScore={p.showAlphaTabScore} onToggleAlphaTabScore={p.handleToggleAlphaTabScore}
                    isAudioPlaying={p.isAudioPlaying} startTime={p.metronomeStartTime}
                    effectiveBpm={p.effectiveBpm} isAudioMuted={p.isAudioMuted}
                    isMetronomeMuted={p.isMetronomeMuted}
                    metronomeVolume={p.metronome?.volume}
                    masterVolume={p.masterVolume}
                    trackConfigs={p.trackConfigs}
                    backingTrackIds={p.backingTrackIds}
                    // This view stays mounted behind the mobile modal (it is only
                    // hidden), so its strumming pattern would sound alongside the
                    // modal's — one pattern, two synths, a frame apart.
                    silenceStrumSynth={!!isMobile}
                    suppressVideo={!!isMobile}
                    // Not while notation is the view: on a phone opened with it as
                    // the default, this copy's AlphaTab is what makes the sound.
                    suppressTablature={!!isMobile && !p.showAlphaTabScore}
                    isMetronomePlaying={p.metronome.isPlaying}
                    countInRemaining={p.countInRemaining} frequencyRef={p.frequencyRef}
                    isListening={p.isListening} audioContext={p.metronomeAudioContext}
                    audioStartTime={p.effectiveAudioStartTime} tabResetKey={p.tabResetKey}
                    isRiddleRevealed={p.isRiddleRevealed}
                    hasPlayedRiddleOnce={p.hasPlayedRiddleOnce} earTrainingScore={p.earTrainingScore}
                    earTrainingHighScore={p.earTrainingHighScore} onPlayRiddle={p.onPlayRiddle}
                    onRevealRiddle={p.handleRevealRiddle}
                    riddleProgress={p.riddleProgress}
                    onLeaderboardClick={() => openLeaderboard()}
                    startTimer={p.startTimer} stopTimer={p.stopTimer}
                    setVideoDuration={p.setVideoDuration} setTimerTime={p.setTimerTime}
                    onVideoEnd={p.handleNextExerciseClick} isPlaying={p.isPlaying}
                    isMicEnabled={p.isMicEnabled} volumeRef={p.volumeRef}
                    onSeek={handleTablatureSeek}
                    onLoopRestart={handleLoopRestart}
                    isExamMode={p.isExamMode}
                    onDevPassExam={p.onDevPassExam}
                    rewardSkillId={p.skillRewardSkillId}
                    // A play-along run counts on its own board and pays no skill points.
                    rewardAmount={isVideoRun ? 0 : p.skillRewardAmount}
                    controlsSlot={playbackControls}
                    isVideoRun={isVideoRun}
                    songSectionMapSlot={p.songSectionMapSlot}
                    stage={stage}
                    stageHasCover={!!stageCover}
                    onEnterStage={stageAvailable ? enterStage : undefined}
                    obscured={p.setupOpen}
                    runPanel={onBreak ? undefined : p.verdict?.panel}
                    isResting={isResting}
                    startGate={showStartGate ? (
                      <StartGate
                        onStart={p.handleToggleTimer}
                        // Under a hunt's gate is the answer sheet, not a tab to read first.
                        onPreview={gateIntro ? undefined : startGate.dismiss}
                        intro={gateIntro}
                        countsIn={!!p.currentExercise.metronomeSpeed}
                        micOn={p.isMicEnabled}
                        mic={p.gateMic}
                      />
                    ) : undefined}
                  />
                </div>

                {/* The break takes the screen between the session's bar on top and its
                    keys at the bottom; the next exercise stays mounted under it. */}
                {onBreak && (
                  <div className={cn("fixed inset-0 z-40 flex flex-col bg-zinc-950 pb-24 pt-4", isElectron && "pt-[56px]")}>
                    <div className="mx-auto w-full max-w-[2400px] px-6">
                      <ExerciseProgress
                        plan={p.plan} currentExerciseIndex={p.currentExerciseIndex}
                        completedExercises={p.completedExercises} exerciseTimes={p.exerciseTimes}
                      />
                    </div>
                    <div className="relative min-h-0 flex-1">{p.verdict?.panel}</div>
                  </div>
                )}

                {!p.reportResult && !stage && (
                  <SessionBottomBar
                    verdict={p.verdict}
                    roundVerdict={p.roundVerdict}
                    hideTransport={showStartGate && p.hasTabGate}
                    isTimeUp={p.isTimeUp}
                    nextTitle={nextExercise?.songData?.title ?? nextExercise?.title}
                    isNextSong={!!nextExercise?.songData}
                    examMode={p.isExamMode} onClose={p.onClose} skipExitDialog={p.skipExitDialog}
                    currentExercise={p.currentExercise}
                    isLastExercise={p.isLastExercise} isPlaying={p.isPlaying}
                    toggleTimer={p.handleToggleTimer} handleRestart={p.handleRestart}
                    handleNextExerciseClick={p.handleNextExerciseClick}
                    hasBackingTrack={!!p.hasBackingTrack}
                  
                    canFinishSession={p.canFinishSession}
                    hasLoggedPractice={p.hasLoggedPractice}
                    currentExerciseIndex={p.currentExerciseIndex}
                    totalExercises={p.plan.exercises.length}
                    onGoToPreviousExercise={() => {
                      p.stopTimer(); p.metronome.restartMetronome(); p.jumpToExercise(p.currentExerciseIndex - 1);
                    }}
                    isFinishing={p.isFinishing} isSubmittingReport={p.isSubmittingReport}
                    onFinishSession={p.onFinishSession}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </TooltipProvider>
      </>)}
    </div>
  );
});
