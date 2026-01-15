function jsonp(urlTemplate, { timeoutMs = 12000, signal } = {}) {
  return new Promise((resolve, reject) => {
    const cbName = "__flickr_cb_" + Math.random().toString(36).slice(2);

    const script = document.createElement("script");
    let done = false;

    function cleanup() {
      if (done) return;
      done = true;
      try { delete window[cbName]; } catch {}
      if (script.parentNode) script.parentNode.removeChild(script);
    }

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("JSONP_TIMEOUT"));
    }, timeoutMs);

    window[cbName] = (data) => {
      clearTimeout(timer);
      cleanup();
      resolve(data);
    };

    script.src = urlTemplate.replace("CALLBACK_NAME", cbName);
    script.onerror = () => {
      clearTimeout(timer);
      cleanup();
      reject(new Error("JSONP_LOAD_ERROR"));
    };

    if (signal) {
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          cleanup();
          reject(new DOMException("Aborted", "AbortError"));
        },
        { once: true }
      );
    }

    document.body.appendChild(script);
  });
}

export function buildFlickrJsonpUrl({ tags, tagmode = "all" }) {
  const base = "https://www.flickr.com/services/feeds/photos_public.gne";
  const params = new URLSearchParams({
    format: "json",
    tags: tags || "",
    tagmode,
    jsoncallback: "CALLBACK_NAME",
  });
  return `${base}?${params.toString()}`;
}

export async function fetchFlickrPhotos({ tags, tagmode, signal }) {
  const url = buildFlickrJsonpUrl({ tags, tagmode });
  const data = await jsonp(url, { signal });
  return data.items || [];
}