import { changedFields, draftFrom, emptyDraft, fieldProblems } from "./draft.js";

const AUTOSAVE_DELAY = 1500;
const RETRY_DELAY = 15_000;
// Failures that may go away without the author doing anything.
const TEMPORARY = new Set(["offline", "temporarily_unavailable", "internal_error", "unknown"]);
const VERSIONED = /^(publish|revisions\/\d+\/restore)$/;

const failure = (code, message) => Object.assign(new Error(message), { code });

/**
 * One open draft. It saves one request at a time, never drops text that could not be saved,
 * and stops instead of overwriting when the draft changed somewhere else.
 */
export class DraftStore {
  #listeners = new Set();
  #queue = Promise.resolve(true);
  #timer = null;
  #call;
  #onCreate;

  constructor(post, call, onCreate = () => {}) {
    const draft = post ? draftFrom(post) : emptyDraft;
    this.#call = call;
    this.#onCreate = onCreate;
    this.state = { draft, saved: draft, post: post ?? null, status: "saved", error: null, takenSlug: null };
  }

  subscribe = (listener) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getState = () => this.state;

  #set(changes) {
    this.state = { ...this.state, ...changes };
    for (const listener of this.#listeners) listener();
  }

  get problems() {
    return fieldProblems(this.state.draft, this.state.takenSlug);
  }

  get hasUnsavedText() {
    return Object.keys(changedFields(this.state.draft, this.state.saved)).length > 0;
  }

  edit(changes) {
    this.#set({ draft: { ...this.state.draft, ...changes } });
    if (this.state.status !== "conflict") this.#saveAfter(AUTOSAVE_DELAY);
  }

  #saveAfter(delay) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.save(), delay);
  }

  /** Resolves to whether everything that can be saved has been. */
  save() {
    clearTimeout(this.#timer);
    this.#queue = this.#queue.then(() => this.#saveOnce());
    return this.#queue;
  }

  async #saveOnce() {
    if (this.state.status === "conflict") return false;
    const { draft, saved, post } = this.state;
    const changes = changedFields(draft, saved, this.problems);
    const names = Object.keys(changes);
    if (names.length === 0) {
      this.#set({ status: "saved", error: null });
      return true;
    }

    this.#set({ status: "saving", error: null });
    try {
      const result = post
        ? await this.#call("PATCH", `/admin/posts/${post.id}`, { version: post.version, ...changes })
        : await this.#call("POST", "/admin/posts", changes);
      const sent = Object.fromEntries(names.map((name) => [name, draft[name]]));
      this.#set({ post: result, saved: { ...saved, ...sent }, status: "saved" });
      if (!post) this.#onCreate(result);
    } catch (error) {
      if (error.code === "slug_taken") {
        // Keep the rest of the writing safe while the author picks another address.
        this.#set({ takenSlug: draft.slug });
        return this.#saveOnce();
      }
      if (error.code === "stale_draft") return this.#onStale();
      this.#set({ status: "failed", error });
      if (TEMPORARY.has(error.code)) this.#saveAfter(RETRY_DELAY);
      return false;
    }
    // Something may have been typed while the request was on its way.
    return Object.keys(changedFields(this.state.draft, this.state.saved, this.problems)).length
      ? this.#saveOnce()
      : true;
  }

  async #onStale() {
    const theirs = await this.#latest().catch(() => null);
    // An earlier save may have arrived although its answer was lost. That is not a conflict.
    if (theirs && Object.keys(changedFields(this.state.draft, draftFrom(theirs))).length === 0) {
      this.#set({ post: theirs, saved: this.state.draft, status: "saved", error: null });
      return true;
    }
    this.#set({ status: "conflict", error: null });
    return false;
  }

  #latest() {
    return this.#call("GET", `/admin/posts/${this.state.post.id}`);
  }

  async useTheirs() {
    this.#replace(await this.#latest());
  }

  async keepMine() {
    const theirs = await this.#latest();
    this.#set({ post: theirs, saved: draftFrom(theirs), status: "saved" });
    return this.save();
  }

  #replace(post) {
    const draft = draftFrom(post);
    this.#set({ post, draft, saved: draft, status: "saved", error: null, takenSlug: null });
  }

  /** Publish, withdraw and similar. The draft is saved first. */
  async act(action) {
    const archived = this.state.post?.status === "archived";
    if (!archived && !(await this.save())) {
      throw failure("not_saved", "Your latest changes could not be saved, so nothing was done");
    }
    const { id, version } = this.state.post;
    let post;
    try {
      post = await this.#call("POST", `/admin/posts/${id}/${action}`, VERSIONED.test(action) ? { version } : undefined);
    } catch (error) {
      if (error.code === "stale_draft") this.#set({ status: "conflict" });
      throw error;
    }
    if (action.startsWith("revisions/")) this.#replace(post);
    else this.#set({ post });
    return post;
  }
}
