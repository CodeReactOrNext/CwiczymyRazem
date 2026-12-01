import { cn } from "assets/lib/utils";
import { Breadcrumbs } from "components/Breadcrumbs/Breadcrumbs";
import { PAGE_GUTTER } from "components/PageShell/PageShell";
import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { HeroBanner, HeroPattern } from "components/UI/HeroBanner";
import { useTranslation } from "hooks/useTranslation";

export type ShelfTab = "tabs" | "courses";

interface ShelfHeaderProps {
  tab: ShelfTab;
  onTabChange: (tab: ShelfTab) => void;
  /** The hero's one button: "Upload" on Tabs, "Add a course" on Courses. */
  actionLabel: string;
  onAction: () => void;
}

/** The shelf's hero and the switch between what sits on it: tabs and courses. */
export const ShelfHeader = ({ tab, onTabChange, actionLabel, onAction }: ShelfHeaderProps) => {
  const { t } = useTranslation("courses");

  return (
    <>
      <HeroBanner
        title={t("shelf.title")}
        subtitle={t("shelf.subtitle")}
        eyebrowContent={
          <Breadcrumbs
            items={[{ label: t("shelf.practice"), href: "/timer" }, { label: t("shelf.title") }]}
          />
        }
        backgroundContent={<HeroPattern variant='tabs' />}
        buttonText={actionLabel}
        onClick={onAction}
      />
      <div className={cn(PAGE_GUTTER, "pt-6")}>
        <SegmentedControl<ShelfTab>
          label={t("shelf.sections")}
          options={[
            { value: "tabs", label: t("shelf.tab_tabs") },
            { value: "courses", label: t("shelf.tab_courses") },
          ]}
          selected={[tab]}
          onSelect={onTabChange}
        />
      </div>
    </>
  );
};
