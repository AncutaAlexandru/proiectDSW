"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FlickrItem } from "@/lib/flickr";

const CHUNK = 8;

function useLocalStorageState<T>(key: string, initialValue: T) {
  const [state, setState] = useState<T>(initialValue);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) setState(JSON.parse(raw) as T);
    } catch {}
    setReady(true);
  }, [key]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {}
  }, [key, state, ready]);

  return [state, setState, ready] as const;
}

function PhotoCard({ item }: { item: FlickrItem }) {
  const [loaded, setLoaded] = useState(false);

  const author = (item.author || "")
    .replace('nobody@flickr.com ("', "")
    .replace('")', "");

  const thumb = (item.media?.m || "").replace("_m.", "_q.");

  return (
    <a
      href={item.link}
      target="_blank"
      rel="noreferrer"
      className="group overflow-hidden rounded-2xl bg-white/80 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 shadow hover:shadow-lg transition"
    >
      <div className="relative aspect-square bg-zinc-200 dark:bg-zinc-800">
        {!loaded && <div className="absolute inset-0 animate-pulse" />}
        <img
          src={thumb}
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

export default function SearchClient({
  initialQuery,
  initialTagmode,
  initialItems,
  serverError,
}: {
  initialQuery: string;
  initialTagmode: "all" | "any";
  initialItems: FlickrItem[];
  serverError?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [tagmode, setTagmode] = useState<"all" | "any">(initialTagmode);

  const [authorFilter, setAuthorFilter] = useState("");
  const [mustTag, setMustTag] = useState("");
  const [afterDate, setAfterDate] = useState("");

  const [visibleCount, setVisibleCount] = useState(CHUNK);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const [history, setHistory, historyReady] =
    useLocalStorageState<string[]>("flickr_history_next", []);
  const [dark, setDark, darkReady] =
    useLocalStorageState<boolean>("pref_dark_next", false);

  const [tweets, setTweets] = useState<any[]>([]);
  const [tweetStatus, setTweetStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [tweetError, setTweetError] = useState("");

  const [cooldownLeft, setCooldownLeft] = useState(0);
  const lastLoadedFor = useRef<string>("");

  useEffect(() => {
    if (!darkReady) return;
    const root = document.documentElement;
    if (dark) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [dark, darkReady]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;

    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) setVisibleCount((c) => c + CHUNK);
    });

    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const id = setInterval(() => setCooldownLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldownLeft]);

  const filtered = useMemo(() => {
    const authorNeedle = authorFilter.trim().toLowerCase();
    const tagNeedle = mustTag.trim().toLowerCase();
    const after = afterDate ? new Date(afterDate).getTime() : null;

    return (initialItems || []).filter((it) => {
      const author = (it.author || "").toLowerCase();
      const tags = (it.tags || "").toLowerCase();
      const pub = it.published ? new Date(it.published).getTime() : 0;

      if (authorNeedle && !author.includes(authorNeedle)) return false;
      if (tagNeedle && !tags.split(/\s+/).includes(tagNeedle)) return false;
      if (after && pub < after) return false;
      return true;
    });
  }, [initialItems, authorFilter, mustTag, afterDate]);

  const shown = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  function runSearchSSR() {
    const q = query.trim();
    if (!q) return;

    if (historyReady) {
      setHistory((prev) => [q, ...prev.filter((x) => x !== q)].slice(0, 12));
    }

    setVisibleCount(CHUNK);

    const url = new URL(window.location.href);
    url.searchParams.set("q", q);
    url.searchParams.set("tagmode", tagmode);
    window.location.href = url.toString();
  }

  async function loadTweets() {
    const q = (initialQuery || "").trim();
    if (!q) return;

    if (cooldownLeft > 0) return;
    if (lastLoadedFor.current === q && tweetStatus === "ok") return;

    setTweetStatus("loading");
    setTweetError("");
    setTweets([]);

    try {
      const r = await fetch(`/api/tweets?q=${encodeURIComponent(q)}`);
      const text = await r.text();

      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`Tweets API returned non-JSON (HTTP ${r.status})`);
      }

      if (!r.ok) {
        if (r.status === 429) {
          const wait = Number(data?.waitSeconds);
          const waitSafe = Number.isFinite(wait) && wait > 0 ? Math.min(wait, 3600) : 900;
          setCooldownLeft(waitSafe);
          throw new Error(`Rate limited. Try again in ~${waitSafe}s.`);
        }
        throw new Error(data?.error || "Tweets failed");
      }

      lastLoadedFor.current = q;
      setTweets(data?.data || []);
      setTweetStatus("ok");
    } catch (e: any) {
      setTweetStatus("error");
      setTweetError(e?.message || "Tweets failed");
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black text-zinc-900 dark:text-zinc-100">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Flickr Search (Next.js SSR)</h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              SSR photos • tweets button • infinite scroll • history • filters • dark mode
            </p>
          </div>

          <button
            onClick={() => setDark((d) => !d)}
            className="px-4 py-2 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
          >
            {darkReady && dark ? "Light mode" : "Dark mode"}
          </button>
        </div>

        <div className="mt-6 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm">
          <div className="flex flex-col md:flex-row gap-3">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tags, e.g. nature, cats"
              className="flex-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3"
            />
            <select
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-3"
              value={tagmode}
              onChange={(e) => setTagmode(e.target.value as any)}
            >
              <option value="all">all tags</option>
              <option value="any">any tag</option>
            </select>
            <button
              onClick={runSearchSSR}
              className="px-5 py-3 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
            >
              Search (SSR)
            </button>
          </div>

          {historyReady && history.length > 0 && (
            <div className="mt-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  History
                </div>
                <button
                  onClick={() => setHistory([])}
                  className="text-xs underline text-zinc-600 dark:text-zinc-400"
                >
                  clear
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {history.map((h) => (
                  <button
                    key={h}
                    onClick={() => {
                      setQuery(h);
                      setTimeout(runSearchSSR, 0);
                    }}
                    className="px-3 py-1 rounded-full text-sm bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700"
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">Author contains</div>
              <input
                className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2"
                value={authorFilter}
                onChange={(e) => setAuthorFilter(e.target.value)}
              />
            </div>

            <div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">Must include tag</div>
              <input
                className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2"
                value={mustTag}
                onChange={(e) => setMustTag(e.target.value)}
              />
            </div>

            <div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400">Uploaded after</div>
              <input
                type="date"
                className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2"
                value={afterDate}
                onChange={(e) => setAfterDate(e.target.value)}
              />
            </div>
          </div>
        </div>

        {serverError && (
          <div className="mt-4 rounded-2xl border border-red-300 bg-red-50 dark:bg-red-950/40 dark:border-red-900 p-4">
            <div className="font-semibold">Error</div>
            <div className="text-sm mt-1">{serverError}</div>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4">
          <div>
            <div className="text-sm text-zinc-600 dark:text-zinc-400">
              Showing <span className="font-semibold">{shown.length}</span> of{" "}
              <span className="font-semibold">{filtered.length}</span> photos
            </div>

            <div className="mt-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {shown.map((it) => (
                <PhotoCard key={it.link} item={it} />
              ))}
            </div>

            <div ref={sentinelRef} className="h-10" />
          </div>

          <aside className="rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-4 h-fit sticky top-4">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold">Tweets about “{initialQuery.trim()}”</div>
              <button
                onClick={loadTweets}
                disabled={tweetStatus === "loading" || cooldownLeft > 0}
                className="px-3 py-2 rounded-xl bg-zinc-900 text-white disabled:opacity-40 dark:bg-white dark:text-zinc-900"
              >
                {cooldownLeft > 0 ? `Wait ${cooldownLeft}s` : "Load tweets"}
              </button>
            </div>

            {tweetStatus === "idle" && (
              <div className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
                Click “Load tweets” to fetch results.
              </div>
            )}

            {tweetStatus === "loading" && (
              <div className="mt-3 text-sm animate-pulse text-zinc-600 dark:text-zinc-400">
                Loading…
              </div>
            )}

            {tweetStatus === "error" && (
              <div className="mt-3 text-sm text-red-600 dark:text-red-400">{tweetError}</div>
            )}

            <div className="mt-3 space-y-3">
              {tweets.map((t: any) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3"
                >
                  <div className="text-sm">{t.text}</div>
                  {t.created_at && (
                    <div className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                      {new Date(t.created_at).toLocaleString()}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </aside>
        </div>

        <div className="mt-3 text-xs text-zinc-500 dark:text-zinc-500">
          Note: Flickr Public Feed doesn’t have real server pagination; infinite scroll reveals more
          items from the feed.
        </div>
      </div>
    </div>
  );
}