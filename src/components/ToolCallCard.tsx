import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Code2, Copy, Check, Database, ShieldAlert } from 'lucide-react';
import type { ToolCallCardData } from '../types.ts';
import { SyntaxCodeView } from './SyntaxCodeView.tsx';

interface ToolCallCardProps {
  toolCall: ToolCallCardData;
}

export const ToolCallCard: React.FC<ToolCallCardProps> = ({ toolCall }) => {
  const [expanded, setExpanded] = useState(true);
  const [showRawJson, setShowRawJson] = useState(false);
  const [copiedGaql, setCopiedGaql] = useState(false);

  const handleCopyGaql = async () => {
    if (!toolCall.gaqlQuery) return;
    await navigator.clipboard.writeText(toolCall.gaqlQuery);
    setCopiedGaql(true);
    setTimeout(() => setCopiedGaql(false), 1800);
  };

  const rows = toolCall.simulatedResponse.rows;
  const columns =
    rows && rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <div className="rounded-lg border border-slate-800 bg-[#0d131e] overflow-hidden">
      {/* Header bar */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-800/35 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-slate-500 shrink-0">
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </span>
          {toolCall.isMutation ? (
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          ) : (
            <Database className="w-3.5 h-3.5 text-[#4285f4] shrink-0" />
          )}
          <span className="font-mono text-[12.5px] font-medium text-slate-100 truncate">
            {toolCall.toolName}
          </span>
          <span className="text-slate-600 shrink-0" aria-hidden="true">·</span>
          <span
            className={`text-[11.5px] whitespace-nowrap shrink-0 ${
              toolCall.isMutation ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {toolCall.isMutation ? 'Mutasi' : 'Simulasi Read-Only'}
          </span>
        </div>
        <span className="text-[11.5px] text-slate-500 whitespace-nowrap shrink-0 hidden sm:inline">
          Tool Call
        </span>
      </button>

      {expanded && (
        <div className="border-t border-slate-800/90 divide-y divide-slate-800/80">
          {/* Arguments & description */}
          <div className="px-3.5 py-2.5 space-y-2">
            <p className="text-[12.5px] text-slate-300 leading-relaxed">
              {toolCall.description}
            </p>
            <div>
              <div className="text-[11px] font-medium text-slate-500 mb-1">
                Argumen Pemanggilan
              </div>
              <div className="rounded border border-slate-800/90 bg-[#090d14] py-1.5">
                <SyntaxCodeView
                  code={JSON.stringify(toolCall.arguments, null, 2)}
                  language="json"
                  showLineNumbers={false}
                />
              </div>
            </div>
          </div>

          {/* GAQL Query if present */}
          {toolCall.gaqlQuery && (
            <div className="px-3.5 py-2.5">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium text-slate-400">
                  Kueri GAQL (Validasi SELECT-only)
                </span>
                <button
                  type="button"
                  onClick={handleCopyGaql}
                  className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
                >
                  {copiedGaql ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-400">Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Salin GAQL</span>
                    </>
                  )}
                </button>
              </div>
              <div className="rounded border border-slate-800/90 bg-[#090d14] py-2">
                <SyntaxCodeView
                  code={toolCall.gaqlQuery}
                  language="gaql"
                  showLineNumbers={false}
                />
              </div>
            </div>
          )}

          {/* Simulated Response */}
          <div className="px-3.5 py-2.5 bg-[#0f1624]/60 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[12px] text-emerald-300/95">
                {toolCall.simulatedResponse.summary}
              </div>
              <button
                type="button"
                onClick={() => setShowRawJson((p) => !p)}
                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{showRawJson ? 'Tampilkan Tabel' : 'Lihat JSON Respons'}</span>
              </button>
            </div>

            {toolCall.simulatedResponse.microsNote && (
              <p className="text-[11.5px] font-mono text-slate-400">
                {toolCall.simulatedResponse.microsNote}
              </p>
            )}

            {!showRawJson && rows && rows.length > 0 && columns.length > 0 ? (
              <div className="overflow-x-auto rounded border border-slate-800">
                <table className="w-full text-[12px]">
                  <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800">
                    <tr>
                      {columns.map((col) => (
                        <th key={col} className="px-2.5 py-1.5 text-left font-medium whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 bg-[#0a0f18]">
                    {rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/25">
                        {columns.map((col) => {
                          const val = row[col];
                          const isNum = typeof val === 'number' || (/^[\d.,Rp$\s%/-]+$/.test(String(val)) && /\d/.test(String(val)));
                          return (
                            <td
                              key={col}
                              className={`px-2.5 py-1.5 text-slate-200 whitespace-nowrap ${
                                isNum ? 'font-mono tabular-nums text-right' : ''
                              }`}
                            >
                              {String(val ?? '—')}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded border border-slate-800/90 bg-[#090d14] py-2 max-h-64 overflow-y-auto">
                <SyntaxCodeView
                  code={JSON.stringify(toolCall.simulatedResponse.jsonPayload, null, 2)}
                  language="json"
                  showLineNumbers={false}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
