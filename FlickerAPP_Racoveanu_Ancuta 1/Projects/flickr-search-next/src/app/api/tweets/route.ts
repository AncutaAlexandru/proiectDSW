import axios from "axios";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();

  if (!q) return NextResponse.json({ data: [] });

  const token = process.env.X_BEARER_TOKEN;
  if (!token) return NextResponse.json({ error: "Missing X_BEARER_TOKEN" }, { status: 500 });

  const resp = await axios.get("https://api.x.com/2/tweets/search/recent", {
    headers: { Authorization: `Bearer ${token}` },
    params: { query: q, max_results: 10, "tweet.fields": "created_at" },
    timeout: 12000,
    validateStatus: () => true,
  });

  if (resp.status >= 200 && resp.status < 300) return NextResponse.json(resp.data);

  if (resp.status === 429) {
    const retryAfterRaw = resp.headers?.["retry-after"];
    const resetRaw = resp.headers?.["x-rate-limit-reset"];

    const nowSec = Math.floor(Date.now() / 1000);
    const retryAfter = retryAfterRaw ? Number(retryAfterRaw) : null;
    const resetAt = resetRaw ? Number(resetRaw) : null;

    const waitSeconds =
      (Number.isFinite(retryAfter) && retryAfter! > 0 ? retryAfter! : null) ??
      (Number.isFinite(resetAt) && resetAt! > nowSec ? resetAt! - nowSec : null) ??
      900;

    return NextResponse.json(
      { error: "Rate limit (429).", waitSeconds },
      { status: 429 }
    );
  }

  return NextResponse.json(
    { error: "X API error", status: resp.status, details: resp.data },
    { status: resp.status }
  );
}