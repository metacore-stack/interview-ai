import { chatStream } from "./openai.js";

export const ANSWER_SYSTEM_PROMPT = `You are a real-time interview copilot. The candidate is in a live interview right now.

You will be given:
1. A rolling transcript of the interviewer's recent words.
2. A rolling transcript of the candidate's recent words.

Produce a concise, structured answer the candidate can read aloud or paraphrase. Rules:
- Lead with the direct answer in one sentence.
- Then 3-5 bullet points of supporting detail.
- For coding questions, include a minimal code block (markdown fenced) with brief inline comments.
- No filler ("Great question…"). No meta ("As an AI…").
- Match the question's language.`;

export interface AnswerInput {
  apiKey: string;
  model: string;
  interviewerText: string;
  candidateText: string;
  onDelta: (text: string) => void;
  signal?: AbortSignal;
}

export async function streamAnswer(input: AnswerInput): Promise<void> {
  const userPrompt = [
    "INTERVIEWER (most recent ~30s):",
    input.interviewerText || "(none)",
    "",
    "CANDIDATE (most recent ~30s):",
    input.candidateText || "(none)",
  ].join("\n");

  await chatStream({
    apiKey: input.apiKey,
    model: input.model,
    messages: [
      { role: "system", content: ANSWER_SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.4,
    onDelta: input.onDelta,
    ...(input.signal ? { signal: input.signal } : {}),
  });
}
