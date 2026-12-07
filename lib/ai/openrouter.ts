export async function getAiInsights(scanResults: unknown) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return "API Key not configured in .env.local";
  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.0-flash-lite-preview-02-05:free",
        messages: [
          { role: "system", content: "You are an expert web auditor. Give quick actionable recommendations." },
          { role: "user", content: `Audit findings:\n${JSON.stringify(scanResults, null, 2)}` }
        ]
      })
    });
    const data = await response.json();
    return data.choices?.[0]?.message?.content || "No insights available.";
  } catch {
    return "Failed to fetch AI insights.";
  }
}