const MODEL_NAMES = {
  "openai/gpt-6-astra": "GPT-6 Astra",
  "anthropic/claude-fable-5.1": "Claude Fable 5.1",
  "google/gemini-3.1-pro-preview": "Gemini 3.1 Pro",
  "x-ai/grok-4.7": "Grok 4.7",
  "deepseek/deepseek-v4-pro-0813": "DeepSeek V4 Pro",
  "qwen/qwen3.8-max-prime": "Qwen 3.8 Max Prime",
  "meta-llama/llama-4-maverick": "Llama 4 Maverick",
  "baseline:greedy": "Greedy baseline",
  "baseline:random": "Random baseline",
  greedy: "Greedy baseline",
  random: "Random baseline",
};

export function modelName(id) {
  return MODEL_NAMES[id] ?? id.replace(/^.*\//, "").replace(/-/g, " ");
}
