import type { BrandProfileId } from "constants/brand";
import type { IconType } from "react-icons";
import { FaDiscord, FaInstagram, FaTiktok, FaYoutube } from "react-icons/fa6";
import { SiBuymeacoffee } from "react-icons/si";

const ICONS: Record<BrandProfileId, IconType> = {
  instagram: FaInstagram,
  tiktok: FaTiktok,
  youtube: FaYoutube,
  discord: FaDiscord,
  buymeacoffee: SiBuymeacoffee,
};

/** Brand logo for one of BRAND_PROFILES; sized by font-size unless given a class. */
export const BrandProfileIcon = ({
  id,
  className,
}: {
  id: BrandProfileId;
  className?: string;
}) => {
  const Icon = ICONS[id];
  return <Icon size='1em' className={className} aria-hidden />;
};
