async function filesOf(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    return [file];
  }
  if (!entry.isDirectory) return [];

  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const children: FileSystemEntry[] = [];
  // A directory reader hands its entries out in batches; an empty one is the end.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (batch.length === 0) break;
    children.push(...batch);
  }
  return (await Promise.all(children.map(filesOf))).flat();
}

/**
 * Every file in a drop, with dropped folders opened (subfolders too).
 *
 * A plain `dataTransfer.files` lists a folder as one empty entry. The browser
 * hands out the folder's contents only through the drop's entries, and only
 * while the drop event is being handled, so call this synchronously from the
 * handler and await the result afterwards.
 */
export function readDroppedFiles(dataTransfer: DataTransfer): Promise<File[]> {
  const entries = Array.from(dataTransfer.items ?? [])
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.() ?? null);
  if (!entries.some((entry) => entry?.isDirectory)) {
    return Promise.resolve(Array.from(dataTransfer.files ?? []));
  }
  return Promise.all(entries.map((entry) => (entry ? filesOf(entry) : Promise.resolve([])))).then((lists) =>
    lists.flat(),
  );
}
