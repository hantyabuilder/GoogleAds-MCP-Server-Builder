import { useCallback, useEffect, useState } from 'react';
import { SlidersHorizontal, MessageSquare, FolderCode, Settings2 } from 'lucide-react';
import type {
  ChatApiRequest,
  ChatApiResponse,
  ChatMessage,
  GeneratedFile,
  LlmProvider,
  LocalEndpointConfig,
  ProjectConfig,
} from './types.ts';
import { generateDefaultProjectFiles } from './lib/mcpTemplates.ts';
import { callLocalOpenAiEndpoint } from './lib/localLlmClient.ts';
import { ConfigSidebar } from './components/ConfigSidebar.tsx';
import { ChatWorkspace } from './components/ChatWorkspace.tsx';
import { FileExplorerPanel } from './components/FileExplorerPanel.tsx';
import { LocalLlmModal } from './components/LocalLlmModal.tsx';

const STORAGE_KEY_CONFIG = 'gads_mcp_config_v1';
const STORAGE_KEY_PROVIDER = 'gads_mcp_provider_v1';
const STORAGE_KEY_LOCAL = 'gads_mcp_local_endpoint_v1';

const DEFAULT_CONFIG: ProjectConfig = {
  sdk: 'python',
  transport: 'stdio',
  mccSupport: true,
  autoConvertMicros: true,
  readOnlyMode: false,
  currencyCode: 'IDR',
  projectName: 'google-ads-mcp-server',
  customTools: [],
};

const DEFAULT_LOCAL_ENDPOINT: LocalEndpointConfig = {
  baseUrl: 'http://localhost:11434/v1',
  model: 'qwen2.5-coder:14b',
};

function formatTimeNow(): string {
  return new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function loadStoredConfig(): ProjectConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CONFIG);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<ProjectConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      customTools: Array.isArray(parsed.customTools) ? parsed.customTools : [],
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadStoredProvider(): LlmProvider {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROVIDER);
    return raw === 'local' ? 'local' : 'gemini';
  } catch {
    return 'gemini';
  }
}

function loadStoredLocalConfig(): LocalEndpointConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LOCAL);
    if (!raw) return DEFAULT_LOCAL_ENDPOINT;
    const parsed = JSON.parse(raw) as Partial<LocalEndpointConfig>;
    return {
      baseUrl: parsed.baseUrl || DEFAULT_LOCAL_ENDPOINT.baseUrl,
      model: parsed.model || DEFAULT_LOCAL_ENDPOINT.model,
    };
  } catch {
    return DEFAULT_LOCAL_ENDPOINT;
  }
}

type MobilePane = 'config' | 'chat' | 'files';

