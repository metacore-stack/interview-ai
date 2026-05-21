// OpenAI helpers: cheap "is this a question?" classifier + streaming answer.
// Calls the public REST API directly from the browser — dev only.

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

const TRIGGER_SYSTEM_PROMPT = `You decide whether the last interviewer utterance ends a question or problem statement that warrants an answer from the candidate.

Return a single JSON object: {"answer": true} or {"answer": false}.

Return true ONLY when:
- the interviewer has finished asking a complete question, OR
- the interviewer has fully stated a coding/technical problem.

Return false when:
- the interviewer is mid-thought,
- it's small talk / greeting / acknowledgement,
- it's the candidate speaking,
- the transcript is too short to judge.

Reply with JSON only. No prose.`;

const ANSWER_SYSTEM_PROMPT = `You are a real-time interview copilot. The candidate is in a live interview right now.

You will be given:
1. A rolling transcript of the interviewer's recent words.
2. A rolling transcript of the candidate's recent words.

Produce a concise, structured answer the candidate can read aloud or paraphrase. Rules:
- Lead with the direct answer in one sentence.
- Then 3-5 bullet points of supporting detail.
- For coding questions, include a minimal code block (markdown fenced) with brief inline comments.
- No filler ("Great question…"). No meta ("As an AI…").
- Match the question's language.`;

export interface TriggerInput {
  apiKey: string;
  model: string;
  interviewerText: string;
}

export async function shouldAnswer(input: TriggerInput): Promise<boolean> {
  if (input.interviewerText.trim().length < 8) return false;

  const res = await fetch(OPENAI_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify({
      model: input.model,
      messages: [
        { role: "system", content: TRIGGER_SYSTEM_PROMPT },
        { role: "user", content: input.interviewerText },
      ],
      response_format: { type: "json_object" },
      temperature: 0,
      max_tokens: 20,
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenAI trigger failed: ${res.status} ${await res.text()}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? '{"answer":false}';
  try {
    const parsed = JSON.parse(content) as { answer?: boolean };
    return parsed.answer === true;
  } catch {
    return false;
  }
}

export interface AnswerInput {
  apiKey: string;
  model: string;
  interviewerText: string;
  candidateText: string;
  onChunk: (delta: string) => void;
  signal?: AbortSignal;
}

interface StreamChunk {
  choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
}

export async function streamAnswer(input: AnswerInput): Promise<void> {
  const userPrompt = [
    "INTERVIEWER (most recent ~30s):",
    input.interviewerText || "(none)",
    "",
    "CANDIDATE (most recent ~30s):",
    input.candidateText || "(none)",
  ].join("\n");

  const requestInit: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify({
      model: input.model,
      messages: [
        { role: "system", content: ANSWER_SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      stream: true,
      temperature: 0.4,
    }),
  };
  if (input.signal) {
    requestInit.signal = input.signal;
  }
  const res = await fetch(OPENAI_URL, requestInit);

  if (!res.ok || !res.body) {
    throw new Error(`OpenAI answer failed: ${res.status} ${await res.text()}`);
  }

  const reader = res.body.getReader();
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
        const chunk = JSON.parse(payload) as StreamChunk;
        const delta = chunk.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          input.onChunk(delta);
        }
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
