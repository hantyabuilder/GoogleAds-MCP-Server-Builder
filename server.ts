import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || '3000');
const isProd = process.env.NODE_ENV === 'production';

const DEFAULT_MODEL = 'gemini-helium';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY belum tersedia di server. Periksa panel Settings > Secrets di AI Studio.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function extractErrorMessage(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return {
      status: 403,
      message:
        'Akses Gemini API ditolak. Periksa API key Anda melalui panel Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message:
        'Batas kuota Gemini API sementara tercapai (429). Coba lagi beberapa saat atau periksa paket billing di Settings > Secrets.',
    };
  }
  if (msg.includes('GEMINI_API_KEY belum tersedia')) {
    return { status: 500, message: msg };
  }
  return { status: 500, message: `Gagal memproses permintaan Gemini API: ${msg}` };
}

const customToolSchema = z.object({
  name: z.string(),
  description: z.string(),
  parameters: z.array(z.string()),
  isMutation: z.boolean(),
});

const projectConfigSchema = z.object({
  sdk: z.enum(['python', 'typescript']),
  transport: z.enum(['stdio', 'http']),
  mccSupport: z.boolean(),
  autoConvertMicros: z.boolean(),
  readOnlyMode: z.boolean(),
  currencyCode: z.enum(['IDR', 'USD']),
  projectName: z.string().min(1).max(80),
  customTools: z.array(customToolSchema).default([]),
});

const generatedFileSchema = z.object({
  path: z.string().min(1).max(160),
  language: z.enum(['python', 'typescript', 'json', 'yaml', 'markdown', 'env', 'text']),
  content: z.string(),
  description: z.string(),
});

const chatRequestSchema = z.object({
  message: z.string().min(1).max(8000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(12000),
      })
    )
    .max(20)
    .default([]),
  config: projectConfigSchema,
  files: z.array(generatedFileSchema).max(20),
});

