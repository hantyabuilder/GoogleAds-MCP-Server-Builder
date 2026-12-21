export type SdkLanguage = 'python' | 'typescript';

export type TransportMode = 'stdio' | 'http';

export type LlmProvider = 'gemini' | 'local';

export interface LocalEndpointConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

export interface ProjectConfig {
  sdk: SdkLanguage;
  transport: TransportMode;
  mccSupport: boolean;
  autoConvertMicros: boolean;
  readOnlyMode: boolean;
  currencyCode: 'IDR' | 'USD';
  projectName: string;
  customTools: CustomToolSummary[];
}

export interface CustomToolSummary {
  name: string;
  description: string;
  parameters: string[];
  isMutation: boolean;
}

export interface GeneratedFile {
  path: string;
  language: 'python' | 'typescript' | 'json' | 'yaml' | 'markdown' | 'env' | 'text';
  content: string;
  description: string;
}

export interface ToolCallCardData {
  toolName: string;
  description: string;
  arguments: Record<string, unknown>;
  gaqlQuery?: string;
  isMutation?: boolean;
  simulatedResponse: {
    summary: string;
    microsNote?: string;
    rows?: Array<Record<string, string | number>>;
    jsonPayload: Record<string, unknown>;
  };
}

export interface CodeUpdateSummary {
  updatedPaths: string[];
  addedToolName?: string;
  summary: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  provider?: LlmProvider;
  mode?: 'chat' | 'code_update' | 'audit';
  toolCalls?: ToolCallCardData[];
  codeUpdate?: CodeUpdateSummary;
  error?: string;
}

export interface ChatApiRequest {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  config: ProjectConfig;
  files: GeneratedFile[];
}

export interface ChatApiResponse {
  reply: string;
  mode: 'chat' | 'code_update' | 'audit';
  toolCalls?: ToolCallCardData[];
  updatedFiles?: GeneratedFile[];
  codeUpdateSummary?: CodeUpdateSummary;
  addedCustomTool?: CustomToolSummary;
}
