// Reads Vite env vars and fails loudly if required ones are missing.
// All keys here are exposed to the browser — dev-only.

interface PocEnv {
  deepgramApiKey: string;
  openaiApiKey: string;
  triggerModel: string;
  answerModel: string;
}

function required(name: string, value: string | undefined): string {
  if (!value || value.trim() === "" || value.startsWith("dg_xxx") || value.startsWith("sk_xxx")) {
    throw new Error(
      `Missing env var ${name}. Copy apps/poc/.env.example to .env.local and paste your real key.`,
    );
  }
  return value;
}

export function loadEnv(): PocEnv {
  return {
    deepgramApiKey: required("VITE_DEEPGRAM_API_KEY", import.meta.env.VITE_DEEPGRAM_API_KEY),
    openaiApiKey: required("VITE_OPENAI_API_KEY", import.meta.env.VITE_OPENAI_API_KEY),
    triggerModel: import.meta.env.VITE_OPENAI_TRIGGER_MODEL ?? "gpt-4o-mini",
    answerModel: import.meta.env.VITE_OPENAI_ANSWER_MODEL ?? "gpt-4.1",
  };
}
