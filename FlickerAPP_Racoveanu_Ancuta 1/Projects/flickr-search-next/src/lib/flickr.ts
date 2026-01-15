export type FlickrItem = {
  title: string;
  link: string;
  media: { m: string };
  author: string;
  tags: string;
  published: string;
};

export async function fetchFlickrServer(tags: string, tagmode: "all" | "any") {
  const base = "https://www.flickr.com/services/feeds/photos_public.gne";
  const params = new URLSearchParams({
    format: "json",
    nojsoncallback: "1",
    tags,
    tagmode,
  });

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 8000);

  const res = await fetch(`${base}?${params.toString()}`, {
    signal: controller.signal,
    next: { revalidate: 60 },
  });

  clearTimeout(t);

  if (!res.ok) throw new Error(`Flickr HTTP ${res.status}`);

  const data = await res.json();
  return (data.items || []) as FlickrItem[];
}