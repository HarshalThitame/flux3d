// The browser stores the source files once. Slider changes only write metadata.
// Replace both atomically when the user adds, removes or replaces a model.
export async function openDraft(owner) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("flux3d-studio", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () =>
      reject(Error("Draft unavailable"));
  });
  db.onversionchange = () => db.close();
  const filesKey = "files/" + owner;
  const revisionKey = "revision/" + owner;
  const store = db.transaction("drafts").objectStore("drafts");
  const revision = store.get(revisionKey);
  const metadata = store.get(owner);
  const models = store.get(filesKey);
  const done = (tx) =>
    new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  await done(store.transaction);
  let version = revision.result;
  let previous = models.result || [];
  let last = JSON.stringify(metadata.result);
  return {
    data: metadata.result,
    files: previous,
    async save(data, files) {
      const next = JSON.stringify(data);
      const changed =
        files.length !== previous.length ||
        files.some((item, i) => item !== previous[i]);
      if (!changed && last === next) return;
      const tx = db.transaction("drafts", "readwrite");
      const drafts = tx.objectStore("drafts");
      if (data) {
        // Another tab may have replaced the files since this tab opened.
        const expected = version;
        if (changed) {
          version = crypto.randomUUID();
          drafts.put(files, filesKey);
          drafts.put(version, revisionKey);
        } else {
          const check = drafts.get(revisionKey);
          check.onsuccess = () => {
            if (check.result !== expected) {
              drafts.put(files, filesKey);
              drafts.put(expected, revisionKey);
            }
          };
        }
        drafts.put(data, owner);
      } else {
        drafts.delete(revisionKey);
        drafts.delete(owner);
        drafts.delete(filesKey);
      }
      previous = files;
      last = next;
      try {
        await done(tx);
      } catch (error) {
        previous = [];
        last = null;
        throw error;
      }
    },
  };
}
