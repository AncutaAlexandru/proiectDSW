import SearchClient from "@/components/SearchClient";
import { fetchFlickrServer } from "@/lib/flickr";

export default async function Page(props: {
  searchParams: Promise<{ q?: string; tagmode?: "all" | "any" }>;
}) {
  const sp = await props.searchParams;

  const q = (sp.q || "nature").trim();
  const tagmode = sp.tagmode === "any" ? "any" : "all";

  try {
    const items = await fetchFlickrServer(q, tagmode);
    return <SearchClient initialQuery={q} initialTagmode={tagmode} initialItems={items} />;
  } catch (e: any) {
    return (
      <SearchClient
        initialQuery={q}
        initialTagmode={tagmode}
        initialItems={[]}
        serverError={e?.message || "Failed to load Flickr photos"}
      />
    );
  }
}