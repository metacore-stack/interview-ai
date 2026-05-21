// OpenAI client wrappers — kept thin so swapping in Anthropic later is a
// one-file change. Uses native fetch (Node 22+).

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  responseFormat?: "text" | "json_object";
  signal?: AbortSignal;
}

interface ChoiceMessage {
  message?: { content?: string };
}

interface NonStreamingResponse {
  choices?: ChoiceMessage[];
}

interface StreamChunk {
  choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
}

export async function chatComplete(req: ChatRequest): Promise<string> {
  const body: Record<string, unknown> = {
    model: req.model,
    messages: req.messages,
    temperature: req.temperature ?? 0,
    max_tokens: req.maxTokens ?? 256,
  };
  if (req.responseFormat === "json_object") {
    body.response_format = { type: "json_object" };
  }

  const init: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${req.apiKey}`,
    },
    body: JSON.stringify(body),
  };
  if (req.signal) init.signal = req.signal;

  const res = await fetch(OPENAI_URL, init);
  if (!res.ok) {
    throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as NonStreamingResponse;
  return data.choices?.[0]?.message?.content ?? "";
}

export interface StreamChatRequest extends ChatRequest {
  onDelta: (text: string) => void;
}

export async function chatStream(req: StreamChatRequest): Promise<void> {
  const body: Record<string, unknown> = {
    model: req.model,
    messages: req.messages,
    temperature: req.temperature ?? 0.4,
    stream: true,
  };
  if (req.maxTokens !== undefined) body.max_tokens = req.maxTokens;

  const init: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${req.apiKey}`,
    },
    body: JSON.stringify(body),
  };
  if (req.signal) init.signal = req.signal;

  const res = await fetch(OPENAI_URL, init);
  if (!res.ok || !res.body) {
    throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  }
  await consumeSseStream(res.body, (chunk) => {
    const delta = chunk.choices?.[0]?.delta?.content;
    if (typeof delta === "string" && delta.length > 0) {
      req.onDelta(delta);
    }
  });
}

export async function consumeSseStream(
  body: ReadableStream<Uint8Array>,
  onChunk: (chunk: StreamChunk) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let pending = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "" || payload === "[DONE]") continue;
      try {
        onChunk(JSON.parse(payload) as StreamChunk);
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