const generateRequestSchema = z.object({
  config: projectConfigSchema,
  customInstruction: z.string().max(2000).optional(),
  existingFiles: z.array(generatedFileSchema).max(20).optional(),
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, model: DEFAULT_MODEL, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // POST /api/chat — Interactive Google Ads MCP Sandbox + Code Modification Engine
  app.post('/api/chat', async (req: Request, res: Response) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Format permintaan tidak valid.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { message, history, config, files } = parsed.data;
    const entryPath = config.sdk === 'python' ? 'google_ads_mcp.py' : 'src/index.ts';
    const mainFile = files.find((f) => f.path === entryPath);
    const readmeFile = files.find((f) => f.path === 'README.md');

    const systemInstruction = `Anda adalah arsitek senior Model Context Protocol (MCP) Server untuk Google Ads API sekaligus Performance Marketing Strategist berpengalaman.
Selalu balas dalam Bahasa Indonesia yang ringkas, teknis namun mudah dipahami, dan langsung actionable.

KONFIGURASI PROYEK AKTIF:
- Nama proyek: ${config.projectName}
- SDK / Bahasa: ${config.sdk === 'python' ? 'Python (FastMCP + google-ads official SDK)' : 'TypeScript (@modelcontextprotocol/sdk + google-ads-api + zod)'}
- Transport: ${config.transport === 'stdio' ? 'stdio (Lokal Desktop/CLI)' : 'Streamable HTTP / SSE (Remote)'}
- Multi-Akun MCC (LOGIN_CUSTOMER_ID): ${config.mccSupport ? 'Aktif' : 'Nonaktif'}
- Auto-Konversi Micros (cost_micros & average_cpc / 1.000.000): ${config.autoConvertMicros ? `Aktif (ke ${config.currencyCode})` : 'Nonaktif'}
- Mode Read-Only Ketat: ${config.readOnlyMode ? 'AKTIF (semua operasi mutasi wajib diblokir)' : 'Nonaktif (mutasi terkontrol, RSA wajib PAUSED)'}
- Custom tools tambahan saat ini: ${config.customTools.length > 0 ? config.customTools.map((t) => t.name).join(', ') : 'belum ada'}

TUGAS ANDA:
1. Jika pengguna meminta **simulasi audit / optimasi Google Ads** (misalnya search terms boros, quality score < 7, audit kampanye, draf RSA PAUSED, daftar negative keywords, atau penambahan negative keywords):
   - Set "mode": "audit".
   - Buat 1–2 item pada "toolCalls" yang realistis memperlihatkan pemanggilan MCP tool dari server ini:
     - "list_accessible_customers"
     - "execute_gaql_report"
     - "find_wasted_spend_search_terms"
     - "audit_keyword_quality_score"
     - "add_campaign_negative_keywords"
     - "create_paused_rsa_ad"
     (atau custom tool yang relevan).
   - Isi "gaqlQuery" dengan kueri GAQL SELECT yang valid dan akurat secara sintaks Google Ads API.
   - Isi "argumentsJson" (string JSON valid) dan "simulatedJsonPayload" (string JSON valid) menggunakan data simulasi yang realistis (nama kampanye Indonesia, angka mata uang ${config.currencyCode} yang masuk akal, dan jelaskan konversi micros jika aktif!).
   - Berikan array "rowsJson" (string JSON array of flat objects untuk dirender sebagai tabel ringkas di UI, maksimal 6 baris, nilai angka sudah diformat bersih).
   - Jika READ_ONLY_MODE aktif dan pengguna meminta mutasi (add_campaign_negative_keywords / create_paused_rsa_ad), tunjukkan di simulatedResponse bahwa server memblokir mutasi karena proteksi READ_ONLY_MODE.
   - Pada "reply", berikan analisis tajam & rekomendasi optimasi berbasis data simulasi tersebut (termasuk daftar negative keywords siap pakai atau saran perbaikan landing page / ad copy RSA <= 30 / <= 90 karakter). Beri label halus bahwa ini adalah data simulasi sandbox.

2. Jika pengguna meminta **menambahkan tool baru atau memodifikasi kode server** (contoh: "Tambahkan tool untuk mengecek Performance Max asset group", "Tambahkan logging ke server", "Ubah validasi RSA", "Tambahkan tool budget pacing"):
   - Set "mode": "code_update".
   - Hasilkan KODE LENGKAP TERBARU (bukan potongan/diff, tanpa placeholder "...") untuk file utama (${entryPath}) di field "updatedFiles". Anda juga boleh memperbarui "README.md" jika menambahkan tool baru.
   - Pastikan seluruh 6 tool wajib yang sudah ada, autentikasi env var/YAML, konversi micros, sanitasi ID, dan validasi SELECT-only GAQL tetap utuh!
   - Isi "addedCustomTool" dengan metadata tool baru jika ada tool baru yang ditambahkan.
   - Pada "toolCalls", boleh kosong [] atau sertakan 1 contoh pemanggilan tool baru yang baru dibuat.
   - Pada "reply", jelaskan ringkasan perubahan kode, nama tool baru, parameter utamanya, dan kueri GAQL yang digunakan.

3. Untuk pertanyaan konseptual umum tentang Google Ads MCP / OAuth2 / MCC / GAQL:
   - Set "mode": "chat", isi "reply" dengan jawaban praktis dan terstruktur.

PERHATIAN KEAMANAN:
- Jangan pernah menyisipkan API key, client secret, atau refresh token nyata di kode yang dihasilkan.
- Pastikan tool \`execute_gaql_report\` tetap memvalidasi hanya \`SELECT\`.
- Pastikan tool \`create_paused_rsa_ad\` tetap memaksa status \`PAUSED\`.`;

    const historyText = history
      .slice(-8)
      .map((m) => `${m.role === 'user' ? 'Pengguna' : 'Asisten'}: ${m.content}`)
      .join('\n\n');

    const promptInput = `Riwayat percakapan terakhir:
${historyText || '(Belum ada riwayat)'}

Kode saat ini (${entryPath}):
\`\`\`${config.sdk}
${mainFile?.content || ''}
\`\`\`

Ringkasan file README.md saat ini:
${(readmeFile?.content || '').slice(0, 2500)}

Permintaan terbaru pengguna:
${message}`;

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        system_instruction: systemInstruction,
        input: promptInput,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description: 'Balasan utama dalam format Markdown Bahasa Indonesia.',
              },
              mode: {
                type: 'string',
                enum: ['audit', 'code_update', 'chat'],
              },
              toolCalls: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    toolName: { type: 'string' },
                    description: { type: 'string' },
                    argumentsJson: {
                      type: 'string',
                      description: 'JSON string valid dari argumen tool call.',
                    },
                    gaqlQuery: { type: 'string' },
                    isMutation: { type: 'boolean' },
                    summary: { type: 'string' },
                    microsNote: { type: 'string' },
                    rowsJson: {
                      type: 'string',
                      description: 'JSON string array of flat key-value objects (maks 6 baris).',
                    },
                    simulatedJsonPayload: {
                      type: 'string',
                      description: 'JSON string lengkap respons simulasi MCP server.',
                    },
                  },
                  required: [
                    'toolName',
                    'description',
                    'argumentsJson',
                    'summary',
                    'simulatedJsonPayload',
                  ],
                },
              },
              updatedFiles: {
                type: 'array',
                description: 'Hanya diisi saat mode = code_update. Berisi isi file lengkap tanpa placeholder.',
                items: {
                  type: 'object',
                  properties: {
                    path: { type: 'string' },
                    content: { type: 'string' },
                    description: { type: 'string' },
                  },
                  required: ['path', 'content'],
                },
              },
              codeUpdateSummaryText: { type: 'string' },
              addedCustomTool: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  description: { type: 'string' },
                  parameters: { type: 'array', items: { type: 'string' } },
                  isMutation: { type: 'boolean' },
                },
                required: ['name', 'description', 'parameters', 'isMutation'],
              },
            },
            required: ['reply', 'mode'],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '{}';
      const data = safeParseJson<{
        reply?: string;
        mode?: 'audit' | 'code_update' | 'chat';
        toolCalls?: Array<{
          toolName: string;
          description: string;
          argumentsJson: string;
          gaqlQuery?: string;
          isMutation?: boolean;
          summary: string;
          microsNote?: string;
          rowsJson?: string;
          simulatedJsonPayload: string;
        }>;
        updatedFiles?: Array<{ path: string; content: string; description?: string }>;
        codeUpdateSummaryText?: string;
        addedCustomTool?: {
          name: string;
          description: string;
          parameters: string[];
          isMutation: boolean;
        };
      }>(rawText, { reply: 'Maaf, respons AI tidak dapat diurai. Silakan coba ulangi perintah Anda.', mode: 'chat' });

      const normalizedToolCalls = (data.toolCalls || []).map((tc) => ({
        toolName: tc.toolName,
        description: tc.description,
        arguments: safeParseJson<Record<string, unknown>>(tc.argumentsJson, {}),
        gaqlQuery: tc.gaqlQuery || undefined,
        isMutation: Boolean(tc.isMutation),
        simulatedResponse: {
          summary: tc.summary,
          microsNote: tc.microsNote || undefined,
          rows: safeParseJson<Array<Record<string, string | number>> | undefined>(
            tc.rowsJson,
            undefined
          ),
          jsonPayload: safeParseJson<Record<string, unknown>>(tc.simulatedJsonPayload, {}),
        },
      }));

      let mergedFiles: typeof files | undefined;
      let codeUpdateSummary:
        | { updatedPaths: string[]; addedToolName?: string; summary: string }
        | undefined;

      if (data.updatedFiles && data.updatedFiles.length > 0) {
        const nextFiles = files.map((f) => ({ ...f }));
        const updatedPaths: string[] = [];

        for (const uf of data.updatedFiles) {
          if (!uf.path || !uf.content) continue;
          const safePath = uf.path.replace(/^\/+/, '');
          const idx = nextFiles.findIndex((f) => f.path === safePath);
          if (idx >= 0) {
            nextFiles[idx] = {
              ...nextFiles[idx],
              content: uf.content,
              description: uf.description || nextFiles[idx].description,
            };
          } else {
            const lang: (typeof files)[number]['language'] = safePath.endsWith('.py')
              ? 'python'
              : safePath.endsWith('.ts')
                ? 'typescript'
                : safePath.endsWith('.json')
                  ? 'json'
                  : safePath.endsWith('.yaml') || safePath.endsWith('.yml')
                    ? 'yaml'
                    : safePath.endsWith('.md')
                      ? 'markdown'
                      : safePath.includes('.env')
                        ? 'env'
                        : 'text';
            nextFiles.push({
              path: safePath,
              language: lang,
              content: uf.content,
              description: uf.description || 'File tambahan hasil modifikasi AI.',
            });
          }
          updatedPaths.push(safePath);
        }

        if (updatedPaths.length > 0) {
          mergedFiles = nextFiles;
          codeUpdateSummary = {
            updatedPaths,
            addedToolName: data.addedCustomTool?.name,
            summary:
              data.codeUpdateSummaryText ||
              `Berhasil memperbarui ${updatedPaths.join(', ')}.`,
          };
        }
      }

      res.json({
        reply: data.reply || 'Selesai.',
        mode: mergedFiles ? 'code_update' : data.mode || 'chat',
        toolCalls: normalizedToolCalls.length > 0 ? normalizedToolCalls : undefined,
        updatedFiles: mergedFiles,
        codeUpdateSummary,
        addedCustomTool: data.addedCustomTool,
      });
    } catch (err) {
      const { status, message: errMsg } = extractErrorMessage(err);
      res.status(status).json({ error: errMsg });
    }
  });

  // POST /api/generate — Generate / refine full Google Ads MCP Server project files with Gemini
  app.post('/api/generate', async (req: Request, res: Response) => {
    const parsed = generateRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Konfigurasi proyek tidak valid.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { config, customInstruction, existingFiles } = parsed.data;
    const isPython = config.sdk === 'python';
    const requiredFileNames = isPython
      ? [
          'google_ads_mcp.py',
          'google-ads.yaml.example',
          '.env.example',
          'requirements.txt',
          'claude_desktop_config.json',
          'README.md',
        ]
      : [
          'src/index.ts',
          'package.json',
          'tsconfig.json',
          '.env.example',
          'claude_desktop_config.json',
          'README.md',
        ];

    const systemInstruction = `Anda adalah staff engineer spesialis Model Context Protocol (MCP) dan Google Ads API.
Tugas Anda menghasilkan kode proyek lengkap \`${config.projectName}\` yang bersih, aman, siap dijalankan, dan siap dipasang di GitHub (tanpa placeholder "// ... kode lainnya").

SPESIFIKASI WAJIB:
- Bahasa & SDK: ${isPython ? 'Python FastMCP (mcp.server.fastmcp) + official google-ads library' : 'TypeScript @modelcontextprotocol/sdk + google-ads-api + zod'}
- Transport: ${config.transport === 'stdio' ? 'stdio (lokal Desktop/CLI)' : 'Streamable HTTP / SSE (remote)'}
- Autentikasi: DEVELOPER_TOKEN, CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN${config.mccSupport ? ', dan LOGIN_CUSTOMER_ID (MCC support)' : ''} via environment variables ${isPython ? '/ google-ads.yaml' : ''}.
- Konversi Micros: ${config.autoConvertMicros ? `WAJIB mengonversi metrics.cost_micros, metrics.average_cpc, dan metrik micros lainnya (dibagi 1.000.000) menjadi nilai mata uang ${config.currencyCode} yang akurat.` : 'Kembalikan nilai raw micros.'}
- Mode Read-Only: ${config.readOnlyMode ? 'AKTIF (blokir semua operasi mutasi di add_campaign_negative_keywords dan create_paused_rsa_ad).' : 'Nonaktif (mutasi terkontrol diizinkan; status RSA wajib PAUSED).'}
- 6 MCP Tools WAJIB ada di dalam kode:
  1. list_accessible_customers
  2. execute_gaql_report(customer_id, gaql_query) — validasi ketat HANYA mengizinkan kueri SELECT (blokir MUTATE/DELETE/UPDATE/INSERT/DROP/ALTER/komentar SQL/multi-statement).
  3. find_wasted_spend_search_terms(customer_id, days) — query search_term_view cost_micros > 0 & conversions = 0.
  4. audit_keyword_quality_score(customer_id, campaign_id) — query ad_group_criterion & quality_info (quality_score, creative_quality_score, post_click_quality_score, search_predicted_ctr).
  5. add_campaign_negative_keywords(customer_id, campaign_id, keywords, match_type) — EXACT atau PHRASE.
  6. create_paused_rsa_ad(customer_id, ad_group_id, headlines, descriptions, final_urls) — validasi Headline <= 30 karakter (3-15), Description <= 90 karakter (2-4), dan WAJIB status PAUSED.
${config.customTools.length > 0 ? `- Sertakan pula custom tools berikut: ${config.customTools.map((t) => `${t.name} (${t.description})`).join('; ')}` : ''}
${customInstruction ? `- Instruksi tambahan pengguna: ${customInstruction}` : ''}

Daftar file wajib yang harus dihasilkan: ${requiredFileNames.join(', ')}.
Jangan menyertakan kredensial/API key nyata.`;

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        system_instruction: systemInstruction,
        input: `Hasilkan seluruh file proyek ${config.projectName} dengan konfigurasi di atas.${
          existingFiles && existingFiles.length > 0 && config.customTools.length > 0
            ? `\n\nPertahankan logika custom tools yang sudah ada dari file utama saat ini:\n${(existingFiles[0]?.content || '').slice(0, 6000)}`
            : ''
        }`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              files: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    path: { type: 'string' },
                    language: {
                      type: 'string',
                      enum: ['python', 'typescript', 'json', 'yaml', 'markdown', 'env', 'text'],
                    },
                    content: { type: 'string' },
                    description: { type: 'string' },
                  },
                  required: ['path', 'language', 'content', 'description'],
                },
              },
            },
            required: ['summary', 'files'],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '{}';
      const data = safeParseJson<{
        summary?: string;
        files?: Array<{
          path: string;
          language: 'python' | 'typescript' | 'json' | 'yaml' | 'markdown' | 'env' | 'text';
          content: string;
          description: string;
        }>;
      }>(rawText, {});

      if (!data.files || data.files.length === 0) {
        res.status(502).json({
          error: 'Gemini tidak mengembalikan daftar file proyek yang valid. Coba ulangi.',
        });
        return;
      }

      res.json({
        summary: data.summary || `Proyek ${config.projectName} berhasil diperbarui.`,
        files: data.files,
      });
    } catch (err) {
      const { status, message: errMsg } = extractErrorMessage(err);
      res.status(status).json({ error: errMsg });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GoogleAds MCP Builder server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
