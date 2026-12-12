import { cn } from "assets/lib/utils";
import React, { memo, useEffect, useRef } from "react";

import type { Exercise, TablatureMeasure } from "../../../types/exercise.types";
import { isWholeNeckHunt } from "../../../utils/huntModes";
import { isOpenExercise } from "../../../utils/isOpenExercise";
import { useSessionUI } from "../contexts/SessionUIContext";
import { useTabOverlay } from "../contexts/TabOverlayContext";
import { strumSynthVolume } from "../helpers/strumSynthVolume";
import type { RiddleProgress } from "../hooks/useRiddleSequenceMatcher";
import { SessionBacking } from "./BackingTrackPicker";
import { ChordHuntPanel } from "./ChordHuntPanel";
import { ClickHuntPanel } from "./ClickHuntPanel";
import { EarQuizPanel } from "./EarQuiz/EarQuizPanel";
import { EarTrainingView } from "./EarTrainingView";
import { ExerciseImage } from "./ExerciseImage";
import { ExerciseInstructionsInline } from "./ExerciseInstructionsInline";
import { ImprovPromptView } from "./ImprovPromptView";
import { IntervalClickPanel } from "./IntervalClickPanel";
import { MetronomeGapTest } from "./MetronomeGapTest";
import { MicHud } from "./MicHud";
import { NoteHuntDetector } from "./NoteHuntDetector";
import { OpenExercisePanel } from "./OpenExercisePanel";
import { ScaleHuntPanel } from "./ScaleHuntPanel";
import { SongPracticePanel } from "./SongPracticePanel";
import { StrummingSection } from "./StrummingSection";
import { TablatureSection } from "./TablatureSection";
import { VideoRunPanel } from "./VideoRunPanel";
import { VideoSection } from "./VideoSection";

interface ExerciseContentAreaProps {
  activeTablature: TablatureMeasure[] | null | undefined;
  currentExercise: Exercise;
  activeExercise: Exercise;
  rawGpFile?: File;
  showAlphaTabScore: boolean;
  onToggleAlphaTabScore: () => void;
  isAudioPlaying: boolean;
  startTime: number | null;
  effectiveBpm: number;
  isAudioMuted: boolean;
  isMetronomeMuted: boolean;
  /** Session metronome level (0..1) — forwarded to the notation viewer, whose own
   *  AlphaTab click is the only one audible while notation is shown. */
  metronomeVolume?: number;
  /** Overall boost on top of every track's own volume (1 = normal, up to 2 = +100%). */
  masterVolume?: number;
  /** Per-track mute/volume for the notation viewer's underlying synth — MUST be memoized by the caller. */
  trackConfigs?: Record<string, { volume: number; isMuted: boolean }>;
  /** Dynamic backing-track ids, used to map `trackConfigs` onto the score's tracks — MUST be memoized by the caller. */
  backingTrackIds?: string[];
  /** Keep the strumming pattern silent even when the guitar is on — set while the
   *  mobile session modal owns the screen and this (hidden) copy would be a second
   *  strum synth playing the same pattern a frame apart. */
  silenceStrumSynth?: boolean;
  /** Leave the video out — set while the mobile session modal owns the screen.
   *  Its own player follows the same `isPlaying`, so a copy here would start a
   *  second, hidden video a moment later (and on iOS steal the audio from the
   *  visible one, which pauses it and stops the session). */
  suppressVideo?: boolean;
  /** Leave the flat tab out — set while the mobile session modal owns the screen
   *  and shows its own board. A copy here is a second render worker, a second
   *  pass over the song on every hit and three more frame loops, all drawing
   *  into a box nobody can see, on the device with the least to spare. */
  suppressTablature?: boolean;

  // Tablature
  isMetronomePlaying: boolean;
  countInRemaining: number;
  frequencyRef?: React.MutableRefObject<number>;
  isListening: boolean;
  audioContext?: AudioContext | null;
  audioStartTime?: number | null;
  tabResetKey: number;

  // Ear training
  isRiddleRevealed: boolean;
  hasPlayedRiddleOnce: boolean;
  earTrainingScore: number;
  earTrainingHighScore: number | null;
  onPlayRiddle: () => void;
  onRevealRiddle: () => void;
  onLeaderboardClick: () => void;
  riddleProgress?: RiddleProgress | null;


  // Rhythm detection
  isMicEnabled?: boolean;
  volumeRef?: React.MutableRefObject<number>;
  onSeek?: (beatPosition: number) => void;
  onLoopRestart?: (loopStartBeat: number) => void;
  isExamMode?: boolean;
  /** Dev-only (non-production): fast-tracks the exam-finish flow instantly. Undefined outside exam mode. */
  onDevPassExam?: () => void;

