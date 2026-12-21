import type {
  ChatApiRequest,
  ChatApiResponse,
  LocalEndpointConfig,
} from '../types.ts';

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL Endpoint Lokal tidak valid. Contoh: http://localhost:11434/v1');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL Endpoint Lokal harus menggunakan skema http:// atau https://');
  }
  return trimmed;
}

export async function callLocalOpenAiEndpoint(
  endpoint: LocalEndpointConfig,
  payload: ChatApiRequest
): Promise<ChatApiResponse> {
  const baseUrl = normalizeBaseUrl(endpoint.baseUrl);
  const url = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`;

  const entryFile = payload.config.sdk === 'python' ? 'google_ads_mcp.py' : 'src/index.ts';
  const mainFile = payload.files.find((f) => f.path === entryFile);

  const systemPrompt = `Anda adalah arsitek Google Ads MCP Server dan spesialis PPC Performance Marketing senior.
Jawab selalu dalam Bahasa Indonesia yang jelas, praktis, dan terstruktur.

Konfigurasi server aktif:
- SDK: ${payload.config.sdk}
- Transport: ${payload.config.transport}
- MCC Support: ${payload.config.mccSupport}
- Auto-Convert Micros: ${payload.config.autoConvertMicros} (${payload.config.currencyCode})
- Read-Only Mode: ${payload.config.readOnlyMode}
- File utama: ${entryFile}

ATURAN FORMAT OUTPUT:
Kembalikan JSON valid dengan skema:
{
  "reply": "Penjelasan Markdown ringkas dan bernilai tinggi dalam Bahasa Indonesia",
  "mode": "audit" | "code_update" | "chat",
  "toolCalls": [
    {
      "toolName": "nama_tool_mcp",
      "description": "tujuan pemanggilan",
      "arguments": {},
      "gaqlQuery": "SELECT ... (opsional)",
      "isMutation": false,
      "simulatedResponse": {
        "summary": "ringkasan hasil simulasi",
        "microsNote": "contoh konversi micros -> mata uang",
        "rows": [{ "kolom": "nilai" }],
        "jsonPayload": {}
      }
    }
  ],
  "addedCustomTool": null,
  "updatedMainFileContent": "kode file utama lengkap jika user meminta perubahan kode, atau null jika hanya simulasi audit"
}

Jika user meminta menambahkan tool baru atau memodifikasi kode, kembalikan isi lengkap terbaru pada updatedMainFileContent tanpa placeholder.
Jika user meminta simulasi audit kampanye, sertakan toolCalls lengkap dengan kueri GAQL valid, simulasi respons JSON yang realistis (dengan angka cost_micros dibagi 1.000.000), lalu berikan rekomendasi optimasi konkret pada reply.

Ringkasan file ${entryFile} saat ini (maks 9000 karakter):
${(mainFile?.content || '').slice(0, 9000)}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (endpoint.apiKey && endpoint.apiKey.trim()) {
    headers.Authorization = `Bearer ${endpoint.apiKey.trim()}`;
  }

  const messages = [
    { role: 'system', content: systemPrompt },
    ...payload.history.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: 'user', content: payload.message },
  ];

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: endpoint.model.trim() || 'llama3.1',
      messages,
      temperature: 0.3,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Endpoint lokal gagal (${response.status}): ${errText || 'Periksa CORS (OLLAMA_ORIGINS=*) dan pastikan server berjalan.'}`
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content?.trim() || '';

  // Try parsing structured JSON if returned by local model; otherwise fall back cleanly to plain reply
  const cleaned = rawContent
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as {
      reply?: string;
      mode?: 'chat' | 'code_update' | 'audit';
      toolCalls?: ChatApiResponse['toolCalls'];
      updatedMainFileContent?: string | null;
      addedCustomTool?: ChatApiResponse['addedCustomTool'];
    };

    const result: ChatApiResponse = {
      reply: parsed.reply || rawContent,
      mode: parsed.mode || 'chat',
      toolCalls: Array.isArray(parsed.toolCalls) ? parsed.toolCalls : undefined,
      addedCustomTool: parsed.addedCustomTool || undefined,
    };

    if (parsed.updatedMainFileContent && mainFile) {
      result.updatedFiles = payload.files.map((f) =>
        f.path === entryFile ? { ...f, content: parsed.updatedMainFileContent! } : f
      );
      result.codeUpdateSummary = {
        updatedPaths: [entryFile],
        addedToolName: parsed.addedCustomTool?.name,
        summary: `File ${entryFile} diperbarui melalui Endpoint Lokal (${endpoint.model}).`,
      };
      result.mode = 'code_update';
    }

    return result;
  } catch {
    return {
      reply: rawContent || 'Tidak ada respons teks dari endpoint lokal.',
      mode: 'chat',
    };
  }
}
