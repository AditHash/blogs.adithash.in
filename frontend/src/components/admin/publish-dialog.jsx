"use client";

import { useState } from "react";
import Dialog from "./dialog";
import { SITE } from "@/lib/site";

const MISSING = { slug: "Choose a URL", title: "Add a title", description: "Add a description", body_markdown: "Write some text" };

function explain(error) {
  if (error.code === "not_ready") return error.details.missing.map((name) => MISSING[name] ?? name).join(". ");
  return error.message;
}

export default function PublishDialog({ draft, post, checks, onPublish, onClose }) {
  const [state, setState] = useState({ name: "ready" });
  const isUpdate = Boolean(post?.live_url);
  const address = `/posts/${draft.slug}`;

  const publish = async () => {
    setState({ name: "working" });
    try {
      const result = await onPublish();
      setState({ name: "done", pending: result.refresh_pending });
    } catch (error) {
      setState({ name: "failed", message: explain(error) });
    }
  };

  if (state.name === "done") {
    return (
      <Dialog title={isUpdate ? "Update published" : "Article published"} onClose={onClose}>
        <p role="status" className="text-secondary">
          {state.pending
            ? "It is saved as published. Public pages have not confirmed the update yet and will be retried."
            : "Readers can see it now."}
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="button">Keep writing</button>
          <a href={address} target="_blank" className="button button-primary">View article</a>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={isUpdate ? "Publish this update?" : "Publish this article?"} onClose={onClose}>
      {checks.blocking.length > 0 ? (
        <>
          <p>Before it can be published:</p>
          <Items items={checks.blocking} />
        </>
      ) : (
        <>
          <p className="break-words">
            {new URL(SITE.url).host}<strong className="font-semibold">{address}</strong>
          </p>
          <p className="mt-2 text-sm text-secondary">
            {post?.slug_locked ? "The URL and original date stay the same." : "This URL is permanent once the article is published."}
          </p>
        </>
      )}
      {checks.advice.length > 0 && (
        <div className="mt-5 text-sm text-secondary">
          <p>Worth checking:</p>
          <Items items={checks.advice} />
        </div>
      )}
      {state.name === "failed" && <p role="alert" className="mt-5 text-sm text-danger">{state.message}</p>}
      <div className="mt-7 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="button">Cancel</button>
        <button type="button" onClick={publish} disabled={checks.blocking.length > 0 || state.name === "working"} className="button button-primary">
          {state.name === "working" ? "Publishing" : isUpdate ? "Publish update" : "Publish"}
        </button>
      </div>
    </Dialog>
  );
}

function Items({ items }) {
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5">
      {items.map((item) => <li key={item}>{item}</li>)}
    </ul>
  );
}
