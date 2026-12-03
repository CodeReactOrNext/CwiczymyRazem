import { Button } from "assets/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "assets/components/ui/dialog";
import { Input } from "assets/components/ui/input";
import { useTranslation } from "hooks/useTranslation";
import { useState } from "react";
import { toast } from "sonner";
import type { SkillsType } from "types/skillsTypes";

import { useCourseCache } from "../hooks/useCourses";
import { updateCourse } from "../services/courseRepository";
import type { Course } from "../types/course.types";
import { courseCategories } from "../utils/courseCategories";
import { CategoryPicker } from "./CategoryPicker";

interface EditCourseDialogProps {
  course: Course;
  onClose: () => void;
}

/** The course's name and what it is about, changed after it was added. */
export const EditCourseDialog = ({ course, onClose }: EditCourseDialogProps) => {
  const { t } = useTranslation("courses");
  const { store } = useCourseCache();
  const [title, setTitle] = useState(course.title);
  const [categories, setCategories] = useState<SkillsType[]>(() => courseCategories(course));
  const [isSaving, setIsSaving] = useState(false);

  const save = async () => {
    setIsSaving(true);
    try {
      store(await updateCourse(course.id, { title, categories }));
      toast.success(t("edit.saved"));
      onClose();
    } catch {
      toast.error(t("edit.failed"));
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent className='gap-6 sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t("edit.title")}</DialogTitle>
          <DialogDescription>{t("edit.body")}</DialogDescription>
        </DialogHeader>

        <div className='space-y-2'>
          <label htmlFor='edit-course-name' className='text-sm font-medium text-zinc-200'>
            {t("preview.name")}
          </label>
          <Input
            id='edit-course-name'
            value={title}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <CategoryPicker value={categories} onChange={setCategories} />

        <DialogFooter>
          <Button variant='ghost' onClick={onClose} disabled={isSaving}>
            {t("edit.cancel")}
          </Button>
          <Button onClick={save} loading={isSaving} disabled={!title.trim()}>
            {t("edit.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
