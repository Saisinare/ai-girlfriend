// One function that talks to the model. By default that is Workers AI. If LLM_URL is set, it is any
// OpenAI-compatible server instead, such as local Ollama.

export async function generate(env, messages, { maxTokens = 200, temperature = 0.9 } = {}) {
  const body = { messages, max_tokens: maxTokens, temperature };
  // These models "think" first by default, which is slow and can use up the whole token limit.
  if (/gemma-4|qwen3/.test(env.MODEL)) body.chat_template_kwargs = { enable_thinking: false };

  let result;
  if (env.LLM_URL) {
    const response = await fetch(`${env.LLM_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: env.MODEL, reasoning_effort: "none", ...body }),
    });
    if (!response.ok) throw new Error(`LLM server returned ${response.status}: ${await response.text()}`);
    result = await response.json();
  } else {
    result = await env.AI.run(env.MODEL, body);
  }

  // Workers AI models answer in one of two shapes, depending on the model.
  const raw = result.choices?.[0]?.message?.content ?? result.response ?? "";
  const text = String(raw).replace(/<think>[\s\S]*?(?:<\/think>|$)/g, "").trim();
  if (!text) throw new Error("The model returned an empty reply");
  return text;
}
