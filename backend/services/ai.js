const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const requestTimeoutMs = 45000;

export function getAIProvider() {
  const selected = process.env.AI_PROVIDER?.trim().toLowerCase() || "gemini";
  if (selected !== "gemini" && selected !== "openai") {
    throw new Error("AI_PROVIDER must be either gemini or openai.");
  }
  if (selected === "gemini") return process.env.GEMINI_API_KEY?.trim() ? "gemini" : null;
  return process.env.OPENAI_API_KEY?.trim() ? "openai" : null;
}

export const isAIConfigured = () => Boolean(getAIProvider());

export function getAIModel(provider = getAIProvider()) {
  if (provider === "gemini") return process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  if (provider === "openai") return process.env.OPENAI_MODEL || "gpt-4o-mini";
  return null;
}

async function postJson(provider, url, headers, body, operation) {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(requestTimeoutMs)
    });
  } catch (cause) {
    const error = new Error(cause.name === "TimeoutError"
      ? `${provider} ${operation} request timed out. Please try again.`
      : `Could not reach ${provider}. Check the server's network connection and try again.`);
    error.status = 502;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(`${provider} ${operation} request failed with status ${response.status}. Check the configured key, model access, and account quota.`);
    error.status = 502;
    error.upstreamStatus = response.status;
    throw error;
  }

  try {
    return await response.json();
  } catch {
    const error = new Error(`${provider} returned an invalid ${operation} response.`);
    error.status = 502;
    throw error;
  }
}

function parseStructuredResponse(content, provider) {
  try {
    return JSON.parse(content);
  } catch {
    const error = new Error(`${provider} returned an invalid structured response. Please try again.`);
    error.status = 502;
    throw error;
  }
}

async function generateOpenAIResponse({ system, messages, json }) {
  const data = await postJson("OpenAI", "https://api.openai.com/v1/chat/completions", {
    Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
  }, {
    model: getAIModel("openai"),
    messages: [{ role: "system", content: system }, ...messages],
    ...(json && { response_format: { type: "json_object" } }),
    temperature: 0.4
  }, "chat");
  const content = data.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    const error = new Error("OpenAI returned an empty response. Please try again.");
    error.status = 502;
    throw error;
  }
  return json ? parseStructuredResponse(content, "OpenAI") : content;
}

async function generateGeminiResponse({ system, messages, json }) {
  const model = getAIModel("gemini");
  const data = await postJson("Gemini", `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
    "x-goog-api-key": process.env.GEMINI_API_KEY
  }, {
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map(({ role, content }) => ({
      role: role === "assistant" ? "model" : "user",
      parts: [{ text: content }]
    })),
    generationConfig: {
      temperature: 0.4,
      ...(json && { responseMimeType: "application/json" })
    }
  }, "chat");
  const content = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text)
    .filter((text) => typeof text === "string")
    .join("");
  if (!content) {
    const error = new Error("Gemini returned an empty response. Please try again.");
    error.status = 502;
    throw error;
  }
  return json ? parseStructuredResponse(content, "Gemini") : content;
}

export async function generateAIResponse({ system, messages, json = false }) {
  const provider = getAIProvider();
  if (!provider) return null;
  if (provider === "gemini") return generateGeminiResponse({ system, messages, json });
  return generateOpenAIResponse({ system, messages, json });
}

async function generateOpenAIEmbeddings(texts) {
  const data = await postJson("OpenAI", "https://api.openai.com/v1/embeddings", {
    Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
  }, {
    model: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
    input: texts
  }, "embedding");
  const sorted = data.data?.sort((left, right) => left.index - right.index);
  if (!Array.isArray(sorted) || sorted.length !== texts.length || sorted.some((item) => !Array.isArray(item.embedding))) {
    const error = new Error("OpenAI returned an invalid embedding response.");
    error.status = 502;
    throw error;
  }
  return sorted.map((item) => item.embedding);
}

async function generateGeminiEmbeddings(texts) {
  const model = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
  const data = await postJson("Gemini", `${GEMINI_API_BASE}/${encodeURIComponent(model)}:batchEmbedContents`, {
    "x-goog-api-key": process.env.GEMINI_API_KEY
  }, {
    requests: texts.map((text) => ({
      model: `models/${model}`,
      content: { parts: [{ text }] },
      taskType: "SEMANTIC_SIMILARITY"
    }))
  }, "embedding");
  const embeddings = data.embeddings?.map((item) => item.values);
  if (!Array.isArray(embeddings) || embeddings.length !== texts.length || embeddings.some((item) => !Array.isArray(item))) {
    const error = new Error("Gemini returned an invalid embedding response.");
    error.status = 502;
    throw error;
  }
  return embeddings;
}

export async function generateEmbeddings(texts) {
  const provider = getAIProvider();
  if (!provider) return null;
  if (!texts.length) return [];
  return provider === "gemini" ? generateGeminiEmbeddings(texts) : generateOpenAIEmbeddings(texts);
}

export function clampScore(value) {
  const score = Number(value);
  return Number.isFinite(score) ? Math.min(100, Math.max(0, Math.round(score))) : 0;
}
