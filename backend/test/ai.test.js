import test from "node:test";
import assert from "node:assert/strict";
import { generateAIResponse, generateEmbeddings, getAIProvider } from "../services/ai.js";

const envKeys = ["AI_PROVIDER", "GEMINI_API_KEY", "GEMINI_MODEL", "GEMINI_EMBEDDING_MODEL", "OPENAI_API_KEY", "OPENAI_MODEL"];
async function withAIConfig(values, callback) {
  const previous = new Map(envKeys.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  for (const key of envKeys) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  try {
    await callback();
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json" }
});

test("Gemini text generation maps chat history and sends the key in a header", async () => {
  await withAIConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "test-gemini-key", GEMINI_MODEL: "test-model" }, async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return jsonResponse({ candidates: [{ content: { parts: [{ text: "Gemini reply" }] } }] });
    };

    const reply = await generateAIResponse({
      system: "Follow system rules",
      messages: [
        { role: "user", content: "Hello" },
        { role: "assistant", content: "Hi" }
      ]
    });

    assert.equal(reply, "Gemini reply");
    assert.equal(request.url, "https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent");
    assert.equal(request.options.headers["x-goog-api-key"], "test-gemini-key");
    assert.equal(request.body.systemInstruction.parts[0].text, "Follow system rules");
    assert.deepEqual(request.body.contents.map((item) => item.role), ["user", "model"]);
  });
});

test("Gemini is preferred when both providers are configured without an explicit selection", async () => {
  await withAIConfig({ GEMINI_API_KEY: "test-gemini-key", OPENAI_API_KEY: "test-openai-key" }, async () => {
    assert.equal(getAIProvider(), "gemini");
  });
});

test("the default provider does not silently use OpenAI when Gemini has no key", async () => {
  await withAIConfig({ OPENAI_API_KEY: "test-openai-key" }, async () => {
    assert.equal(getAIProvider(), null);
  });
});

test("Gemini structured responses and semantic embeddings use their supported formats", async () => {
  await withAIConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "test-gemini-key" }, async () => {
    const requests = [];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      requests.push({ url, body });
      if (url.includes(":batchEmbedContents")) {
        return jsonResponse({ embeddings: [{ values: [0.1, 0.2] }, { values: [0.3, 0.4] }] });
      }
      return jsonResponse({ candidates: [{ content: { parts: [{ text: '{"valid":true}' }] } }] });
    };

    assert.deepEqual(await generateAIResponse({
      system: "Return JSON",
      messages: [{ role: "user", content: "JSON please" }],
      json: true
    }), { valid: true });
    assert.deepEqual(await generateEmbeddings(["resume", "job"]), [[0.1, 0.2], [0.3, 0.4]]);
    assert.equal(requests[0].body.generationConfig.responseMimeType, "application/json");
    assert.equal(requests[1].body.requests[0].taskType, "SEMANTIC_SIMILARITY");
    assert.equal(requests[1].body.requests.length, 2);
  });
});

test("selected-provider errors retain the upstream status for rate-limit fallback", async () => {
  await withAIConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "test-gemini-key" }, async () => {
    globalThis.fetch = async () => jsonResponse({ error: { message: "rate limited" } }, 429);

    await assert.rejects(
      generateAIResponse({ system: "test", messages: [{ role: "user", content: "hello" }] }),
      (error) => {
        assert.equal(error.status, 502);
        assert.equal(error.upstreamStatus, 429);
        assert.match(error.message, /Gemini chat request failed with status 429/);
        return true;
      }
    );
  });
});

test("OpenAI remains selectable as a compatibility provider", async () => {
  await withAIConfig({ AI_PROVIDER: "openai", OPENAI_API_KEY: "test-openai-key" }, async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return jsonResponse({ choices: [{ message: { content: "OpenAI reply" } }] });
    };

    assert.equal(await generateAIResponse({
      system: "test",
      messages: [{ role: "user", content: "hello" }]
    }), "OpenAI reply");
    assert.equal(request.options.headers.Authorization, "Bearer test-openai-key");
  });
});
