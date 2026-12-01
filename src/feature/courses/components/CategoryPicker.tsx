import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { useTranslation } from "hooks/useTranslation";
import type { SkillsType } from "types/skillsTypes";

const CATEGORIES: SkillsType[] = ["technique", "theory", "hearing", "creativity"];

interface CategoryPickerProps {
  value: SkillsType;
  onChange: (category: SkillsType) => void;
}

/** Which of the four practice categories a course's time is logged under. */
export const CategoryPicker = ({ value, onChange }: CategoryPickerProps) => {
  const { t } = useTranslation(["courses", "common"]);

  return (
    <div className='space-y-2'>
      <p className='text-sm font-medium text-zinc-200'>{t("preview.log_as")}</p>
      <SegmentedControl<SkillsType>
        label={t("preview.log_as")}
        options={CATEGORIES.map((category) => ({
          value: category,
          label: t(`common:categories.${category}`),
        }))}
        selected={[value]}
        onSelect={onChange}
      />
    </div>
  );
};
