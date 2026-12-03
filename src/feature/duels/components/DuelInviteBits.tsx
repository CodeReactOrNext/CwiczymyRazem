import type { ButtonProps } from "assets/components/ui/button";
import { Button } from "assets/components/ui/button";
import { cn } from "assets/lib/utils";
import { FameIcon } from "feature/challenges/components/RewardIcons";
import { duelInviteUrl } from "feature/duels/services/duels.service";
import { DUEL_FAME } from "feature/duels/utils/duelRules";
import { useTranslation } from "hooks/useTranslation";
import { Check, Link2 } from "lucide-react";
import { useEffect, useState } from "react";

/** Copies a challenge's link; says "Copied" for a moment after. */
export const CopyInviteLinkButton = ({
  inviteId,
  size = "lg",
  variant = "ghost",
  className,
}: {
  inviteId: string;
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
  className?: string;
}) => {
  const { t } = useTranslation("duels");
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) return undefined;
    const timer = setTimeout(() => setIsCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [isCopied]);

  const copy = () => {
    navigator.clipboard
      .writeText(duelInviteUrl(inviteId, window.location.origin))
      .then(() => setIsCopied(true))
      .catch(() => setIsCopied(false));
  };

  return (
    <Button variant={variant} size={size} onClick={copy} className={className}>
      {isCopied ? <Check className='text-emerald-400' /> : <Link2 />}
      {isCopied ? t("invite.copied") : t("invite.copy")}
    </Button>
  );
};

/** What a duel pays in Fame, in one quiet line. */
export const DuelFameLine = ({ className }: { className?: string }) => {
  const { t } = useTranslation("duels");
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-400",
        className,
      )}>
      <FameIcon />
      {t("fame.line", {
        win: DUEL_FAME.won,
        draw: DUEL_FAME.draw,
        loss: DUEL_FAME.lost,
      })}
    </p>
  );
};
