"use client";

import { useEffect, useState } from "react";
import Dialog from "./dialog";
import LocalTime from "./local-time";
import { call } from "@/lib/admin-client";

export default function HistoryDialog({ post, onRestore, onClose }) {
  const [revisions, setRevisions] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [error, setError] = useState(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    let open = true;
    call("GET", `/admin/posts/${post.id}/revisions`).then(
      (list) => open && setRevisions(list),
      (problem) => open && setError(problem.message),
    );
    return () => {
      open = false;
    };
  }, [post.id]);

  const restore = async () => {
    setWorking(true);
    setError(null);
    try {
      await onRestore(chosen);
      onClose();
    } catch (problem) {
      setError(problem.message);
      setWorking(false);
    }
  };

  return (
    <Dialog title="Published versions" onClose={onClose}>
      {chosen ? (
        <>
          <p>Replace the draft with version {chosen}?</p>
          <p className="mt-2 text-sm text-secondary">
            Text in the current draft that was never published will be lost. Readers see no change until you publish.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" onClick={() => setChosen(null)} className="button">Back</button>
            <button type="button" onClick={restore} disabled={working} className="button button-primary">Replace draft</button>
          </div>
        </>
      ) : (
        <>
          {!revisions && !error && <p role="status" className="text-secondary">Loading</p>}
          {revisions?.length === 0 && <p className="text-secondary">Nothing has been published yet.</p>}
          <ul className="max-h-[60dvh] overflow-y-auto">
            {revisions?.map((revision) => (
              <li key={revision.number} className="flex items-center justify-between gap-4 border-t border-border py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{revision.title}</p>
                  <p className="text-sm text-secondary">
                    Version {revision.number}, <LocalTime iso={revision.published_at} />
                    {revision.is_live && ", live now"}
                  </p>
                </div>
                <button type="button" onClick={() => setChosen(revision.number)} aria-label={`Restore version ${revision.number}`} className="button">
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
    </Dialog>
  );
}
