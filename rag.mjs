// Run: GEMINI_API_KEY=yourkey node rag.mjs "your question"   (Node 18+, needs notes.txt)
import fs from "node:fs";

async function gemini(model, method, body, tries = 5) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify(body),
    }
  );
  if ((res.status === 503 || res.status === 429) && tries > 1) {
    console.log("Gemini is busy, retrying...");
    await new Promise((r) => setTimeout(r, (6 - tries) * 3000));
    return gemini(model, method, body, tries - 1);
  }
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

const embed = async (text) =>
  (await gemini("gemini-embedding-2", "embedContent", { content: { parts: [{ text }] } }))
    .embedding.values;

// cosine similarity: how close two meanings are
function similarity(a, b) {
  let dot = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    x += a[i] ** 2;
    y += b[i] ** 2;
  }
  return dot / Math.sqrt(x * y);
}

// 1. split the notes into overlapping chunks
const text = fs.readFileSync("notes.txt", "utf8");
const chunks = [];
for (let i = 0; i < text.length; i += 800) chunks.push(text.slice(i, i + 1000));

// 2. embed every chunk once, then reuse (delete index.json if notes change)
let index;
if (fs.existsSync("index.json")) {
  index = JSON.parse(fs.readFileSync("index.json", "utf8"));
} else {
  index = [];
  for (const chunk of chunks) index.push({ chunk, vector: await embed(chunk) });
  fs.writeFileSync("index.json", JSON.stringify(index));
}

// 3. find the 4 chunks closest to the question
const question = process.argv[2] || "What is this document about?";
const q = await embed(question);
const context = index
  .map((d) => ({ ...d, score: similarity(q, d.vector) }))
  .sort((a, b) => b.score - a.score)
  .slice(0, 4)
  .map((d) => d.chunk)
  .join("\n---\n");

// 4. let the LLM answer using only those chunks
const prompt = `Answer using only the context. If it isn't there, say you don't know.\n\nContext:\n${context}\n\nQuestion: ${question}`;
const reply = await gemini("gemini-flash-latest", "generateContent", {
  contents: [{ parts: [{ text: prompt }] }],
});
console.log(reply.candidates[0].content.parts.map((p) => p.text).join(""));