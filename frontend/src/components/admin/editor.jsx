"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Maximize2, Minimize2 } from "lucide-react";
import Dialog from "./dialog";
import HistoryDialog from "./history-dialog";
import LivePreview from "./live-preview";
import MarkdownField from "./markdown-field";
import PublishDialog from "./publish-dialog";
import RefreshNotice from "./refresh-notice";
import ThemeToggle from "@/components/theme-toggle";
import { call, IMAGE_TYPES, uploadImage } from "@/lib/admin-client";
import { ALT_PLACEHOLDER, parseTags, publishChecks, suggestSlug } from "@/lib/draft";
import { DraftStore } from "@/lib/draft-store";
import { countWords, readingMinutes } from "@/lib/format";
import { PRIVATE_MEDIA } from "@/lib/images";

const WIDE_SCREEN = "(min-width: 1024px)";
const watchWidth = (listener) => {
  const query = window.matchMedia(WIDE_SCREEN);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

export default function Editor({ post: initialPost }) {
  const router = useRouter();
  const [store] = useState(
    () =>
      new DraftStore(initialPost, call, (created) => {
        // Reloading should reopen this draft. The author may already have left the page.
        if (window.location.pathname === "/admin/posts/new") {
          window.history.replaceState(null, "", `/admin/posts/${created.id}/edit`);
        }
      }),
  );
  const { draft, post, status, error } = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const problems = store.problems;
  const unsaved = store.hasUnsavedText;
  const archived = post?.status === "archived";

  const [tagText, setTagText] = useState(draft.tags.join(", "));
  const [mode, setMode] = useState("split");
  const [fullscreen, setFullscreen] = useState(false);
  const [open, setOpen] = useState(null);
  const [notice, setNotice] = useState(null);
  const [uploads, setUploads] = useState([]);
  const [uploaded, setUploaded] = useState([]);
  const field = useRef(null);
  const wide = useSyncExternalStore(watchWidth, () => window.matchMedia(WIDE_SCREEN).matches, () => true);
  const view = mode === "split" && !wide ? "write" : mode;
  const media = useMemo(() => [...(post?.media ?? []), ...uploaded], [post?.media, uploaded]);
  const words = countWords(draft.body_markdown);

  // Going back in the browser removes the editor without asking, so save on the way out.
  useEffect(() => () => void store.save(), [store]);

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        store.save();
      }
      if (event.key === "Escape") setFullscreen(false);
    };
    const onOnline = () => store.save();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("online", onOnline);
    };
  }, [store]);

  const edit = (changes) => store.edit(changes);

  const editTitle = (title) => {
    // The address follows the title until the author changes it or publishes.
    const follows = !post?.slug_locked && (!draft.slug || draft.slug === suggestSlug(draft.title));
    edit(follows ? { title, slug: suggestSlug(title) } : { title });
  };

  const upload = async (item) => {
    setUploads((all) => [...all.filter(({ id }) => id !== item.id), { ...item, error: null }]);
    try {
      const image = await uploadImage(item.file);
      setUploaded((all) => [...all, image]);
      if (item.cover) edit({ cover_media_id: image.id });
      else field.current.swap(`](upload:${item.id})`, `](/media/${image.id}/wide)`);
      setUploads((all) => all.filter(({ id }) => id !== item.id));
    } catch (problem) {
      setUploads((all) => all.map((one) => (one.id === item.id ? { ...one, error: problem.message } : one)));
    }
  };

  const addImages = (files) => {
    if (archived) return;
    const items = files.map((file) => ({ id: crypto.randomUUID(), file, cover: false }));
    field.current.insertBlock(items.map(({ id }) => `![${ALT_PLACEHOLDER}](upload:${id})`).join("\n\n"));
    items.forEach(upload);
  };

  const removeUpload = (item) => {
    if (!item.cover) {
      const image = new RegExp(`!\\[[^\\]]*\\]\\(upload:${item.id}\\)\\n*`);
      edit({ body_markdown: store.getState().draft.body_markdown.replace(image, "") });
    }
    setUploads((all) => all.filter(({ id }) => id !== item.id));
  };

  const act = async (action, message) => {
    setNotice(null);
    try {
      await store.act(action);
      setNotice({ text: message });
      setOpen(null);
    } catch (problem) {
      setOpen(null);
      setNotice({ text: problem.message, failed: true });
    }
  };

  const restore = async (number) => {
    const restored = await store.act(`revisions/${number}/restore`);
    setTagText(restored.tags.join(", "));
    setNotice({ text: `Version ${number} is now your draft. Publish it to show it to readers.` });
  };

  const resolve = async (choice) => {
    try {
      await store[choice]();
      setTagText(store.getState().draft.tags.join(", "));
    } catch (problem) {
      setNotice({ text: problem.message, failed: true });
    }
  };

  const preview = async () => {
    // Opened first, because browsers block windows that open after a delay.
    const tab = window.open("", "_blank");
    const isSaved = await store.save();
    const { post: latest } = store.getState();
    if (isSaved && latest) tab.location = `/admin/posts/${latest.id}/preview`;
    else {
      tab.close();
      setNotice({ text: latest ? "The preview needs a saved draft. Saving did not work." : "Write something first.", failed: true });
    }
  };

  const leave = async (event) => {
    if (!unsaved || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    await store.save();
    if (!store.hasUnsavedText || window.confirm("Some changes are not saved. Leave anyway?")) router.push("/admin");
  };

  const download = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([`# ${draft.title}\n\n${draft.body_markdown}`], { type: "text/markdown" }));
    link.download = `${draft.slug || "draft"}.md`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const checks = publishChecks(draft, problems);
  if (uploads.some((item) => item.cover)) checks.blocking.push("The cover image has not finished uploading. Retry or dismiss it");
  const upToDate = post?.status === "published" && !unsaved;

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-border bg-background">
        <div className="mx-auto flex max-w-[100rem] flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-6">
          <Link href="/admin" onClick={leave} aria-label="Back to the dashboard" className="icon-button">
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>
          <SaveStatus status={status} unsaved={unsaved} problems={problems} isNew={!post} />
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <button type="button" onClick={() => store.save()} disabled={!unsaved || archived} className="button hidden sm:inline-flex">Save</button>
            <button type="button" onClick={preview} className="button">Preview</button>
            <button type="button" onClick={() => setOpen("publish")} disabled={archived || upToDate} className="button button-primary">
              {upToDate ? "Published" : post?.live_url ? "Publish update" : "Publish"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[100rem] px-4 py-6 sm:px-8">
        <h1 className="sr-only">{post ? "Edit article" : "New article"}</h1>
        <Messages {...{ status, error, notice, archived, post }} onResolve={resolve} onUnarchive={() => act("unarchive", "This article is a private draft again.")} onDownload={download} />
        <Uploads uploads={uploads} onRetry={upload} onRemove={removeUpload} />

        <fieldset disabled={archived} className="grid gap-x-10 gap-y-5 lg:grid-cols-[1fr_22rem]">
          <legend className="sr-only">Details</legend>
          <div className="space-y-5">
            <Field label="Title">
              {(props) => (
                <input {...props} value={draft.title} onChange={(event) => editTitle(event.target.value)} maxLength={200} placeholder="Untitled" className="w-full border-b border-control bg-transparent pb-2 text-2xl font-medium tracking-tight placeholder:text-secondary focus:border-foreground sm:text-4xl" />
              )}
            </Field>
            <Field label="Description" hint={`${draft.description.length} of 500. Shown in lists, search results and link previews.`}>
              {(props) => (
                <textarea {...props} value={draft.description} onChange={(event) => edit({ description: event.target.value })} maxLength={500} rows={2} className="field resize-y" />
              )}
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="URL" problem={problems.slug} hint={post?.slug_locked ? "Published URLs never change." : "Permanent once published."}>
                {(props) => (
                  <span className="flex items-center gap-1.5">
                    <span className="text-sm text-secondary">/posts/</span>
                    <input {...props} value={draft.slug} onChange={(event) => edit({ slug: event.target.value.trim() })} readOnly={post?.slug_locked} maxLength={100} autoCapitalize="none" spellCheck={false} className="field read-only:border-border read-only:text-secondary" />
                  </span>
                )}
              </Field>
              <Field label="Topics" problem={problems.tags} hint="Separate them with commas.">
                {(props) => (
                  <input {...props} value={tagText} onChange={(event) => { setTagText(event.target.value); edit({ tags: parseTags(event.target.value) }); }} className="field" />
                )}
              </Field>
            </div>
          </div>
          <CoverField draft={draft} busy={uploads.some((item) => item.cover)} onChoose={(file) => upload({ id: crypto.randomUUID(), file, cover: true })} onEdit={edit} />
        </fieldset>

        <section
          aria-label="Text"
          className={fullscreen ? "fixed inset-0 z-30 flex flex-col bg-background" : "mt-8 flex h-[calc(100dvh-7rem)] min-h-[26rem] flex-col rounded-lg border border-border"}
        >
          <div className={`grid min-h-0 flex-1 ${view === "split" ? "grid-cols-2" : ""}`}>
            <div className={view === "preview" ? "hidden" : "min-h-0 min-w-0"}>
              <MarkdownField
                ref={field}
                value={draft.body_markdown}
                onChange={(body_markdown) => edit({ body_markdown })}
                onImages={addImages}
                disabled={archived}
              />
            </div>
            {view !== "write" && (
              <div role="region" aria-label="Preview" tabIndex={0} className={`min-h-0 min-w-0 overflow-y-auto p-5 sm:p-8 ${view === "split" ? "border-l border-border" : ""}`}>
                <div className="mx-auto max-w-[45rem]"><LivePreview markdown={draft.body_markdown} media={media} /></div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 border-t border-border px-3 py-1 text-sm text-secondary">
            <span className="tabular-nums">{words.toLocaleString("en")} words, {readingMinutes(words)} min read</span>
            <div className="flex items-center">
              {["write", ...(wide ? ["split"] : []), "preview"].map((name) => (
                <button key={name} type="button" aria-pressed={view === name} onClick={() => setMode(name)} className="px-2.5 py-2 capitalize underline-offset-4 hover:text-foreground aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:underline">
                  {name}
                </button>
              ))}
              <button type="button" onClick={() => setFullscreen(!fullscreen)} aria-label={fullscreen ? "Leave full screen" : "Full screen"} className="icon-button size-9">
                {fullscreen ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>
        </section>

        {post && (
          <section aria-labelledby="manage" className="mt-10 border-t border-border pt-6">
            <h2 id="manage" className="text-lg">Manage</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {post.live_url && <a href={`/posts/${post.slug}`} target="_blank" className="button">View article</a>}
              {post.first_published_at && !archived && <button type="button" onClick={() => setOpen("history")} className="button">Published versions</button>}
              {post.live_url && (
                <button type="button" onClick={() => act(post.featured ? "unfeature" : "feature", post.featured ? "This article is no longer featured." : "This article is featured on the Articles page.")} className="button">
                  {post.featured ? "Stop featuring" : "Feature on Articles page"}
                </button>
              )}
              <button type="button" onClick={download} className="button">Download Markdown</button>
              {post.live_url && <button type="button" onClick={() => setOpen("unpublish")} className="button">Unpublish</button>}
              {!archived && <button type="button" onClick={() => setOpen("archive")} className="button">Archive</button>}
            </div>
          </section>
        )}
      </main>

      {open === "publish" && <PublishDialog draft={draft} post={post} checks={checks} onPublish={() => store.act("publish")} onClose={() => setOpen(null)} />}
      {open === "history" && <HistoryDialog post={post} onRestore={restore} onClose={() => setOpen(null)} />}
      {open === "unpublish" && (
        <Confirm title="Unpublish this article?" action="Unpublish" onConfirm={() => act("unpublish", "Readers can no longer see this article.")} onClose={() => setOpen(null)}>
          Readers will no longer see it, and its images stop being public. Your draft and all versions are kept.
        </Confirm>
      )}
      {open === "archive" && (
        <Confirm title="Archive this article?" action="Archive" onConfirm={() => act("archive", "This article is archived.")} onClose={() => setOpen(null)}>
          It leaves your working lists{post.live_url && " and readers can no longer see it"}. You can bring it back at any time.
        </Confirm>
      )}
    </>
  );
}

function SaveStatus({ status, unsaved, problems, isNew }) {
  const text =
    status === "conflict" ? "Conflict"
    : status === "saving" ? "Saving"
    : status === "failed" ? "Not saved"
    : unsaved && Object.keys(problems).length ? "Saved, except fields with a problem"
    : unsaved ? "Unsaved changes"
    : isNew ? "New draft"
    : "Saved";
  const alarming = status === "conflict" || status === "failed";
  return <p role="status" className={`text-sm ${alarming ? "text-danger" : "text-secondary"}`}>{text}</p>;
}

function Messages({ status, error, notice, archived, post, onResolve, onUnarchive, onDownload }) {
  return (
    <div className="space-y-4 *:last:mb-6">
      {status === "conflict" && (
        <Message tone="danger" title="This draft was changed somewhere else, for example in another tab.">
          <button type="button" onClick={() => onResolve("keepMine")} className="button">Keep what is here</button>
          <button type="button" onClick={() => onResolve("useTheirs")} className="button">Use the other version</button>
          <button type="button" onClick={onDownload} className="button">Download this text</button>
        </Message>
      )}
      {status === "failed" && (
        error.code === "sign_in_required" ? (
          <Message tone="danger" title="Your session ended. Your text is still here: sign in again in a new tab, then save.">
            <a href="/admin/login" target="_blank" className="button">Sign in</a>
            <button type="button" onClick={onDownload} className="button">Download this text</button>
          </Message>
        ) : (
          <Message tone="danger" title={`${error.message}. Your text is still here.`}>
            <button type="button" onClick={onDownload} className="button">Download this text</button>
          </Message>
        )
      )}
      {archived && (
        <Message title="This article is archived, so it cannot be edited.">
          <button type="button" onClick={onUnarchive} className="button">Unarchive</button>
        </Message>
      )}
      {post?.refresh_pending && <RefreshNotice />}
      {notice && <Message tone={notice.failed ? "danger" : undefined} title={notice.text} />}
    </div>
  );
}

function Message({ tone, title, children }) {
  return (
    <div role={tone ? "alert" : "status"} className={`flex flex-wrap items-center justify-between gap-3 border-l-2 py-1 pl-4 text-sm ${tone ? "border-danger" : "border-foreground"}`}>
      <p>{title}</p>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

function Uploads({ uploads, onRetry, onRemove }) {
  if (!uploads.length) return null;
  return (
    <ul aria-label="Image uploads" className="mb-6 text-sm">
      {uploads.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-2.5">
          <span role={item.error ? "alert" : "status"} className={item.error ? "text-danger" : "text-secondary"}>
            {item.error ? `${item.file.name}: ${item.error}` : `Uploading ${item.file.name}`}
          </span>
          {item.error && (
            <span className="flex gap-2">
              <button type="button" onClick={() => onRetry(item)} className="button">Retry</button>
              <button type="button" onClick={() => onRemove(item)} className="button">Remove</button>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Field({ label, hint, problem, children }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {children({ id, "aria-describedby": `${id}-help`, "aria-invalid": problem ? true : undefined })}
      <p id={`${id}-help`} role={problem ? "alert" : undefined} className={`mt-1.5 text-xs ${problem ? "text-danger" : "text-secondary"}`}>
        {problem ?? hint}
      </p>
    </div>
  );
}

function CoverField({ draft, busy, onChoose, onEdit }) {
  const picker = useRef(null);
  return (
    <div>
      <p className="label">Cover image</p>
      {draft.cover_media_id ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${PRIVATE_MEDIA}/${draft.cover_media_id}/medium`} alt={draft.cover_alt} className="aspect-[1200/630] w-full rounded-md border border-border bg-surface object-contain" />
      ) : (
        <p className="grid aspect-[1200/400] w-full place-items-center rounded-md border border-dashed border-control text-sm text-secondary">Optional</p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => picker.current.click()} disabled={busy} className="button">
          {busy ? "Uploading" : draft.cover_media_id ? "Replace" : "Choose image"}
        </button>
        {draft.cover_media_id && <button type="button" onClick={() => onEdit({ cover_media_id: null, cover_alt: "" })} className="button">Remove</button>}
        <input
          ref={picker}
          type="file"
          accept={IMAGE_TYPES.join(",")}
          hidden
          aria-label="Choose a cover image"
          onChange={(event) => {
            if (event.target.files[0]) onChoose(event.target.files[0]);
            event.target.value = "";
          }}
        />
      </div>
      {draft.cover_media_id && (
        <div className="mt-4">
          <Field label="Cover description" hint="For people who cannot see the image.">
            {(props) => <input {...props} value={draft.cover_alt} onChange={(event) => onEdit({ cover_alt: event.target.value })} maxLength={500} className="field" />}
          </Field>
        </div>
      )}
    </div>
  );
}

function Confirm({ title, action, children, onConfirm, onClose }) {
  const [working, setWorking] = useState(false);
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="text-secondary">{children}</p>
      <div className="mt-7 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="button">Cancel</button>
        <button type="button" disabled={working} onClick={() => { setWorking(true); onConfirm(); }} className="button button-primary">{action}</button>
      </div>
    </Dialog>
  );
}
