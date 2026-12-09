import { logger } from "feature/logger/Logger";
import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import { firestore } from "utils/firebase/api/firebase.config";

import type { SeasonData, SeasonPlayer } from "../types/season.types";

/** Server-only (cron routes): reads the season ladder through the Admin SDK. */
export class SeasonService {
  async getSeasonData(limit: number = 5): Promise<SeasonData | null> {
    const now = new Date();
    const seasonId = this.getCurrentSeasonId(now);

    try {
      const [players, endDate] = await Promise.all([
        this.getTopSeasonalPlayers(seasonId, limit),
        this.getSeasonEndDate(seasonId),
      ]);

      if (!endDate || players.length === 0) {
        logger.warn('No season data available', { 
          context: 'SeasonService',
           
        });
        return null;
      }

      const daysLeft = this.calculateDaysLeft(now, endDate);

      return {
        players,
        daysLeft,
      };
    } catch (error) {
      logger.error(error, { 
        context: "SeasonService",
      });
      return null;
    }
  }

  private calculateDaysLeft(startDate: Date, endDate: Date): number {
    const millisecondsPerDay = 1000 * 60 * 60 * 24;
    return Math.ceil((endDate.getTime() - startDate.getTime()) / millisecondsPerDay);
  }

  /** UTC, so the id always matches the one the report path writes points under. */
  private getCurrentSeasonId(date: Date): string {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
  }

  private async getTopSeasonalPlayers(
    seasonId: string,
    limit: number
  ): Promise<SeasonPlayer[]> {
    try {
      const snapshot = await firestore
        .collection("seasons")
        .doc(seasonId)
        .collection("users")
        .orderBy("points", "desc")
        .limit(limit)
        .get();

      return snapshot.docs.map((doc: QueryDocumentSnapshot) => ({
        displayName: doc.data().displayName,
        points: doc.data().points,
      }));
    } catch (error) {
      logger.error(error, { 
        context: "SeasonService.getTopSeasonalPlayers", 
      });
      return [];
    }
  }

  private async getSeasonEndDate(seasonId: string): Promise<Date | null> {
    try {
      const seasonDoc = await firestore.collection("seasons").doc(seasonId).get();

      if (!seasonDoc.exists) {
        logger.warn(`Season ${seasonId} not found`, {
          context: "SeasonService.getSeasonEndDate" 
        });
        return null;
      }

      const endDate = seasonDoc.data()?.endDate;
      return new Date(endDate);
    } catch (error) {
      logger.error(error, { 
        context: "SeasonService.getSeasonEndDate", 
      });
      return null;
    }
  }
}