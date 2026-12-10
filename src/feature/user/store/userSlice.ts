import type { PayloadAction } from "@reduxjs/toolkit";
import { createSlice, isAnyOf } from "@reduxjs/toolkit";
import { statisticsInitial } from "constants/userStatisticsInitialData";
import { RATE_SONG_FAME_REWARD } from "feature/songs/constants/rating.constants";
import type { RootState } from "store/store";
import type {
  DailyQuest,
  DailyQuestCategoryMinutes,
  DailyQuestTask,
  DailyQuestTaskType,
  FeatureUseMap,
  QuestFeature,
  StatisticsDataInterface,
  StatisticsTime,
  TimerInterface,
  userSliceInitialState,
} from "types/api.types";
import type { SkillsType } from "types/skillsTypes";
import { getLocalDateKey } from "utils/converter";
import { levelUpUser } from "utils/gameLogic/levelUpUser";
import type { StreakHoliday } from "utils/gameLogic/streakHolidays";

import {
  addCategoryMinutes,
  countQuestCategories,
  isCategoryQuestType,
} from "./dailyQuest.categories";
import { drawDailyQuest, drawReplacementTask } from "./dailyQuest.draw";
import { mergeFeatureUse } from "./dailyQuest.features";
import { getQuestDayKey, isPreMigrationQuestDay, isQuestDrawnFor } from "./questDay";
import { subtractReportedTime } from "./timerReporting";
import {
  answerEmailConsent,
  autoLogIn,
  changeUserDisplayName,
  createAccount,
  getUserProvider,
  logInViaEmail,
  logInViaGoogle,
  logInViaGoogleCredential,
  logUserOff,
  rateSong,
  restartUserStats,
  updateEmailNotifications,
  updateUserEmail,
  updateUserPassword,
  updateUserStats,
  uploadUserAvatar,
  uploadUserSocialData,
} from "./userSlice.asyncThunk";
import type { UserSnapshot } from "./userSnapshot";


const initialState: userSliceInitialState = {
  userInfo: null,
  userAuth: null,
  currentUserStats: null,
  previousUserStats: null,
  raitingData: null,
  isFetching: null,
  isLoggedOut: null,
  timer: { creativity: 0, hearing: 0, technique: 0, theory: 0 },
  providerData: {
    providerId: null,
    uid: null,
    displayName: null,
    email: null,
    photoURL: null,
  },
  currentActivity: null,
};

