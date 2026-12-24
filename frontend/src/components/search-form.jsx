export default function SearchForm({ query = "", autoFocus = false }) {
  return (
    <form action="/search" role="search" className="flex gap-2">
      <input
        type="search"
        name="q"
        defaultValue={query}
        aria-label="Search articles"
        placeholder="Search articles"
        maxLength={200}
        required
        autoFocus={autoFocus}
        className="field min-h-10 sm:w-72"
      />
      <button className="button">Search</button>
    </form>
  );
}
