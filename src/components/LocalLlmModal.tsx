import React, { useState } from 'react';
import { X, Server, CheckCircle2, AlertCircle } from 'lucide-react';
import type { LlmProvider, LocalEndpointConfig } from '../types.ts';

interface LocalLlmModalProps {
  isOpen: boolean;
  provider: LlmProvider;
  localConfig: LocalEndpointConfig;
  onClose: () => void;
  onSave: (provider: LlmProvider, localConfig: LocalEndpointConfig) => void;
}

export const LocalLlmModal: React.FC<LocalLlmModalProps> = ({
  isOpen,
  provider,
  localConfig,
  onClose,
  onSave,
}) => {
  const [draftProvider, setDraftProvider] = useState<LlmProvider>(provider);
  const [baseUrl, setBaseUrl] = useState(localConfig.baseUrl);
  const [model, setModel] = useState(localConfig.model);
  const [apiKey, setApiKey] = useState(localConfig.apiKey || '');
  const [testState, setTestState] = useState<{
    status: 'idle' | 'testing' | 'ok' | 'error';
    message?: string;
  }>({ status: 'idle' });

  if (!isOpen) return null;

  const handleTestLocal = async () => {
    setTestState({ status: 'testing' });
    try {
      const cleaned = baseUrl.trim().replace(/\/+$/, '');
      const parsed = new URL(cleaned);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Gunakan http:// atau https://');
      }
      const headers: Record<string, string> = {};
      if (apiKey.trim()) {
        headers.Authorization = `Bearer ${apiKey.trim()}`;
      }
      const res = await fetch(`${cleaned}/models`, { headers });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}. Pastikan server berjalan & izinkan CORS.`);
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      const firstModel = data.data?.[0]?.id;
      setTestState({
        status: 'ok',
        message: firstModel
          ? `Terhubung! Model terdeteksi: ${firstModel}`
          : 'Endpoint merespons dengan baik.',
      });
    } catch (err) {
      setTestState({
        status: 'error',
        message:
          err instanceof Error
            ? `Gagal terhubung: ${err.message} (Untuk Ollama, set OLLAMA_ORIGINS="*").`
            : 'Tidak dapat menjangkau endpoint lokal.',
      });
    }
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draftProvider, {
      baseUrl: baseUrl.trim() || 'http://localhost:11434/v1',
      model: model.trim() || 'llama3.1',
      apiKey: apiKey.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="llm-settings-title"
    >
      <form
        onSubmit={handleApply}
        className="w-full max-w-lg rounded-xl border border-slate-800 bg-[#101622] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 id="llm-settings-title" className="text-[15px] font-semibold text-slate-100">
              Pengaturan Engine AI
            </h3>
            <p className="text-[12px] text-slate-500 mt-0.5">
              Pilih Gemini API atau Endpoint Lokal OpenAI-compatible
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            aria-label="Tutup pengaturan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Provider segmented choice */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDraftProvider('gemini')}
              className={`p-3 rounded-lg border text-left transition-colors ${
                draftProvider === 'gemini'
                  ? 'bg-[#4285f4]/15 border-[#4285f4]/70 text-slate-100'
                  : 'bg-[#0b0f17] border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="text-[13px] font-semibold">Gemini API</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Server-side otomatis · Direkomendasikan
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDraftProvider('local')}
              className={`p-3 rounded-lg border text-left transition-colors ${
                draftProvider === 'local'
                  ? 'bg-emerald-500/12 border-emerald-500/60 text-slate-100'
                  : 'bg-[#0b0f17] border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="text-[13px] font-semibold flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5" />
                <span>Endpoint Lokal</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Ollama / llama-server (OpenAI-compat)
              </div>
            </button>
          </div>

          {draftProvider === 'gemini' ? (
            <div className="rounded-lg border border-slate-800 bg-[#0b0f17] p-3.5 text-[12.5px] text-slate-300 leading-relaxed">
              Aplikasi menggunakan <strong className="text-slate-100">Gemini API</strong> melalui
              route server <code className="font-mono text-emerald-300">/api/chat</code> dan{' '}
              <code className="font-mono text-emerald-300">/api/generate</code>. Kredensial
              dikelola otomatis oleh runtime.
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0b0f17] p-4">
              <div className="space-y-1">
                <label
                  htmlFor="local-base-url"
                  className="block text-[12px] font-medium text-slate-300"
                >
                  Base URL OpenAI-compatible
                </label>
                <input
                  id="local-base-url"
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="http://localhost:11434/v1"
                  className="w-full px-3 py-2 rounded-md bg-[#101622] border border-slate-800 font-mono text-[12.5px] text-slate-100 focus:outline-none focus:border-emerald-500"
                />
                <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setBaseUrl('http://localhost:11434/v1');
                      setModel('qwen2.5-coder:14b');
                    }}
                    className="hover:text-emerald-400 underline underline-offset-2"
                  >
                    Preset Ollama
                  </button>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setBaseUrl('http://localhost:8080/v1');
                      setModel('local-model');
                    }}
                    className="hover:text-emerald-400 underline underline-offset-2"
                  >
                    Preset llama-server
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="local-model"
                  className="block text-[12px] font-medium text-slate-300"
                >
                  Nama Model Lokal
                </label>
                <input
                  id="local-model"
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="llama3.1 / qwen2.5-coder:14b"
                  className="w-full px-3 py-2 rounded-md bg-[#101622] border border-slate-800 font-mono text-[12.5px] text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="local-token"
                  className="block text-[12px] font-medium text-slate-300"
                >
                  Token Opsional (hanya di memori browser)
                </label>
                <input
                  id="local-token"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Kosongkan jika tanpa autentikasi"
                  className="w-full px-3 py-2 rounded-md bg-[#101622] border border-slate-800 font-mono text-[12.5px] text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleTestLocal}
                  disabled={testState.status === 'testing'}
                  className="px-3 py-1.5 rounded-md border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-[12px] text-slate-200 transition-colors"
                >
                  {testState.status === 'testing' ? 'Menguji...' : 'Uji Koneksi'}
                </button>
                <span className="text-[11px] text-slate-500">
                  Dipanggil langsung dari browser Anda
                </span>
              </div>

              {testState.status === 'ok' && (
                <div className="flex items-start gap-2 text-[12px] text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{testState.message}</span>
                </div>
              )}
              {testState.status === 'error' && (
                <div className="flex items-start gap-2 text-[12px] text-amber-300">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{testState.message}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0d131e] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-[12.5px] text-slate-400 hover:text-slate-200 transition-colors"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#4285f4] hover:bg-[#3374e0] text-white text-[12.5px] font-semibold transition-colors"
          >
            Simpan Pengaturan
          </button>
        </div>
      </form>
    </div>
  );
};
