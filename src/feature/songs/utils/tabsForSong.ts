/** Lower case, with punctuation and file-name separators read as spaces. */
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\s_\-.,'’()[\]]+/g, " ")
    .trim();

/** A tab whose file name carries the song's title is most likely that song. */
export const tabMatchesSong = (fileName: string, songTitle: string): boolean => {
  const title = normalize(songTitle);
  return title.length > 0 && normalize(fileName).includes(title);
};

/** The song's own tabs first; the rest keep the order they came in. */
export const sortTabsForSong = <T extends { name: string }>(files: T[], songTitle: string): T[] => [
  ...files.filter((file) => tabMatchesSong(file.name, songTitle)),
  ...files.filter((file) => !tabMatchesSong(file.name, songTitle)),
];
