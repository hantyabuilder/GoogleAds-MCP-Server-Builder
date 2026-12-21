import React, { useMemo, useState } from 'react';
import {
  Copy,
  Check,
  Download,
  FileCode2,
  FileJson,
  FileText,
  FileArchive,
  KeyRound,
} from 'lucide-react';
import JSZip from 'jszip';
import type { GeneratedFile, ProjectConfig } from '../types.ts';
import { SyntaxCodeView } from './SyntaxCodeView.tsx';

function getFileIcon(file: GeneratedFile) {
  if (file.language === 'json') return <FileJson className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
  if (file.language === 'env' || file.language === 'yaml') {
    return <KeyRound className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
  }
  if (file.language === 'markdown' || file.language === 'text') {
    return <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
  }
  return <FileCode2 className="w-3.5 h-3.5 text-[#4285f4] shrink-0" />;
}

interface FileExplorerPanelProps {
  files: GeneratedFile[];
  selectedPath: string;
  recentlyUpdatedPaths: string[];
  config: ProjectConfig;
  onSelectPath: (path: string) => void;
}

export const FileExplorerPanel: React.FC<FileExplorerPanelProps> = ({
  files,
  selectedPath,
  recentlyUpdatedPaths,
  config,
  onSelectPath,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const activeFile = useMemo(
    () => files.find((f) => f.path === selectedPath) || files[0],
    [files, selectedPath]
  );

  const lineCount = useMemo(
    () => (activeFile ? activeFile.content.split('\n').length : 0),
    [activeFile]
  );

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadZip = async () => {
    setDownloadingZip(true);
    try {
      const zip = new JSZip();
      const folderName = config.projectName || 'google-ads-mcp-server';
      const rootFolder = zip.folder(folderName);
      for (const file of files) {
        if (rootFolder) {
          rootFolder.file(file.path, file.content);
        } else {
          zip.file(file.path, file.content);
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${folderName}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadMarkdownBundle = () => {
    const folderName = config.projectName || 'google-ads-mcp-server';
    const sections = [
      `# ${folderName} — Paket Kode Lengkap`,
      `SDK: ${config.sdk} | Transport: ${config.transport} | MCC: ${config.mccSupport ? 'Ya' : 'Tidak'} | Auto-Micros: ${config.autoConvertMicros ? config.currencyCode : 'Tidak'} | Read-Only: ${config.readOnlyMode ? 'Ya' : 'Tidak'}`,
      '',
    ];
    for (const file of files) {
      const fence = file.language === 'env' ? 'bash' : file.language === 'text' ? 'txt' : file.language;
      sections.push(`## \`${file.path}\``, '', file.description, '', `\`\`\`${fence}`, file.content, '```', '');
    }
    const blob = new Blob([sections.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${folderName}-bundle.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="h-full flex flex-col bg-[#101622] border-l border-slate-800/80 overflow-hidden min-w-0">
      {/* Explorer Header */}
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between shrink-0">
        <div>
          <h2 className="text-[13px] font-semibold text-slate-100">File Explorer</h2>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {files.length} file siap dipasang di GitHub
          </p>
        </div>
      </div>

      {/* File List */}
      <div className="border-b border-slate-800/80 max-h-44 overflow-y-auto shrink-0 py-1.5">
        {files.map((file) => {
          const isActive = activeFile?.path === file.path;
          const isUpdated = recentlyUpdatedPaths.includes(file.path);
          return (
            <button
              key={file.path}
              type="button"
              onClick={() => onSelectPath(file.path)}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-1.5 text-left transition-colors ${
                isActive
                  ? 'bg-[#1a2438] text-slate-100'
                  : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                {getFileIcon(file)}
                <span className="font-mono text-[12px] truncate">{file.path}</span>
              </span>
              {isUpdated && (
                <span className="text-[10px] text-emerald-400 whitespace-nowrap shrink-0">
                  Baru
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Code Header */}
      {activeFile && (
        <div className="px-3.5 py-2 border-b border-slate-800/80 bg-[#0d121c] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11.5px]">
              <span className="font-mono font-medium text-slate-200 truncate">
                {activeFile.path}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-mono text-slate-500 tabular-nums shrink-0">
                {lineCount} baris
              </span>
            </div>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {activeFile.description}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-800 bg-[#141c2c] hover:bg-slate-800 text-[11.5px] text-slate-200 whitespace-nowrap shrink-0 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">Disalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Kode</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Code Viewer */}
      <div className="flex-1 overflow-auto bg-[#0b0f17] py-2">
        {activeFile && (
          <SyntaxCodeView
            code={activeFile.content}
            language={activeFile.language}
            showLineNumbers
          />
        )}
      </div>

      {/* Download Footer */}
      <div className="p-3.5 border-t border-slate-800/80 bg-[#0d131e] flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={downloadingZip}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 text-white text-[12px] font-semibold whitespace-nowrap transition-colors"
        >
          <FileArchive className="w-3.5 h-3.5 shrink-0" />
          <span>{downloadingZip ? 'Mengemas...' : 'Unduh Semua (.zip)'}</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadMarkdownBundle}
          className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-700 bg-[#151e2f] hover:bg-slate-800 text-slate-200 text-[12px] font-medium whitespace-nowrap transition-colors"
          title="Unduh seluruh kode dan dokumentasi dalam 1 file Markdown"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>.md</span>
        </button>
      </div>
    </aside>
  );
};