export default function App() {
  const [config, setConfig] = useState<ProjectConfig>(() => loadStoredConfig());
  const [files, setFiles] = useState<GeneratedFile[]>(() =>
    generateDefaultProjectFiles(loadStoredConfig())
  );
  const [selectedPath, setSelectedPath] = useState<string>(() => {
    const initial = loadStoredConfig();
    return initial.sdk === 'python' ? 'google_ads_mcp.py' : 'src/index.ts';
  });
  const [recentlyUpdatedPaths, setRecentlyUpdatedPaths] = useState<string[]>([]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationNote, setGenerationNote] = useState<string | null>(null);

  const [provider, setProvider] = useState<LlmProvider>(() => loadStoredProvider());
  const [localConfig, setLocalConfig] = useState<LocalEndpointConfig>(() =>
    loadStoredLocalConfig()
  );
  const [isLlmModalOpen, setIsLlmModalOpen] = useState(false);

  const [mobilePane, setMobilePane] = useState<MobilePane>('chat');
  const [showLeftPane, setShowLeftPane] = useState(true);
  const [showRightPane, setShowRightPane] = useState(true);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PROVIDER, provider);
      localStorage.setItem(
        STORAGE_KEY_LOCAL,
        JSON.stringify({
          baseUrl: localConfig.baseUrl,
          model: localConfig.model,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [provider, localConfig]);

  const handleConfigChange = useCallback(
    (next: ProjectConfig) => {
      const sdkChanged = next.sdk !== config.sdk;
      setConfig(next);
      const regenerated = generateDefaultProjectFiles(next);
      setFiles(regenerated);
      setRecentlyUpdatedPaths([]);
      setGenerationNote('Template diperbarui otomatis. Klik Generate untuk penyempurnaan AI.');
      if (sdkChanged || !regenerated.some((f) => f.path === selectedPath)) {
        setSelectedPath(next.sdk === 'python' ? 'google_ads_mcp.py' : 'src/index.ts');
      }
    },
    [config.sdk, selectedPath]
  );

  const handleResetTemplate = useCallback(() => {
    const cleanConfig = { ...config, customTools: [] };
    setConfig(cleanConfig);
    const nextFiles = generateDefaultProjectFiles(cleanConfig);
    setFiles(nextFiles);
    setSelectedPath(cleanConfig.sdk === 'python' ? 'google_ads_mcp.py' : 'src/index.ts');
    setRecentlyUpdatedPaths([]);
    setGenerationNote('Kembali ke template standar lengkap (6 MCP tools).');
  }, [config]);

  const handleGenerateWithAi = useCallback(async () => {
    setIsGenerating(true);
    setGenerationNote(null);
    try {
      if (provider === 'local') {
        const localResponse = await callLocalOpenAiEndpoint(localConfig, {
          message:
            'Perbarui file kode utama proyek ini agar sepenuhnya sesuai dengan konfigurasi aktif, lengkap tanpa placeholder, dan pertahankan 6 tool wajib beserta validasi GAQL SELECT-only dan RSA PAUSED.',
          history: [],
          config,
          files,
        });
        if (localResponse.updatedFiles && localResponse.updatedFiles.length > 0) {
          setFiles(localResponse.updatedFiles);
          setRecentlyUpdatedPaths(
            localResponse.codeUpdateSummary?.updatedPaths || []
          );
          setGenerationNote(
            localResponse.codeUpdateSummary?.summary ||
              `Kode diperbarui melalui Endpoint Lokal (${localConfig.model}).`
          );
          setMobilePane('files');
        } else {
          setGenerationNote('Model lokal merespons tanpa perubahan file baru.');
        }
        return;
      }

      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          existingFiles: files,
        }),
      });

      const data = (await res.json()) as {
        summary?: string;
        files?: GeneratedFile[];
        error?: string;
      };

      if (!res.ok || !data.files) {
        throw new Error(data.error || `Permintaan gagal (${res.status})`);
      }

      setFiles(data.files);
      setRecentlyUpdatedPaths(data.files.map((f) => f.path));
      const entryPath = config.sdk === 'python' ? 'google_ads_mcp.py' : 'src/index.ts';
      if (data.files.some((f) => f.path === entryPath)) {
        setSelectedPath(entryPath);
      } else {
        setSelectedPath(data.files[0].path);
      }
      setGenerationNote(data.summary || 'Kode MCP berhasil diperbarui dengan Gemini API.');
      setShowRightPane(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memperbarui kode.';
      setGenerationNote(null);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: '',
          error: msg,
          timestamp: formatTimeNow(),
          provider,
        },
      ]);
      setMobilePane('chat');
    } finally {
      setIsGenerating(false);
    }
  }, [config, files, localConfig, provider]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
        timestamp: formatTimeNow(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsChatLoading(true);
      setMobilePane('chat');

      const historyPayload = messages
        .filter((m) => !m.error)
        .slice(-8)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const requestBody: ChatApiRequest = {
        message: text,
        history: historyPayload,
        config,
        files,
      };

      try {
        let data: ChatApiResponse;

        if (provider === 'local') {
          data = await callLocalOpenAiEndpoint(localConfig, requestBody);
        } else {
          const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody),
          });
          const json = (await res.json()) as ChatApiResponse & { error?: string };
          if (!res.ok) {
            throw new Error(json.error || `Gagal menghubungi server (${res.status})`);
          }
          data = json;
        }

        if (data.updatedFiles && data.updatedFiles.length > 0) {
          setFiles(data.updatedFiles);
          const updatedPaths = data.codeUpdateSummary?.updatedPaths || [];
          setRecentlyUpdatedPaths(updatedPaths);
          if (updatedPaths[0]) {
            setSelectedPath(updatedPaths[0]);
          }
          setShowRightPane(true);
        }

        if (data.addedCustomTool) {
          setConfig((prev) => {
            if (prev.customTools.some((t) => t.name === data.addedCustomTool!.name)) {
              return prev;
            }
            return {
              ...prev,
              customTools: [...prev.customTools, data.addedCustomTool!],
            };
          });
        }

        const assistantMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.reply,
          mode: data.mode,
          toolCalls: data.toolCalls,
          codeUpdate: data.codeUpdateSummary,
          timestamp: formatTimeNow(),
          provider,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses pesan.';
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: '',
            error: msg,
            timestamp: formatTimeNow(),
            provider,
          },
        ]);
      } finally {
        setIsChatLoading(false);
      }
    },
    [config, files, localConfig, messages, provider]
  );

  const handleInspectFile = useCallback((filePath: string) => {
    setSelectedPath(filePath);
    setShowRightPane(true);
    setMobilePane('files');
  }, []);

  const gridColumnsClass =
    showLeftPane && showRightPane
      ? 'lg:grid-cols-[268px_minmax(0,1fr)_360px] xl:grid-cols-[292px_minmax(0,1fr)_420px]'
      : showLeftPane
        ? 'lg:grid-cols-[292px_minmax(0,1fr)]'
        : showRightPane
          ? 'lg:grid-cols-[minmax(0,1fr)_420px]'
          : 'lg:grid-cols-[minmax(0,1fr)]';

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0b0f17] text-slate-100">
      {/* Clean 3-Zone Top Bar */}
      <header className="h-14 px-4 sm:px-6 border-b border-slate-800/90 bg-[#0d121d] flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-line Wordmark */}
        <div className="text-[15px] font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          GoogleAds MCP Builder
        </div>

        {/* Zone 2: Desktop Pane Toggles (single-line text buttons) */}
        <nav
          className="hidden lg:flex items-center gap-6 text-[13px] font-medium"
          aria-label="Panel Workspace"
        >
          <button
            type="button"
            onClick={() => setShowLeftPane((v) => !v)}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              showLeftPane
                ? 'text-slate-100 underline underline-offset-8 decoration-[#4285f4]'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            Konfigurasi
          </button>
          <span className="text-slate-100 whitespace-nowrap shrink-0">
            Chat Sandbox
          </span>
          <button
            type="button"
            onClick={() => setShowRightPane((v) => !v)}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              showRightPane
                ? 'text-slate-100 underline underline-offset-8 decoration-emerald-500'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            File Explorer
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setIsLlmModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#151e2f] hover:bg-[#1c273d] border border-slate-700/80 text-[12px] font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#4285f4]" />
            <span>{provider === 'gemini' ? 'Engine: Gemini' : 'Engine: Lokal'}</span>
          </button>
        </div>
      </header>

      {/* Mobile / Tablet Pane Switcher */}
      <div className="flex lg:hidden border-b border-slate-800/90 bg-[#101622] px-2 py-1.5 gap-1 shrink-0">
        {(
          [
            { id: 'config', label: 'Konfigurasi', Icon: SlidersHorizontal },
            { id: 'chat', label: 'Chat Sandbox', Icon: MessageSquare },
            { id: 'files', label: `File (${files.length})`, Icon: FolderCode },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobilePane(id)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-[12px] font-medium whitespace-nowrap transition-colors ${
              mobilePane === id
                ? 'bg-[#4285f4]/15 text-[#7ab3ff]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Main 3-Column Workspace */}
      <div className={`flex-1 min-h-0 grid grid-cols-1 ${gridColumnsClass}`}>
        {/* Left Column: Config Sidebar */}
        <div
          className={`min-h-0 min-w-0 ${
            mobilePane === 'config' ? 'block' : 'hidden'
          } ${showLeftPane ? 'lg:block' : 'lg:hidden'}`}
        >
          <ConfigSidebar
            config={config}
            onChangeConfig={handleConfigChange}
            onGenerateWithAi={handleGenerateWithAi}
            onResetTemplate={handleResetTemplate}
            isGenerating={isGenerating}
            generationNote={generationNote}
          />
        </div>

        {/* Center Column: Interactive Google Ads MCP Chatbox */}
        <div
          className={`min-h-0 min-w-0 ${
            mobilePane === 'chat' ? 'block' : 'hidden'
          } lg:block`}
        >
          <ChatWorkspace
            messages={messages}
            config={config}
            provider={provider}
            localModelName={localConfig.model}
            isLoading={isChatLoading}
            onSendMessage={handleSendMessage}
            onClearChat={() => setMessages([])}
            onInspectFile={handleInspectFile}
            onOpenLlmSettings={() => setIsLlmModalOpen(true)}
          />
        </div>

        {/* Right Column: File Explorer & Code Viewer */}
        <div
          className={`min-h-0 min-w-0 ${
            mobilePane === 'files' ? 'block' : 'hidden'
          } ${showRightPane ? 'lg:block' : 'lg:hidden'}`}
        >
          <FileExplorerPanel
            files={files}
            selectedPath={selectedPath}
            recentlyUpdatedPaths={recentlyUpdatedPaths}
            config={config}
            onSelectPath={setSelectedPath}
          />
        </div>
      </div>

      {isLlmModalOpen && (
        <LocalLlmModal
          isOpen={isLlmModalOpen}
          provider={provider}
          localConfig={localConfig}
          onClose={() => setIsLlmModalOpen(false)}
          onSave={(nextProvider, nextLocal) => {
            setProvider(nextProvider);
            setLocalConfig(nextLocal);
          }}
        />
      )}
    </div>
  );
}
