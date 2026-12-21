import React from 'react';
import { RefreshCw, RotateCcw, Shield, Layers, Terminal, Globe } from 'lucide-react';
import type { ProjectConfig } from '../types.ts';

const MANDATORY_TOOLS = [
  { name: 'list_accessible_customers', type: 'Read' },
  { name: 'execute_gaql_report', type: 'Read' },
  { name: 'find_wasted_spend_search_terms', type: 'Read' },
  { name: 'audit_keyword_quality_score', type: 'Read' },
  { name: 'add_campaign_negative_keywords', type: 'Mutasi' },
  { name: 'create_paused_rsa_ad', type: 'PAUSED' },
];

interface ConfigSidebarProps {
  config: ProjectConfig;
  onChangeConfig: (next: ProjectConfig) => void;
  onGenerateWithAi: () => void;
  onResetTemplate: () => void;
  isGenerating: boolean;
  generationNote: string | null;
}

export const ConfigSidebar: React.FC<ConfigSidebarProps> = ({
  config,
  onChangeConfig,
  onGenerateWithAi,
  onResetTemplate,
  isGenerating,
  generationNote,
}) => {
  const update = <K extends keyof ProjectConfig>(key: K, value: ProjectConfig[K]) => {
    onChangeConfig({ ...config, [key]: value });
  };

  return (
    <aside className="h-full flex flex-col bg-[#101622] border-r border-slate-800/80 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800/80 shrink-0">
        <h2 className="text-[13px] font-semibold text-slate-100">Konfigurasi Proyek</h2>
        <p className="text-[11.5px] text-slate-500 mt-0.5">
          Sesuaikan stack MCP server Google Ads Anda
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {/* Project Name */}
        <div className="space-y-1.5">
          <label
            htmlFor="project-name"
            className="block text-[12px] font-medium text-slate-300"
          >
            Nama Repositori
          </label>
          <input
            id="project-name"
            type="text"
            value={config.projectName}
            onChange={(e) =>
              update(
                'projectName',
                e.target.value.replace(/[^a-zA-Z0-9-_]/g, '-').slice(0, 60) ||
                  'google-ads-mcp-server'
              )
            }
            className="w-full px-3 py-2 rounded-md bg-[#0b0f17] border border-slate-800 text-[12.5px] font-mono text-slate-100 focus:outline-none focus:border-[#4285f4] transition-colors"
          />
        </div>

        {/* SDK Selection */}
        <div className="space-y-2">
          <div className="text-[12px] font-medium text-slate-300">Bahasa & SDK</div>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => update('sdk', 'python')}
              className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition-colors ${
                config.sdk === 'python'
                  ? 'bg-[#4285f4]/12 border-[#4285f4]/60 text-slate-100'
                  : 'bg-[#0b0f17]/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Layers className="w-4 h-4 mt-0.5 shrink-0 text-[#4285f4]" />
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium leading-tight">
                  Python FastMCP + google-ads
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                  google_ads_mcp.py · yaml
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => update('sdk', 'typescript')}
              className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition-colors ${
                config.sdk === 'typescript'
                  ? 'bg-[#4285f4]/12 border-[#4285f4]/60 text-slate-100'
                  : 'bg-[#0b0f17]/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Layers className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400" />
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium leading-tight">
                  TypeScript MCP SDK
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                  src/index.ts · zod
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Transport Selection */}
        <div className="space-y-2">
          <div className="text-[12px] font-medium text-slate-300">Transport MCP</div>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => update('transport', 'stdio')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors ${
                config.transport === 'stdio'
                  ? 'bg-[#4285f4]/12 border-[#4285f4]/60 text-slate-100'
                  : 'bg-[#0b0f17]/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <div className="min-w-0">
                <div className="text-[12px] font-medium whitespace-nowrap truncate">
                  stdio (Lokal Desktop/CLI)
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => update('transport', 'http')}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors ${
                config.transport === 'http'
                  ? 'bg-[#4285f4]/12 border-[#4285f4]/60 text-slate-100'
                  : 'bg-[#0b0f17]/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <div className="min-w-0">
                <div className="text-[12px] font-medium whitespace-nowrap truncate">
                  Streamable HTTP / SSE (Remote)
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Additional Features Checkboxes */}
        <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
          <div className="text-[12px] font-medium text-slate-300">Fitur Tambahan</div>

          <label className="flex items-start gap-2.5 cursor-pointer group">
            <input
              type="checkbox"
              checked={config.mccSupport}
              onChange={(e) => update('mccSupport', e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-700 bg-[#0b0f17] accent-[#4285f4]"
            />
            <span className="text-[12.5px] leading-snug text-slate-300 group-hover:text-slate-100">
              Dukungan Multi-Akun MCC
              <span className="block text-[11px] font-mono text-slate-500 mt-0.5">
                LOGIN_CUSTOMER_ID header
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer group">
            <input
              type="checkbox"
              checked={config.autoConvertMicros}
              onChange={(e) => update('autoConvertMicros', e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-700 bg-[#0b0f17] accent-[#4285f4]"
            />
            <span className="text-[12.5px] leading-snug text-slate-300 group-hover:text-slate-100">
              Auto-Konversi Micros ke Mata Uang
              <span className="block text-[11px] font-mono text-slate-500 mt-0.5">
                cost_micros & cpc ÷ 1.000.000
              </span>
            </span>
          </label>

          {config.autoConvertMicros && (
            <div className="pl-6 flex items-center gap-2">
              <span className="text-[11px] text-slate-500">Mata uang:</span>
              <div className="inline-flex rounded-md border border-slate-800 bg-[#0b0f17] p-0.5">
                {(['IDR', 'USD'] as const).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => update('currencyCode', curr)}
                    className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${
                      config.currencyCode === curr
                        ? 'bg-slate-800 text-slate-100'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {curr}
                  </button>
                ))}
              </div>
            </div>
          )}

          <label className="flex items-start gap-2.5 cursor-pointer group">
            <input
              type="checkbox"
              checked={config.readOnlyMode}
              onChange={(e) => update('readOnlyMode', e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-700 bg-[#0b0f17] accent-amber-500"
            />
            <span className="text-[12.5px] leading-snug text-slate-300 group-hover:text-slate-100">
              Mode Read-Only Ketat
              <span className="block text-[11px] text-slate-500 mt-0.5">
                Blokir negative keywords & create RSA
              </span>
            </span>
          </label>
        </div>

        {/* Registered Tools Checklist */}
        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-slate-300">MCP Tools Terdaftar</span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {MANDATORY_TOOLS.length + config.customTools.length}
            </span>
          </div>
          <ul className="space-y-1.5">
            {MANDATORY_TOOLS.map((tool) => (
              <li
                key={tool.name}
                className="flex items-center justify-between gap-2 text-[11.5px] py-0.5"
              >
                <span className="font-mono text-slate-300 truncate">{tool.name}</span>
                <span
                  className={`shrink-0 text-[10.5px] ${
                    tool.type === 'Read'
                      ? 'text-emerald-400/90'
                      : config.readOnlyMode
                        ? 'text-slate-500 line-through'
                        : 'text-amber-400/90'
                  }`}
                >
                  {tool.type}
                </span>
              </li>
            ))}
            {config.customTools.map((tool) => (
              <li
                key={tool.name}
                className="flex items-center justify-between gap-2 text-[11.5px] py-0.5"
              >
                <span className="font-mono text-[#7ab3ff] truncate">{tool.name}</span>
                <span className="shrink-0 text-[10.5px] text-[#7ab3ff]">Kustom</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Footer primary action */}
      <div className="p-4 border-t border-slate-800/80 bg-[#0d131e] space-y-2 shrink-0">
        {generationNote && (
          <p className="text-[11px] text-emerald-400/90 leading-snug flex items-start gap-1.5">
            <Shield className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>{generationNote}</span>
          </p>
        )}
        <button
          type="button"
          onClick={onGenerateWithAi}
          disabled={isGenerating}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-[#4285f4] hover:bg-[#3374e0] disabled:bg-slate-700 disabled:text-slate-400 text-white text-[12px] font-semibold leading-snug text-center transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isGenerating ? 'animate-spin' : ''}`} />
          <span>{isGenerating ? 'Menyusun Kode...' : 'Generate / Perbarui Kode MCP Google Ads'}</span>
        </button>
        <button
          type="button"
          onClick={onResetTemplate}
          disabled={isGenerating}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md text-[11.5px] text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Terapkan Template Standar Instan</span>
        </button>
      </div>
    </aside>
  );
};
