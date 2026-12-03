import type { Course } from "feature/courses/types/course.types";
import type { SkillsType } from "types/skillsTypes";

/** The four practice categories, in the order the app shows them everywhere. */
export const COURSE_CATEGORIES: SkillsType[] = ["technique", "theory", "hearing", "creativity"];

/** Known categories only, each once, the main one first; `fallback` when nothing is left. */
export const cleanCategories = (value: unknown, fallback: SkillsType[]): SkillsType[] => {
  const list = Array.isArray(value)
    ? [...new Set(value.filter((item): item is SkillsType => COURSE_CATEGORIES.includes(item as SkillsType)))]
    : [];
  return list.length > 0 ? list : fallback;
};

/** Every category a course is about, the main one first. Older courses have only `category`. */
export const courseCategories = (course: Pick<Course, "category" | "categories">): SkillsType[] =>
  cleanCategories(course.categories, [course.category]);

/**
 * The session's minutes shared out across the course's categories: equal
 * parts, the main category taking what doesn't divide. Every category gets at
 * least nothing; the total never changes.
 */
export const splitMinutes = (totalMinutes: number, categories: SkillsType[]): Record<SkillsType, number> => {
  const shares: Record<SkillsType, number> = { technique: 0, theory: 0, hearing: 0, creativity: 0 };
  if (categories.length === 0) return shares;
  const part = Math.floor(totalMinutes / categories.length);
  categories.forEach((category) => {
    shares[category] = part;
  });
  shares[categories[0]] += totalMinutes - part * categories.length;
  return shares;
};
