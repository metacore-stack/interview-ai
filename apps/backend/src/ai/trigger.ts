import { chatComplete } from "./openai.js";

export const TRIGGER_SYSTEM_PROMPT = `You decide whether the last interviewer utterance ends a question or problem statement that warrants an answer from the candidate.

Return a single JSON object: {"answer": true} or {"answer": false}.

Return true ONLY when:
- the interviewer has finished asking a complete question, OR
- the interviewer has fully stated a coding/technical problem.

Return false when:
- the interviewer is mid-thought,
- it's small talk / greeting / acknowledgement,
- the transcript is too short to judge.

Reply with JSON only. No prose.`;

export interface TriggerInput {
  apiKey: string;
  model: string;
  interviewerText: string;
  signal?: AbortSignal;
}

export async function shouldAnswer(input: TriggerInput): Promise<boolean> {
  if (input.interviewerText.trim().length < 8) return false;
  const text = await chatComplete({
    apiKey: input.apiKey,
    model: input.model,
    messages: [
      { role: "system", content: TRIGGER_SYSTEM_PROMPT },
      { role: "user", content: input.interviewerText },
    ],
    responseFormat: "json_object",
    temperature: 0,
    maxTokens: 20,
    ...(input.signal ? { signal: input.signal } : {}),
  });
  try {
    const parsed = JSON.parse(text || "{}") as { answer?: boolean };
    return parsed.answer === true;
  } catch {
    return false;
  }
}
