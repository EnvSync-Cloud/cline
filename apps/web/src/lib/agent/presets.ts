export const AGENT_PRESETS = ["openai", "xai", "anthropic", "ollama", "custom"] as const;

export type AgentPreset = (typeof AGENT_PRESETS)[number];

export type AgentToolMode = "tools" | "context";

export type AgentProviderPublic = {
  preset: AgentPreset | null;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  apiKeyLast4: string | null;
  toolMode: AgentToolMode;
  configured: boolean;
  suggestions: string[];
  updatedAt: string | null;
};

export const EMPTY_AGENT_PROVIDER: AgentProviderPublic = {
  preset: null,
  baseUrl: "",
  model: "",
  hasKey: false,
  apiKeyLast4: null,
  toolMode: "tools",
  configured: false,
  suggestions: [],
  updatedAt: null,
};

type PresetInfo = { label: string; baseUrl: string; models: string[] };

export const AGENT_PRESET_INFO: Record<AgentPreset, PresetInfo> = {
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", models: ["gpt-4o", "gpt-4o-mini", "gpt-4.1-mini", "o4-mini"] },
  xai: { label: "xAI / Grok", baseUrl: "https://api.x.ai/v1", models: ["grok-3", "grok-3-mini", "grok-2-latest"] },
  anthropic: { label: "Anthropic", baseUrl: "https://api.anthropic.com/v1", models: ["claude-sonnet-4-5", "claude-3-5-haiku-latest", "claude-3-7-sonnet-latest"] },
  ollama: { label: "Ollama / Local", baseUrl: "http://localhost:11434/v1", models: ["llama3.1", "qwen2.5", "mistral"] },
  custom: { label: "Custom OpenAI-compatible", baseUrl: "", models: [] },
};

export function presetSuggestions(preset: AgentPreset | null, extra: string[] = []): string[] {
  const base = preset ? AGENT_PRESET_INFO[preset].models : [];
  return [...new Set([...extra, ...base].map((item) => item.trim()).filter(Boolean))].slice(0, 40);
}

export function usesAnthropicApi(preset: AgentPreset, baseUrl: string): boolean {
  return preset === "anthropic" || baseUrl.includes("api.anthropic.com");
}
