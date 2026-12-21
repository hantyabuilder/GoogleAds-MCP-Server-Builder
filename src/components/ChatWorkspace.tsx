import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Trash2,
  FileCode2,
  TerminalSquare,
  AlertCircle,
  Loader2,
  Settings2,
} from 'lucide-react';
import type { ChatMessage, LlmProvider, ProjectConfig } from '../types.ts';
import { MarkdownText } from './MarkdownText.tsx';
import { ToolCallCard } from './ToolCallCard.tsx';

const QUICK_CHIPS = [
  {
    label: 'Audit search terms boros',
    prompt:
      'Cari search terms yang boros 30 hari terakhir (biaya > 0 dan konversi = 0) lalu buatkan daftar rekomendasi negative keywords beserta match type EXACT atau PHRASE.',
  },
  {
    label: 'Cek Quality Score < 7',
    prompt:
      'Cek kata kunci yang Quality Score-nya di bawah 7 pada kampanye utama, tampilkan komponen Creative Quality, Landing Page Experience, dan Expected CTR beserta prioritas perbaikannya.',
  },
  {
    label: 'Tambah tool Performance Max',
    prompt:
      'Tambahkan tool MCP baru bernama audit_pmax_asset_groups(customer_id, days) ke kode server untuk mengecek performa asset group Performance Max menggunakan kueri GAQL asset_group.',
  },
  {
    label: 'Buat draf RSA PAUSED',
    prompt:
      'Buatkan draf Responsive Search Ad baru berstatus PAUSED untuk layanan Jasa Pasang Iklan Google Ads menggunakan tool create_paused_rsa_ad dengan validasi panjang karakter Headline <= 30 dan Description <= 90.',
  },
];