const userSlice = createSlice({
  name: "user",
  initialState,
  reducers: {
    addUserAuth: (state, { payload }: PayloadAction<"string">) => {
      state.userAuth = payload;
    },
    addUserData: (
      state,
      { payload }: PayloadAction<StatisticsDataInterface>
    ) => {
      state.currentUserStats = payload;
      // TEMP: Unlock master for all users. Remove this block to restore Stripe/role-based access.
      if (state.userInfo) {
        state.userInfo.role = "master";
      }
    },
    addPracticeData: (
      state,
      { payload }: PayloadAction<StatisticsDataInterface>
    ) => {
      state.currentUserStats = payload;
    },
    // The profile saved on the last visit (see `userSnapshot`), shown until
    // autoLogIn brings the real one. Never over a profile already loaded.
    restoreUserSnapshot: (state, { payload }: PayloadAction<UserSnapshot>) => {
      if (state.userAuth) return;
      state.userAuth = payload.userAuth;
      // A copy: a plain object assigned into an Immer draft is not drafted, so
      // setting `role` on it wrote into (and froze) the caller's payload.
      // TEMP: Unlock master for all users. Drop `role` to restore Stripe/role-based access.
      state.userInfo = payload.userInfo
        ? { ...payload.userInfo, role: "master" }
        : null;
      state.currentUserStats = payload.currentUserStats;
      state.isUserSnapshot = true;
    },


    updateLocalTimer: (state, { payload }: PayloadAction<TimerInterface>) => {
      if (!payload) {
        return;
      }
      state.timer = payload;
    },

    updateTimerTime: (
      state,
      { payload }: PayloadAction<{ type: SkillsType; time: number }>
    ) => {
      if (payload.type === "technique") {
        state.timer.technique = payload.time;
      }
      if (payload.type === "creativity") {
        state.timer.creativity = payload.time;
      }
      if (payload.type === "hearing") {
        state.timer.hearing = payload.time;
      }
      if (payload.type === "theory") {
        state.timer.theory = payload.time;
      }
    },
    increaseTimerTime: (
      state,
      { payload }: PayloadAction<{ type: SkillsType; time: number }>
    ) => {
      if (!state.timer) {
        state.timer = { creativity: 0, hearing: 0, technique: 0, theory: 0 };
      }
      if (payload.type === "technique") {
        state.timer.technique += payload.time;
      }
      if (payload.type === "creativity") {
        state.timer.creativity += payload.time;
      }
      if (payload.type === "hearing") {
        state.timer.hearing += payload.time;
      }
      if (payload.type === "theory") {
        state.timer.theory += payload.time;
      }
    },
    updatePoints: (state, { payload }: PayloadAction<number>) => {
      if (state.currentUserStats) {
        state.currentUserStats.points = (state.currentUserStats.points || 0) + payload;
      }
    },
    deductFame: (state, { payload }: PayloadAction<number>) => {
      if (state.currentUserStats) {
        state.currentUserStats.fame = Math.max(
          0,
          (state.currentUserStats.fame || 0) - payload
        );
      }
    },
    addFame: (state, { payload }: PayloadAction<number>) => {
      if (state.currentUserStats) {
        state.currentUserStats.fame = (state.currentUserStats.fame || 0) + payload;
      }
    },
    /**
     * The wallet, set to what the server says it is.
     *
     * Everything else here nudges the balance by a delta, which is right while
     * the writes behind those deltas all land — and leaves the balance drifting
     * for the rest of the session when one does not. A drifted wallet is not
     * only a wrong number on screen: the shops price against it, so a balance
     * reading high offers upgrades the server will refuse, over and over. This
     * is how a refusal puts it back.
     */
    setFame: (state, { payload }: PayloadAction<number>) => {
      if (state.currentUserStats) {
        state.currentUserStats.fame = Math.max(0, payload);
      }
    },
    setStreakRestDays: (state, { payload }: PayloadAction<boolean>) => {
      if (state.currentUserStats) {
        state.currentUserStats.streakRestDays = payload;
      }
    },
    setStreakHolidays: (state, { payload }: PayloadAction<StreakHoliday[]>) => {
      if (state.currentUserStats) {
        state.currentUserStats.streakHolidays = payload;
      }
    },
    setDailyGoalMinutes: (state, { payload }: PayloadAction<number>) => {
      if (state.currentUserStats) {
        state.currentUserStats.dailyGoalMinutes = payload;
      }
    },
    // Challenges removed
    generateDailyQuest: (state, action: PayloadAction<{ randomExercise?: { id: string; title: string } } | undefined>) => {
      if (!state.currentUserStats) return;
      const today = getQuestDayKey(state.currentUserStats.timeZone);

      // If a quest exists for today, do nothing.
      //
      // `>=` rather than `===` because a stored key can read as tomorrow's: the
      // key has changed meaning twice now (player-local → UTC → player-local
      // again), and a quest carrying the older sense of it must not be thrown
      // away — a half-finished set would come back empty and an already-claimed
      // one would come back unclaimed.
      const storedQuest = state.currentUserStats.dailyQuest;
      const hasTasks = (storedQuest?.tasks?.length ?? 0) > 0;

      // The quest the player is holding right now, stamped with the UTC day
      // this key used to mean. Re-stamp it with their own day instead of
      // drawing a new set on top of a set they are halfway through — never a
      // key that reads as earlier than their day, which is last night's
      // finished set rather than the one in front of them (see `questDay`).
      if (storedQuest && hasTasks && isPreMigrationQuestDay(storedQuest.date, today)) {
        storedQuest.date = today;
        return;
      }

      if (isQuestDrawnFor(storedQuest, today)) return;

      // Practice plus two tools the player actually uses (see drawDailyQuest).
      // Everything the draw reads is on the profile already in the store.
      const stats = state.currentUserStats;
      const draw = drawDailyQuest({
        sessionCount: stats.sessionCount || 0,
        featureUse: stats.featureUse,
        previousFeatures: storedQuest?.features,
      });

      const tasks = draw.tasks.map(({ template, slot, feature }, index) => {
        const taskObj: DailyQuestTask = {
          id: `quest_${today}_${index}`,
          type: template.type,
          title: template.title,
          isCompleted: false,
          progress: 0,
          target: template.target,
          ...(slot && { slot }),
          ...(feature && { feature }),
        };

        if (template.type === 'practice_specific_exercise') {
          if (action.payload?.randomExercise) {
            taskObj.exerciseId = action.payload.randomExercise.id;
            taskObj.title = `Practice: ${action.payload.randomExercise.title}`;
          } else {
            taskObj.exerciseId = 'spiderPermutation1234';
            taskObj.title = `Practice: Spider Walk 1-2-3-4`;
          }
        }

        return taskObj;
      });

      const newQuest: DailyQuest = {
        date: today,
        isRewardClaimed: false,
        tasks,
        features: draw.features,
      };

      state.currentUserStats.dailyQuest = newQuest;
    },
    completeQuestTask: (state, { payload }: PayloadAction<{ type: DailyQuestTaskType; amount?: number; exerciseId?: string; categoryMinutes?: DailyQuestCategoryMinutes }>) => {
      if (!state.currentUserStats?.dailyQuest) return;

      // Progress only counts against a quest that is still live. Anything
      // stamped later than today is honoured for the same reason as in
      // `generateDailyQuest`: a quest carrying an older sense of the day key can
      // read as tomorrow, and refusing its progress would leave those players
      // unable to complete the set they are looking at.
      const today = getQuestDayKey(state.currentUserStats.timeZone);
      if (state.currentUserStats.dailyQuest.date < today) return;

      const quest = state.currentUserStats.dailyQuest;

      // Find the task. If exerciseId is provided, match by both type AND exerciseId.
      const task = quest.tasks.find(t => {
        if (payload.type === 'practice_specific_exercise' && payload.exerciseId) {
          return t.type === 'practice_specific_exercise' && t.exerciseId === payload.exerciseId;
        }
        return t.type === payload.type;
      });

      if (task && !task.isCompleted) {
        if (isCategoryQuestType(task.type)) {
          // These count distinct categories, so a session cannot just add
          // its own tally: two technique-only sessions are one category, and
          // adding them read 2/3 for "Practice 3 different categories". Keep
          // the day's minutes per category and derive the count from them.
          // Never lowers progress — the merge only moves it forward as well.
          if (!payload.categoryMinutes) return;

          task.categoryMinutes = addCategoryMinutes(task.categoryMinutes, payload.categoryMinutes);
          const counted = countQuestCategories(task.type, task.categoryMinutes);
          task.progress = Math.min(Math.max(task.progress, counted), task.target);
        } else {
          const amount = payload.amount || 1;
          task.progress = Math.min(task.progress + amount, task.target);
        }
        if (task.progress >= task.target) {
          task.isCompleted = true;
        }
      }
    },
    // Written by the quest sync with whatever the merge against the stored quest
    // produced — that is how progress made on another device (or a task the
    // stored copy already had) lands back in the store.
    setDailyQuest: (state, { payload }: PayloadAction<DailyQuest>) => {
      if (!state.currentUserStats) return;
      state.currentUserStats.dailyQuest = payload;
    },
    // The one swap a day: an unfinished task is replaced by another of the
    // same kind (see drawReplacementTask). Never once the reward is claimed.
    rerollQuestTask: (state, { payload }: PayloadAction<{ taskId: string }>) => {
      const stats = state.currentUserStats;
      const quest = stats?.dailyQuest;
      if (!stats || !quest || quest.rerolled || quest.isRewardClaimed) return;
      if (quest.date < getQuestDayKey(stats.timeZone)) return;

      const index = quest.tasks.findIndex((task) => task.id === payload.taskId);
      const task = quest.tasks[index];
      if (!task || task.isCompleted) return;

      const replacement = drawReplacementTask(quest.tasks, index, {
        sessionCount: stats.sessionCount || 0,
        featureUse: stats.featureUse,
      });
      if (!replacement) return;

      quest.tasks[index] = {
        id: `${task.id}_r`,
        type: replacement.template.type,
        title: replacement.template.title,
        isCompleted: false,
        progress: 0,
        target: replacement.template.target,
        ...(replacement.slot && { slot: replacement.slot }),
        ...(replacement.feature && { feature: replacement.feature }),
      };
      quest.features = quest.tasks.flatMap((t) => (t.feature ? [t.feature] : []));
      quest.rerolled = true;
    },
    // Stamps a feature as used on the current active day (see FeatureUseMap).
    markFeatureUsedLocal: (state, { payload }: PayloadAction<{ feature: QuestFeature; at: number }>) => {
      if (!state.currentUserStats) return;
      state.currentUserStats.featureUse = mergeFeatureUse(state.currentUserStats.featureUse, {
        [payload.feature]: payload.at,
      });
    },
    setFeatureUse: (state, { payload }: PayloadAction<FeatureUseMap>) => {
      if (!state.currentUserStats) return;
      state.currentUserStats.featureUse = mergeFeatureUse(state.currentUserStats.featureUse, payload);
    },
    claimQuestReward: (state) => {
      if (!state.currentUserStats?.dailyQuest) return;
      const quest = state.currentUserStats.dailyQuest;

      const allCompleted = quest.tasks.every(t => t.isCompleted);
      if (allCompleted && !quest.isRewardClaimed) {
        quest.isRewardClaimed = true;
        const newPoints = (state.currentUserStats.points || 0) + 10;
        state.currentUserStats.points = newPoints;

        const newLvl = levelUpUser(state.currentUserStats.lvl || 1, newPoints);
        state.currentUserStats.lvl = newLvl;

        // Mirror the Fame increment written to Firestore in claimQuestRewardAction.
        state.currentUserStats.fame = (state.currentUserStats.fame || 0) + 40;
      }
    },
    setActivity: (state, { payload }: PayloadAction<userSliceInitialState["currentActivity"]>) => {
      state.currentActivity = payload;
    },
    setUserRole: (state, { payload }: PayloadAction<"admin" | "pro" | "master" | "user">) => {
      if (state.userInfo) {
        state.userInfo.role = payload;
      }
    },
    setSelectedGuitar: (state, { payload }: PayloadAction<{ imageId: string | number | null; year?: number; country?: string }>) => {
      if (state.userInfo) {
        state.userInfo.selectedGuitar = payload.imageId ?? undefined;
        state.userInfo.selectedGuitarYear = payload.year;
        state.userInfo.selectedGuitarCountry = payload.country;
      }
    },
    setFavoritePlan: (state, { payload }: PayloadAction<{ planId: string; isFavorite: boolean }>) => {
      if (!state.userInfo) return;
      const current = state.userInfo.favoritePlanIds ?? [];
      if (payload.isFavorite) {
        if (!current.includes(payload.planId)) {
          state.userInfo.favoritePlanIds = [...current, payload.planId];
        }
      } else {
        state.userInfo.favoritePlanIds = current.filter((id) => id !== payload.planId);
      }
    },
    setFavoriteExercise: (state, { payload }: PayloadAction<{ exerciseId: string; isFavorite: boolean }>) => {
      if (!state.userInfo) return;
      const current = state.userInfo.favoriteExerciseIds ?? [];
      if (payload.isFavorite) {
        if (!current.includes(payload.exerciseId)) {
          state.userInfo.favoriteExerciseIds = [...current, payload.exerciseId];
        }
      } else {
        state.userInfo.favoriteExerciseIds = current.filter((id) => id !== payload.exerciseId);
      }
    },
    setFavoriteSong: (state, { payload }: PayloadAction<{ songId: string; isFavorite: boolean }>) => {
      if (!state.userInfo) return;
      const current = state.userInfo.favoriteSongIds ?? [];
      if (payload.isFavorite) {
        if (!current.includes(payload.songId)) {
          state.userInfo.favoriteSongIds = [...current, payload.songId];
        }
      } else {
        state.userInfo.favoriteSongIds = current.filter((id) => id !== payload.songId);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(rateSong.pending, (state, action) => {
        if (state.currentUserStats && action.meta.arg.isNewRating) {
          state.currentUserStats.fame = (state.currentUserStats.fame || 0) + RATE_SONG_FAME_REWARD;
        }
      })
      .addCase(rateSong.rejected, (state, action) => {
        if (state.currentUserStats && action.meta.arg.isNewRating) {
          state.currentUserStats.fame = (state.currentUserStats.fame || 0) - RATE_SONG_FAME_REWARD;
        }
      })
      // Challenges removed
      .addCase(logInViaGoogle.pending, (state) => {
        state.isFetching = "google";
      })
      .addCase(logInViaGoogleCredential.pending, (state) => {
        state.isFetching = "google";
      })
      .addCase(logInViaEmail.pending, (state) => {
        state.isFetching = "email";
      })
      .addCase(createAccount.pending, (state) => {
        state.isFetching = "createAccount";
      })
      .addCase(updateUserStats.fulfilled, (state, action) => {
        const { payload } = action;

        // A report only consumes the time it actually logged. Whatever is left
        // in the timer — the Free Timer, a drill the player walked away from —
        // is still unreported, so it stays put instead of being wiped.
        const reported = action.meta.arg?.inputData;
        if (!state.timer) {
          state.timer = { creativity: 0, hearing: 0, technique: 0, theory: 0 };
        }
        state.timer.technique = subtractReportedTime(state.timer.technique, reported?.techniqueHours, reported?.techniqueMinutes);
        state.timer.creativity = subtractReportedTime(state.timer.creativity, reported?.creativityHours, reported?.creativityMinutes);
        state.timer.hearing = subtractReportedTime(state.timer.hearing, reported?.hearingHours, reported?.hearingMinutes);
        state.timer.theory = subtractReportedTime(state.timer.theory, reported?.theoryHours, reported?.theoryMinutes);

        if (payload?.currentUserStats && state.currentUserStats) {
          const prevStats = { ...state.currentUserStats };

          const currentDailyQuest = prevStats?.dailyQuest;
          const currentSkills = prevStats?.skills;
          // Two clocks, deliberately. The quest day is resolved in the zone the
          // profile carries, while `lastReportDate` below is stored as UTC
          // midnight of the reporter's *device* day — the two agree for anyone
          // whose device sits in the zone they filed their last report from,
          // and the quest one is the one that must survive a second device.
          const questToday = getQuestDayKey(
            payload.currentUserStats.timeZone ?? prevStats?.timeZone
          );
          const localToday = getLocalDateKey();

          state.currentUserStats = {
            ...payload.currentUserStats,
            dailyQuest: (currentDailyQuest && currentDailyQuest.date >= questToday) ? currentDailyQuest : payload.currentUserStats.dailyQuest,
            // The report read the profile before this tab may have stamped a
            // feature; keep the later stamp per feature.
            featureUse: mergeFeatureUse(prevStats?.featureUse, payload.currentUserStats.featureUse),
            skills: payload.currentUserStats.skills?.unlockedSkills ? payload.currentUserStats.skills : currentSkills,
          };

          state.previousUserStats = prevStats;

          // SKILL REWARD LOGIC: Every category practiced today gives +1 level to its master skill
          const isNewDayReport = prevStats?.lastReportDate?.split('T')[0] !== localToday;

          if (isNewDayReport && state.currentUserStats.skills) {
            const skills = { ...state.currentUserStats.skills };
            if (!skills.unlockedSkills) skills.unlockedSkills = {};

            const masterSkillMap: Record<string, string> = {
              technique: "alternate_picking",
              theory: "music_theory",
              hearing: "ear_training",
              creativity: "improvisation"
            };

            let pointsAwarded = false;
            Object.entries(masterSkillMap).forEach(([cat, skillId]) => {
              const categoryKey = cat as keyof StatisticsTime;
              const prevTime = prevStats?.time?.[categoryKey] || 0;
              const currTime = state.currentUserStats?.time?.[categoryKey] || 0;

              if (currTime > prevTime) {
                skills.unlockedSkills[skillId] = (skills.unlockedSkills[skillId] || 0) + 1;
                pointsAwarded = true;
              }
            });

            if (pointsAwarded) {
              state.currentUserStats.skills = skills;
            }
          }
        }

        state.raitingData = payload.raitingData;

        // Add earned fame to Redux state (Firestore was already updated via increment)
        if (payload.raitingData?.fameEarned && state.currentUserStats) {
          state.currentUserStats.fame = (state.currentUserStats.fame || 0) + payload.raitingData.fameEarned;
        }
        state.isFetching = null;
      })
      .addCase(restartUserStats.fulfilled, (state) => {
        state.currentUserStats = statisticsInitial;
        state.isFetching = null;
        state.previousUserStats = null;
        state.raitingData = null;
        state.timer = { creativity: 0, hearing: 0, technique: 0, theory: 0 };
      })
      .addCase(logUserOff.fulfilled, (state) => {
        state.isLoggedOut = true;
        state.isUserSnapshot = false;
        state.userAuth = null;
        state.userInfo = null;
        state.currentUserStats = null;
        state.previousUserStats = null;
        state.raitingData = null;
        state.timer = { creativity: 0, hearing: 0, technique: 0, theory: 0 };
      })
      .addCase(getUserProvider.fulfilled, (state, action) => {
        state.isFetching = null;
        state.providerData = action.payload;
      })
      .addCase(changeUserDisplayName.fulfilled, (state, { payload }) => {
        state.isFetching = null;
        state.userInfo = {
          ...state.userInfo,
          displayName: payload,
        };
      })
      .addCase(uploadUserAvatar.fulfilled, (state, action) => {
        state.isFetching = null;
        state.userInfo = { ...state.userInfo, ...action.payload.avatar };
      })
      .addCase(updateEmailNotifications.fulfilled, (state, { payload }) => {
        state.isFetching = null;
        if (state.userInfo) {
          state.userInfo.emailNotifications = payload.preferences;
          state.userInfo.emailConsent = payload.emailConsent;
        }
      })
      .addCase(answerEmailConsent.fulfilled, (state, { payload }) => {
        if (state.userInfo) {
          state.userInfo.emailConsent = payload;
        }
      })
      .addCase(autoLogIn.rejected, (state, { payload }) => {
        state.isFetching = null;
        // No connection is not a verdict: useAuthSync keeps retrying, the saved
        // copy (if any) stays up, and pages keep their loading screen rather
        // than bouncing to the login page. Only a refusal ends the session.
        if (payload !== "refused") return;
        state.isUserSnapshot = false;
        state.userAuth = null;
        state.userInfo = null;
        state.currentUserStats = null;
        state.autoLogInFailed = true;
      })

      .addMatcher(
        isAnyOf(
          updateUserStats.pending,
          uploadUserAvatar.pending,
          restartUserStats.pending,
          changeUserDisplayName.pending,
          updateUserPassword.pending,
          updateUserEmail.pending,
          uploadUserSocialData.pending,
          updateEmailNotifications.pending
        ),
        (state) => {
          state.isFetching = "updateData";
        }
      )
      .addMatcher(
        isAnyOf(
          updateUserEmail.fulfilled,
          updateUserPassword.fulfilled,
          uploadUserSocialData.fulfilled,
          uploadUserSocialData.fulfilled,
          updateUserStats.rejected,
          restartUserStats.rejected,
          changeUserDisplayName.rejected,
          updateUserPassword.rejected,
          updateUserEmail.rejected,
          uploadUserAvatar.rejected,
          logInViaEmail.rejected,
          logInViaGoogle.rejected,
          logInViaGoogleCredential.rejected,
          createAccount.rejected,
          uploadUserSocialData.rejected,
          updateEmailNotifications.rejected
        ),
        (state) => {
          state.isFetching = null;
        }
      )

      .addMatcher(
        isAnyOf(
          logInViaGoogle.fulfilled,
          logInViaGoogleCredential.fulfilled,
          logInViaEmail.fulfilled,
          createAccount.fulfilled,
          autoLogIn.fulfilled
        ),
        (state, action) => {
          state.isFetching = null;
          state.autoLogInFailed = false;
          state.isUserSnapshot = false;
          state.userInfo = action.payload.userInfo;
          // TEMP: Unlock master for all users. Remove this block to restore Stripe/role-based access.
          if (state.userInfo) {
            state.userInfo.role = "master";
          }
          state.currentUserStats = action.payload.currentUserStats;
          state.userAuth = action.payload.userAuth;
        }
      );
  },
});

export const {
  updateTimerTime,
  increaseTimerTime,
  updateLocalTimer,
  updatePoints,
  generateDailyQuest,
  completeQuestTask,
  setDailyQuest,
  rerollQuestTask,
  markFeatureUsedLocal,
  setFeatureUse,
  claimQuestReward,
  setActivity,
  setUserRole,
  deductFame,
  addFame,
  setFame,
  setSelectedGuitar,
  setStreakHolidays,
  setStreakRestDays,
  setDailyGoalMinutes,
  setFavoritePlan,
  setFavoriteExercise,
  setFavoriteSong,
  restoreUserSnapshot,
} = userSlice.actions;

export const selectUserAuth = (state: RootState) => state.user.userAuth;
export const selectCurrentUserStats = (state: RootState) =>
  state.user.currentUserStats;
export const selectPreviousUserStats = (state: RootState) =>
  state.user.previousUserStats;
export const selectIsFetching = (state: RootState) => state.user.isFetching;
export const selectRaitingData = (state: RootState) => state.user.raitingData;
export const selectTimerData = (state: RootState) => state.user.timer;
export const selectUserName = (state: RootState) =>
  state.user.userInfo?.displayName;
export const selectUserInfo = (state: RootState) => state.user.userInfo;
export const selectUserAvatar = (state: RootState) =>
  state.user.userInfo?.avatar;
export const selectUserGuildBadge = (state: RootState) =>
  state.user.userInfo?.guildBadge;
export const selectCurrentActivity = (state: RootState) => state.user.currentActivity;
export const selectDailyQuest = (state: RootState) =>
  state.user.currentUserStats?.dailyQuest;
export const selectIsLoggedOut = (state: RootState) => state.user.isLoggedOut;
export const selectAutoLogInFailed = (state: RootState) => state.user.autoLogInFailed;
/** True while the store holds the saved copy, before autoLogIn confirms the player. */
export const selectIsUserSnapshot = (state: RootState) => !!state.user.isUserSnapshot;
/**
 * `userAuth` once the player is confirmed, null while only the saved copy is up.
 * For code that writes on the player's behalf: Firebase may not have restored its
 * user yet, and a write built from the saved copy could carry stale data.
 */
export const selectConfirmedUserAuth = (state: RootState) =>
  state.user.isUserSnapshot ? null : state.user.userAuth;

export default userSlice.reducer;
