import { useEffect, useMemo, useRef, useState } from "react";
import { fetchFlickrPhotos } from "./lib/flickr";
import { useClientRateGuard, useDebounce, useLocalStorageState } from "./lib/hooks";

const CHUNK = 12;

function PhotoCard({ item }) {
  const [loaded, setLoaded] = useState(false);

  const author = (item.author || "")
    .replace('nobody@flickr.com ("', "")
    .replace('")', "");

  return (
    <a
      href={item.link}
      target="_blank"
      rel="noreferrer"
      className="group overflow-hidden rounded-2xl bg-white/80 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 shadow hover:shadow-lg transition"
    >
      <div className="relative aspect-square">
        {!loaded && (
          <div className="absolute inset-0 animate-pulse bg-zinc-200 dark:bg-zinc-800" />
        )}
        <img
          src={item.media?.m}
          alt={item.title || "Flickr photo"}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          className={`h-full w-full object-cover transition duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          } group-hover:scale-[1.02]`}
        />
      </div>

      <div className="p-3">
        <div className="text-sm font-semibold truncate">
          {item.title?.trim() ? item.title : "Untitled"}
        </div>
        <div className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 truncate">
          {author}
        </div>
      </div>
    </a>
  );
}

export default function App() {
  const [query, setQuery] = useState("nature");
  const debouncedQuery = useDebounce(query, 450);

  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("idle"); // idle | loading | ok | error
  const [errorMsg, setErrorMsg] = useState("");

  const [filters, setFilters] = useState({
    tagmode: "all",
    author: "",
    mustTag: "",
    afterDate: "",
  });

  const [history, setHistory] = useLocalStorageState("flickr_history", []);
  const [dark, setDark] = useLocalStorageState("pref_dark", false);

  // Infinite scroll
  const [visibleCount, setVisibleCount] = useState(CHUNK);
  const sentinelRef = useRef(null);

  const canRequest = useClientRateGuard({
    maxRequests: 8,
    windowMs: 60_000,
    minIntervalMs: 800,
  });

  const abortRef = useRef(null);

  // Apply dark mode class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [dark]);

  // Fetch on query/tagmode
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (!q) return;

    const guard = canRequest();
    if (!guard.ok) {
      setStatus("error");
      setErrorMsg(guard.reason);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("loading");
    setErrorMsg("");

    fetchFlickrPhotos({
      tags: q,
      tagmode: filters.tagmode,
      signal: controller.signal,
    })
      .then((data) => {
        setItems(data);
        setStatus("ok");

        // Reset infinite scroll when new results arrive
        setVisibleCount(CHUNK);

        // Save history
        setHistory((prev) => [q, ...prev.filter((x) => x !== q)].slice(0, 12));
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;

        setErrorMsg(
          "Could not load photos (maybe rate limit / network). Try again in a moment."
        );
        setStatus("error");
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, filters.tagmode]);

  // Client-side filters
  const filtered = useMemo(() => {
    const authorNeedle = filters.author.trim().toLowerCase();
    const tagNeedle = filters.mustTag.trim().toLowerCase();
    const after = filters.afterDate ? new Date(filters.afterDate).getTime() : null;

    return (items || []).filter((it) => {
      const author = (it.author || "").toLowerCase();
      const tags = (it.tags || "").toLowerCase();
      const pub = it.published ? new Date(it.published).getTime() : 0;

      if (authorNeedle && !author.includes(authorNeedle)) return false;
      if (tagNeedle && !tags.split(/\s+/).includes(tagNeedle)) return false;
      if (after && pub < after) return false;
      return true;
    });
  }, [items, filters.author, filters.mustTag, filters.afterDate]);

  // What we show right now (infinite scroll)
  const shown = useMemo(() => {
    return filtered.slice(0, visibleCount);
  }, [filtered, visibleCount]);

  // IntersectionObserver for infinite scroll
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;

    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        setVisibleCount((c) => c + CHUNK);
      }
    });

    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black text-zinc-900 dark:text-zinc-100">
      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* header */}
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Flickr Photo Search</h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Tailwind UI • responsive grid • infinite scroll • history • filters • dark mode
            </p>
          </div>

          <button
            onClick={() => setDark((d) => !d)}
            className="px-4 py-2 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
          >
            {dark ? "Light mode" : "Dark mode"}
          </button>
        </div>

        {/* search card */}
        <div className="mt-6 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm">
          <div className="flex flex-col md:flex-row gap-3">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tags, e.g. nature, cats, romania"
              className="flex-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3"
            />
            <button
              onClick={() => setQuery((q) => q.trim())}
              className="px-5 py-3 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
            >
              Search
            </button>
          </div>

          {/* history chips */}
          {history.length > 0 && (
            <div className="mt-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  History
                </div>
                <button
                  onClick={() => setHistory([])}
                  className="text-xs underline text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                >
                  clear
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {history.map((h) => (
                  <button
                    key={h}
                    onClick={() => setQuery(h)}
                    className="px-3 py-1 rounded-full text-sm bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700"
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* filters */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">Tag mode</div>
              <select
                className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2"
                value={filters.tagmode}
                onChange={(e) => setFilters((f) => ({ ...f, tagmode: e.target.value }))}
              >
                <option value="all">all tags</option>
                <option value="any">any tag</option>
              </select>
            </div>

            <div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">Author contains</div>
              <input
                className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2"
                value={filters.author}
                onChange={(e) => setFilters((f) => ({ ...f, author: e.target.value }))}
                placeholder="e.g. john"
              />
            </div>

            <div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">Must include tag</div>
              <input
                className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2"
                value={filters.mustTag}
                onChange={(e) => setFilters((f) => ({ ...f, mustTag: e.target.value }))}
                placeholder="e.g. nature"
              />
            </div>

            <div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">Uploaded after</div>
              <input
                type="date"
                className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2"
                value={filters.afterDate}
                onChange={(e) => setFilters((f) => ({ ...f, afterDate: e.target.value }))}
              />
            </div>
          </div>
        </div>

        {/* errors */}
        {status === "error" && (
          <div className="mt-4 rounded-2xl border border-red-300 bg-red-50 dark:bg-red-950/40 dark:border-red-900 p-4">
            <div className="font-semibold">Error</div>
            <div className="text-sm mt-1">{errorMsg}</div>
          </div>
        )}

        {/* meta */}
        <div className="mt-6 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-sm text-zinc-600 dark:text-zinc-400">
            Showing <span className="font-semibold">{shown.length}</span> of{" "}
            <span className="font-semibold">{filtered.length}</span> results for{" "}
            <span className="font-semibold">“{debouncedQuery.trim()}”</span>
          </div>

          {status === "loading" && (
            <div className="text-sm animate-pulse text-zinc-600 dark:text-zinc-400">Loading…</div>
          )}
        </div>

        {/* grid */}
        <div className="mt-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {shown.map((it) => (
            <PhotoCard key={it.link} item={it} />
          ))}
        </div>

        {/* sentinel for infinite scroll */}
        <div ref={sentinelRef} className="h-10" />

        <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-500">
          Note: Flickr Public Feed has no true server pagination. Infinite scroll here reveals more
          items from the fetched feed.
        </div>
      </div>
    </div>
  );
}