interface ChatWorkspaceProps {
  messages: ChatMessage[];
  config: ProjectConfig;
  provider: LlmProvider;
  localModelName: string;
  isLoading: boolean;
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
  onInspectFile: (path: string) => void;
  onOpenLlmSettings: () => void;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  messages,
  config,
  provider,
  localModelName,
  isLoading,
  onSendMessage,
  onClearChat,
  onInspectFile,
  onOpenLlmSettings,
}) => {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    onSendMessage(trimmed);
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  return (
    <main className="h-full flex flex-col bg-[#0b0f17] overflow-hidden min-w-0">
      {/* Compact Workspace Sub-header */}
      <div className="px-5 py-3 border-b border-slate-800/80 flex items-center justify-between gap-4 shrink-0 bg-[#0d121d]">
        <div className="min-w-0">
          <h2 className="text-[13.5px] font-semibold text-slate-100 truncate">
            Sandbox Audit & Modifikasi Kode
          </h2>
          <div className="flex items-center gap-2 text-[11.5px] text-slate-500 mt-0.5 truncate">
            <span>{config.sdk === 'python' ? 'Python FastMCP' : 'TypeScript MCP SDK'}</span>
            <span aria-hidden="true">·</span>
            <span>{config.transport === 'stdio' ? 'stdio' : 'Streamable HTTP'}</span>
            <span aria-hidden="true">·</span>
            <span>{config.readOnlyMode ? 'Read-Only Ketat' : 'Mutasi Terkontrol'}</span>
            {config.autoConvertMicros && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400/90">Auto-Micros {config.currencyCode}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenLlmSettings}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-800 bg-[#121926] hover:bg-slate-800/80 text-[11.5px] text-slate-300 whitespace-nowrap transition-colors"
            title="Atur Gemini API atau Endpoint Lokal OpenAI-compatible"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#4285f4]" />
            <span>
              {provider === 'gemini'
                ? 'Gemini API'
                : `Lokal: ${localModelName || 'OpenAI-compat'}`}
            </span>
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
              title="Bersihkan riwayat obrolan"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Chat History */}
      <div className="flex-1 overflow-y-auto px-5 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {messages.length === 0 ? (
            <div className="py-10 space-y-6">
              <div className="space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#4285f4]/12 border border-[#4285f4]/30 flex items-center justify-center">
                  <TerminalSquare className="w-5 h-5 text-[#4285f4]" />
                </div>
                <h1 className="text-[24px] font-semibold tracking-tight text-slate-100 text-balance">
                  Uji audit Google Ads & bangun MCP server dari obrolan
                </h1>
                <p className="text-[14px] text-slate-400 leading-relaxed max-w-2xl">
                  Pilih perintah cepat di bawah atau ketik instruksi Anda untuk mensimulasikan
                  pemanggilan GAQL & audit search terms, atau perintahkan penambahan tool baru
                  langsung ke file{' '}
                  <code className="font-mono text-[12.5px] text-emerald-300">
                    {config.sdk === 'python' ? 'google_ads_mcp.py' : 'src/index.ts'}
                  </code>{' '}
                  di panel kanan.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 pt-2">
                {QUICK_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => onSendMessage(chip.prompt)}
                    disabled={isLoading}
                    className="p-3.5 rounded-lg border border-slate-800 bg-[#101622] hover:bg-[#151d2c] hover:border-slate-700 text-left transition-colors group"
                  >
                    <div className="text-[13px] font-semibold text-slate-200 group-hover:text-[#7ab3ff] transition-colors">
                      {chip.label}
                    </div>
                    <p className="text-[12px] text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                      {chip.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`flex items-center gap-2 mb-1.5 text-[11px] text-slate-500 ${
                    msg.role === 'user' ? 'flex-row-reverse' : ''
                  }`}
                >
                  <span className="font-medium text-slate-400">
                    {msg.role === 'user' ? 'Anda' : 'MCP Architect'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{msg.timestamp}</span>
                  {msg.role === 'assistant' && msg.mode === 'audit' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400/90">Simulasi Sandbox</span>
                    </>
                  )}
                  {msg.role === 'assistant' && msg.mode === 'code_update' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#7ab3ff]">Kode Diperbarui</span>
                    </>
                  )}
                </div>

                {msg.role === 'user' ? (
                  <div className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-tr-sm bg-[#1b2840] border border-[#4285f4]/30 text-[13.5px] leading-relaxed text-slate-100 whitespace-pre-wrap">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full space-y-3">
                    {msg.error ? (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-red-500/35 bg-red-500/10 text-red-200 text-[13px] leading-relaxed">
                        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
                        <div>{msg.error}</div>
                      </div>
                    ) : (
                      <>
                        {msg.toolCalls && msg.toolCalls.length > 0 && (
                          <div className="space-y-2.5">
                            {msg.toolCalls.map((tc, idx) => (
                              <ToolCallCard key={`${msg.id}-tc-${idx}`} toolCall={tc} />
                            ))}
                          </div>
                        )}

                        {msg.codeUpdate && (
                          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-[#4285f4]/35 bg-[#4285f4]/10">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <FileCode2 className="w-4 h-4 text-[#7ab3ff] mt-0.5 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-[12.5px] font-medium text-slate-100">
                                  {msg.codeUpdate.summary}
                                </div>
                                <div className="text-[11.5px] font-mono text-slate-400 mt-0.5 truncate">
                                  {msg.codeUpdate.updatedPaths.join(', ')}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onInspectFile(msg.codeUpdate!.updatedPaths[0])
                              }
                              className="px-2.5 py-1 rounded bg-[#4285f4] hover:bg-[#3374e0] text-white text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors"
                            >
                              Buka File
                            </button>
                          </div>
                        )}

                        <div className="rounded-xl border border-slate-800/80 bg-[#101622] px-4 py-3.5">
                          <MarkdownText content={msg.content} />
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {isLoading && (
            <div className="flex items-start gap-3 px-4 py-3.5 rounded-xl border border-slate-800 bg-[#101622] text-slate-300 text-[13px]">
              <Loader2 className="w-4 h-4 animate-spin text-[#4285f4] mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-200">
                  {provider === 'gemini'
                    ? 'Memproses permintaan dengan Gemini API...'
                    : `Menghubungi Endpoint Lokal (${localModelName})...`}
                </div>
                <div className="text-[11.5px] text-slate-500 mt-0.5">
                  Menyiapkan tool call GAQL atau memperbarui kode server MCP.
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Composer with 4 Quick Chips */}
      <div className="px-5 pt-2.5 pb-4 border-t border-slate-800/80 bg-[#0d121d] shrink-0">
        <div className="max-w-3xl mx-auto space-y-2.5">
          {/* 4 Quick Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => onSendMessage(chip.prompt)}
                disabled={isLoading}
                className="px-2.5 py-1 rounded-md border border-slate-800 bg-[#121926] hover:bg-[#192336] hover:border-slate-700 text-[11.5px] text-slate-300 hover:text-slate-100 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Input Box */}
          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 rounded-xl border border-slate-700/90 bg-[#101622] px-3 py-2 focus-within:border-[#4285f4] transition-colors"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              placeholder="Simulasikan audit GAQL atau minta tambah tool baru (mis. 'Tambahkan tool budget pacing')..."
              className="flex-1 bg-transparent resize-none text-[13.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none py-1 max-h-40 leading-relaxed"
              disabled={isLoading}
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#4285f4] hover:bg-[#3374e0] disabled:bg-slate-800 disabled:text-slate-500 text-white shrink-0 transition-colors"
              aria-label="Kirim pesan"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </main>
  );
};
