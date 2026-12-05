/** What sits between the parts of a session title built from tags. */
export const TITLE_TAG_SEPARATOR = " + ";

const titleParts = (title: string) =>
  title
    .split(TITLE_TAG_SEPARATOR.trim())
    .map((part) => part.trim())
    .filter(Boolean);

/** A tag counts as picked when its label is one of the title's parts. */
export const hasTitleTag = (title: string, label: string) =>
  titleParts(title).includes(label);

/**
 * Adds the tag's label to the end of the title, or takes it out again,
 * leaving whatever the player typed around it as it was.
 */
export const toggleTitleTag = (title: string, label: string) => {
  const parts = titleParts(title);
  const next = parts.includes(label)
    ? parts.filter((part) => part !== label)
    : [...parts, label];
  return next.join(TITLE_TAG_SEPARATOR);
};
