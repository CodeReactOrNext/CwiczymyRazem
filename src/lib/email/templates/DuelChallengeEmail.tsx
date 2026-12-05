import { Column, Row, Text } from "@react-email/components";
import type { DuelCategory } from "feature/duels/data/duelCategories";
import type { DuelLeague } from "feature/duels/data/duelLeagues";

import EmailLayout, {
  EmailButton,
  EmailCard,
  emailColors,
  EmailIntro,
} from "./EmailLayout";

interface DuelChallengeEmailProps {
  userName: string;
  /** Who sent the challenge, as their profile shows it. */
  fromName: string;
  categories: DuelCategory[];
  league: DuelLeague;
  /** Hours until the challenge expires. */
  hoursLeft: number;
  inviteUrl: string;
  logoUrl: string;
  /** The email tab of Settings, linked from the footer. */
  preferencesUrl: string;
}

// The same words the duels screen uses (locales/en/duels.json).
const CATEGORY_LABELS: Record<DuelCategory, string> = {
  fingers: "Finger drills",
  picking: "Picking & legato",
  riffs: "Riffs",
  fretboard: "Fretboard",
  ear: "Ear",
};

const LEAGUE_LABELS: Record<DuelLeague, string> = {
  easy: "Easy league",
  medium: "Medium league",
  hard: "Hard league",
};

export const duelChallengeSubject = (fromName: string) =>
  `${fromName} challenged you to a duel`;

export default function DuelChallengeEmail({
  userName,
  fromName,
  categories,
  league,
  hoursLeft,
  inviteUrl,
  logoUrl,
  preferencesUrl,
}: DuelChallengeEmailProps) {
  const name = userName.trim();
  const rows = [
    { label: "League", value: LEAGUE_LABELS[league] },
    {
      label: "Exercise from",
      value: categories.map((c) => CATEGORY_LABELS[c]).join(", "),
    },
    { label: "Open for", value: `${hoursLeft} hours` },
  ];

  return (
    <EmailLayout
      preview={`Same exercise for both of you. The challenge is open for ${hoursLeft} hours.`}
      logoUrl={logoUrl}
      preferencesUrl={preferencesUrl}
      reason='You got this because another player challenged you to a duel. We send at most one of these a day.'>
      <EmailIntro
        eyebrow='Friendly duel'
        title={duelChallengeSubject(fromName)}>
        {name ? `${name}, you` : "You"} both get the same random exercise, and
        the better run wins. It&apos;s friendly, so your rating stays as it is.
      </EmailIntro>

      <EmailCard padding='20px 28px'>
        {rows.map((r) => (
          <Row key={r.label}>
            <Column style={{ width: "140px", verticalAlign: "top" }}>
              <Text
                style={{
                  margin: 0,
                  fontSize: "15px",
                  lineHeight: "32px",
                  color: emailColors.textMuted,
                }}>
                {r.label}
              </Text>
            </Column>
            <Column style={{ verticalAlign: "top" }}>
              <Text
                style={{
                  margin: 0,
                  fontSize: "15px",
                  lineHeight: "32px",
                  fontWeight: 600,
                  color: emailColors.text,
                }}>
                {r.value}
              </Text>
            </Column>
          </Row>
        ))}
      </EmailCard>

      <EmailButton href={inviteUrl}>See the challenge</EmailButton>
    </EmailLayout>
  );
}
