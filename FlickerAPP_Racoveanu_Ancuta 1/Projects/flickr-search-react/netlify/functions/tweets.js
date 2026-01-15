const axios = require("axios");

exports.handler = async (event) => {
  const q = (event.queryStringParameters?.q || "").trim();
  if (!q) return { statusCode: 200, body: JSON.stringify({ data: [] }) };

  const token = process.env.X_BEARER_TOKEN;
  if (!token) {
    return { statusCode: 500, body: JSON.stringify({ error: "Missing X_BEARER_TOKEN" }) };
  }

  try {
    const resp = await axios.get("https://api.x.com/2/tweets/search/recent", {
      headers: { Authorization: `Bearer ${token}` },
      params: {
        query: q,
        max_results: 10,
        "tweet.fields": "created_at",
      },
      timeout: 12000,
    });

    return { statusCode: 200, body: JSON.stringify(resp.data) };
  } catch (err) {
    const status = err?.response?.status || 500;
    const msg =
      err?.response?.data?.title ||
      err?.response?.data?.detail ||
      "X API request failed";
    return { statusCode: status, body: JSON.stringify({ error: msg }) };
  }
};