  // Video / playalong
  startTimer: () => void;
  stopTimer: () => void;
  setVideoDuration: (d: number) => void;
  setTimerTime: (t: number) => void;
  onVideoEnd: () => void;
  isPlaying: boolean;
  rewardSkillId?: string;
  rewardAmount?: number;
  /** Playback controls (media toolbar + metronome) docked under the player, above the instructions. */
  controlsSlot?: React.ReactNode;
  /** The session plays to a video, which stands under the tab — see VideoRunPanel. */
  isVideoRun?: boolean;
  /** A song item practised over its section map (video + sections) — built
   *  once in PracticeSession and handed to the view that is on screen, so the
   *  player never mounts twice (see MobileExerciseContent). */
  songSectionMapSlot?: React.ReactNode;
  /** Stage mode — see StageRoom. Only the tab stays; the card around it goes. */
  stage?: boolean;
  stageHasCover?: boolean;
  /** The way into stage mode, where the session can offer it. */
  onEnterStage?: () => void;
  /** The alignment screen is open over the session. Playback continues — that
   *  is the point of it — but the notation underneath stops drawing. */
  obscured?: boolean;
  /** Laid over the tab until the session's first start — see StartGate. */
  startGate?: React.ReactNode;
  /** What the run just ended came to, laid over its tab — see RunSummaryPanel. */
  runPanel?: React.ReactNode;
  /** The panel is a rest's countdown: it covers whatever is being played, tab or not. */
  isResting?: boolean;
}

