const API = "https://generativelanguage.googleapis.com/v1beta/models/";

async function gemini(model, method, body, tries = 3) {
  const res = await fetch(`${API}${model}:${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify(body),
  });
  if ((res.status === 503 || res.status === 429) && tries > 1) {
    await new Promise((r) => setTimeout(r, 2000));
    return gemini(model, method, body, tries - 1);
  }
  if (!res.ok) throw new Error(`Gemini error ${res.status}: ${(await res.text()).slice(0, 400)}`);
  return res.json();
}

export default async (req) => {
  try {
    const { texts, prompt } = await req.json();
    if (texts) {
      const model = "gemini-embedding-2";
      const data = await gemini(model, "batchEmbedContents", {
        requests: texts.map((text) => ({ model: `models/${model}`, content: { parts: [{ text }] } })),
      });
      return Response.json({ vectors: data.embeddings.map((e) => e.values) });
    }
    const data = await gemini("gemini-flash-lite-latest", "generateContent", {
      contents: [{ parts: [{ text: prompt }] }],
    });
    return Response.json({ answer: data.candidates[0].content.parts.map((p) => p.text || "").join("") });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
};

export const config = { path: "/api/ai" };