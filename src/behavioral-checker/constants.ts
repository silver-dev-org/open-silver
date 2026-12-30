export const NAME = "Behavioral Checker";
export const GITHUB_URL = "https://github.com/silver-dev-org/open-silver";
export const TRANSCRIPTION_MODEL = "openai/whisper-1";
export const CONSULT_MODEL = "openai/gpt-4o";
export const MODEL_TIMEOUT_MS = 30_000;
export const MODEL_MAX_RETRIES = 1;
export const RESULTS = ["Strong no", "No", "Yes", "Strong yes"] as const;
export const MAX_QUESTION_LENGTH = 500;