export const ExerciseContentArea = memo(function ExerciseContentArea({
  activeTablature,
  currentExercise,
  activeExercise,
  rawGpFile,
  showAlphaTabScore,
  isAudioPlaying,
  startTime,
  effectiveBpm,
  isAudioMuted,
  isMetronomeMuted,
  metronomeVolume,
  masterVolume,
  trackConfigs,
  backingTrackIds,
  silenceStrumSynth,
  suppressVideo,
  suppressTablature,
  isMetronomePlaying,
  countInRemaining,
  frequencyRef,
  isListening,
  audioContext,
  audioStartTime,
  tabResetKey,
  isRiddleRevealed,
  hasPlayedRiddleOnce,
  earTrainingScore,
  earTrainingHighScore,
  onPlayRiddle,
  onRevealRiddle,
  onLeaderboardClick,
  riddleProgress,
  startTimer,
  stopTimer,
  setVideoDuration,
  setTimerTime,
  onVideoEnd,
  isPlaying,
  isMicEnabled,
  volumeRef,
  onSeek,
  onLoopRestart,
  isExamMode,
  onDevPassExam,
  rewardSkillId,
  rewardAmount,
  controlsSlot,
  isVideoRun = false,
  songSectionMapSlot,
  stage = false,
  stageHasCover = false,
  onEnterStage,
  obscured = false,
  startGate,
  runPanel,
  isResting = false,
}: ExerciseContentAreaProps) {
  const { setBackingVideoId, setBackingJamTrackId, onQuizContinue } = useSessionUI();
  const { gameMode } = useTabOverlay();

  useEffect(() => {
    setBackingVideoId(null);
    setBackingJamTrackId(null);
  }, [currentExercise.id, setBackingVideoId, setBackingJamTrackId]);

  const hasTablature =
    activeTablature &&
    activeTablature.length > 0 &&
    (currentExercise.riddleConfig?.mode !== "sequenceRepeat" || isRiddleRevealed);

  // The tab takes what the keys and the guide under it leave of the screen.
  const belowRef = useRef<HTMLDivElement>(null);
  const guide = !gameMode && !stage && (
    <ExerciseInstructionsInline
      exercise={activeExercise}
      rewardSkillId={rewardSkillId}
      rewardAmount={rewardAmount}
      // Beside the video: a plain column, with the panel's own padding.
      className={isVideoRun ? "block p-0 md:px-0" : undefined}
    />
  );

  return (
    <div className={cn(
      "relative w-full overflow-hidden rounded-xl",
      stage ? "bg-transparent" : "bg-zinc-900 shadow-xl shadow-black/40"
    )}>

      {isResting && !hasTablature && runPanel}

      {/* Tablature exercises dock the HUD next to their minimap; everything else gets it here.
          Ear training keeps its own score inside EarTrainingView instead — the generic
          tab accuracy meter doesn't apply to it (see PracticeSession's isEarTrainingRiddle). */}
      {isMicEnabled && !hasTablature && currentExercise.riddleConfig?.mode !== "sequenceRepeat" && (
        <div className="flex justify-end px-4 pt-4">
          <MicHud />
        </div>
      )}

      {/* Ear Training */}
      {currentExercise.riddleConfig?.mode === "sequenceRepeat" && (
        <div className="p-4">
          <EarTrainingView
            isRevealed={isRiddleRevealed}
            isPlaying={isMetronomePlaying}
            onPlayRiddle={onPlayRiddle}
            onReveal={onRevealRiddle}
            score={earTrainingScore}
            highScore={earTrainingHighScore}
            canGuess={hasPlayedRiddleOnce}
            isMicEnabled={!!isMicEnabled}
            riddleProgress={riddleProgress}
            onRecordsClick={onLeaderboardClick}
          />
        </div>
      )}

      {/* Improv Prompt */}
      {currentExercise.riddleConfig?.mode === "improvPrompt" && (
        <div className="px-6 pt-6">
          <ImprovPromptView config={currentExercise.riddleConfig} isRunning={isPlaying} />
        </div>
      )}

      {/* Content: ear quiz / note hunt / chord hunt / tablature / video / strumming / image */}
      {currentExercise.earQuizConfig ? (
        // The card's own width, for the verdict that runs across all of it (see QuizVerdictStrip).
        <div className='[--quiz-strip-radius:0px] [--quiz-strip-width:100cqw] [container-type:inline-size]'>
          <div className='relative p-4 sm:p-8'>
            {startGate}
            {/* The phone view has its own copy, and a round plays by itself — a
                hidden one here would sound along with it. */}
            {!suppressVideo && (
              <EarQuizPanel
                key={currentExercise.id}
                config={currentExercise.earQuizConfig}
                exerciseId={currentExercise.id}
                isSessionRunning={isPlaying}
                onContinue={onQuizContinue}
              />
            )}
          </div>
        </div>
      ) : currentExercise.scaleHuntConfig ? (
        <div className="relative flex w-full justify-center px-3 py-6 sm:px-5 sm:py-8">
          {/* The phone view has its own copy; a hidden one would sound along. */}
          {!suppressVideo && (
            <ScaleHuntPanel
              input={currentExercise.scaleHuntConfig.input}
              isPlaying={isPlaying}
              onStart={startTimer}
              isMicEnabled={!!isMicEnabled}
            />
          )}
        </div>
      ) : currentExercise.id === "metronome_gap_test" ? (
        <div className="p-4">
          <MetronomeGapTest isSessionRunning={isPlaying} onStartSession={startTimer} />
        </div>
      ) : currentExercise.customGoal ? (
        <div className="relative flex w-full justify-center px-3 py-6 sm:px-5 sm:py-8">
          {isWholeNeckHunt(currentExercise) && startGate}
          {currentExercise.noteHuntConfig?.mode === "chord" ? (
            <ChordHuntPanel
              chordName={currentExercise.customGoal}
              description={currentExercise.customGoalDescription}
              isMicEnabled={!!isMicEnabled}
              isListening={isListening}
            />
          ) : currentExercise.noteHuntConfig?.mode === "intervalClick" ? (
            // The phone view has its own copy; a hidden one would sound along.
            !suppressVideo && <IntervalClickPanel
              rootNote={currentExercise.customGoalPrompt?.title ?? ""}
              intervalLabel={currentExercise.customGoalPrompt?.subtitle}
              targetNote={currentExercise.customGoal}
              startFret={currentExercise.customGoalRegion?.startFret ?? 0}
              endFret={currentExercise.customGoalRegion?.endFret ?? 12}
              strings={currentExercise.customGoalStrings}
              isPlaying={isPlaying}
              onStart={startTimer}
              isExamMode={isExamMode}
              onDevPassExam={onDevPassExam}
            />
          ) : currentExercise.noteHuntConfig?.mode === "click" ? (
            <ClickHuntPanel
              targetNote={currentExercise.customGoal}
              description={currentExercise.customGoalDescription}
              startFret={currentExercise.customGoalRegion?.startFret ?? 0}
              endFret={currentExercise.customGoalRegion?.endFret ?? 12}
              strings={currentExercise.customGoalStrings}
              isPlaying={isPlaying}
              onStart={startTimer}
              isExamMode={isExamMode}
              onDevPassExam={onDevPassExam}
            />
          ) : (
            <NoteHuntDetector
              targetNote={currentExercise.customGoal}
              description={currentExercise.customGoalDescription}
              pickTargets={!!currentExercise.noteHuntConfig?.pickTargets}
              isMicEnabled={!!isMicEnabled}
              isListening={isListening}
              isPlaying={isPlaying}
              onDevPassExam={onDevPassExam}
              // The readout over the card has the score already.
              showScore={false}
            />
          )}
        </div>
      ) : hasTablature ? (
        <>
        {/* Room for the run's figures and chart, however short the tab was set. */}
        <div className={cn("relative", runPanel && "min-h-[22rem]")}>
        {startGate}
        {runPanel}
        {!suppressTablature && <TablatureSection
          exerciseId={currentExercise.id}
          stage={stage}
          stageHasCover={stageHasCover}
          onEnterStage={onEnterStage}
          activeTablature={activeTablature!}
          rawGpFile={rawGpFile}
          baseTempo={currentExercise.metronomeSpeed?.recommended ?? effectiveBpm}
          showAlphaTabScore={showAlphaTabScore}
          onSeek={onSeek}
          isAudioPlaying={isAudioPlaying}
          startTime={startTime}
          effectiveBpm={effectiveBpm}
          isAudioMuted={isAudioMuted}
          isMetronomeMuted={isMetronomeMuted}
          metronomeVolume={metronomeVolume}
          masterVolume={masterVolume}
          trackConfigs={trackConfigs}
          backingTrackIds={backingTrackIds}
          isMetronomePlaying={isMetronomePlaying}
          countInRemaining={countInRemaining}
          frequencyRef={frequencyRef}
          isListening={isListening}
          audioContext={audioContext}
          audioStartTime={audioStartTime}
          tabResetKey={tabResetKey}
          hideNotes={activeExercise.hideTablatureNotes}
          hideDynamicsLane={!!rawGpFile}
          volumeRef={volumeRef}
          isExamMode={isExamMode}
          isMicEnabled={isMicEnabled}
          onLoopRestart={onLoopRestart}
          obscured={obscured}
          belowRef={belowRef}
        />}
        </div>
        </>
      ) : currentExercise.isPlayalong || currentExercise.videoUrl ? (
        suppressVideo ? null : <VideoSection
          key={currentExercise.id}
          youtubeVideoId={currentExercise.youtubeVideoId}
          videoUrl={currentExercise.videoUrl}
          isPlayalong={currentExercise.isPlayalong}
          isPlaying={isPlaying}
          isMobileView={false}
          startTimer={startTimer}
          stopTimer={stopTimer}
          setVideoDuration={setVideoDuration}
          setTimerTime={setTimerTime}
          onVideoEnd={onVideoEnd}
        />
      ) : currentExercise.requiresBackingTrack ? (
        // The phone view shares the picked backing — a hidden copy here would play it twice.
        suppressVideo ? null : <SessionBacking exercise={currentExercise} />
      ) : currentExercise.strummingPatterns && currentExercise.strummingPatterns.length > 0 ? (
        <StrummingSection
          patterns={currentExercise.strummingPatterns}
          bpm={effectiveBpm}
          isPlaying={isMetronomePlaying}
          startTime={startTime}
          countInRemaining={countInRemaining}
          isMicEnabled={isMicEnabled}
          audioContext={audioContext}
          volume={silenceStrumSynth ? 0 : strumSynthVolume(isAudioMuted, trackConfigs?.main)}
        />
      ) : currentExercise.songData ? (
        // A song from the routine: its section map when it is practised that
        // way, otherwise the song panel — with a tab attached, the hasTablature
        // branch above shows it instead, backing track and all.
        <div className="p-4">
          {songSectionMapSlot ?? <SongPracticePanel song={currentExercise.songData} />}
        </div>
      ) : isOpenExercise(currentExercise) ? (
        <div className="p-4">
          <OpenExercisePanel />
        </div>
      ) : (
        <ExerciseImage
          image={currentExercise.imageUrl || currentExercise.image || ""}
          title={currentExercise.title}
          isMobileView={false}
        />
      )}
      
      <div ref={belowRef}>
      {isVideoRun ? (
        <VideoRunPanel stage={stage} keys={controlsSlot} guide={guide} />
      ) : (
        <>
          {controlsSlot && !stage && (
            <div className="flex flex-row flex-wrap items-center justify-center gap-x-8 gap-y-3 px-4 pb-1 pt-5 [&>*]:!mb-0">
              {controlsSlot}
            </div>
          )}

          {guide}
        </>
      )}
      </div>
    </div>
  );
});
