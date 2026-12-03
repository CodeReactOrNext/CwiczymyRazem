import { SegmentedControl } from "components/SegmentedControl/SegmentedControl";
import { useTranslation } from "hooks/useTranslation";
import type { SkillsType } from "types/skillsTypes";

import { COURSE_CATEGORIES } from "../utils/courseCategories";

interface CategoryPickerProps {
  /** The picked categories, the main one first. Never empty. */
  value: SkillsType[];
  onChange: (categories: SkillsType[]) => void;
}

/** What a course is about: any of the four practice categories, several at once. */
export const CategoryPicker = ({ value, onChange }: CategoryPickerProps) => {
  const { t } = useTranslation(["courses", "common"]);

  const toggle = (category: SkillsType) => {
    if (!value.includes(category)) {
      onChange([...value, category]);
      return;
    }
    // The last one stays: the course's time has to land somewhere.
    if (value.length > 1) onChange(value.filter((item) => item !== category));
  };

  return (
    <div className='space-y-2'>
      <p className='text-sm font-medium text-zinc-200'>{t("preview.log_as")}</p>
      <SegmentedControl<SkillsType>
        label={t("preview.log_as")}
        multiple
        options={COURSE_CATEGORIES.map((category) => ({
          value: category,
          label: t(`common:categories.${category}`),
        }))}
        selected={value}
        onSelect={toggle}
      />
      <p className='text-[13px] text-zinc-400'>{t("preview.log_as_hint")}</p>
    </div>
  );
};
