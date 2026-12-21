import type { GeneratedFile, ProjectConfig } from '../types.ts';

function generatePythonMain(config: ProjectConfig): string {
  const { transport, mccSupport, autoConvertMicros, readOnlyMode, currencyCode } = config;
  const currencyLabel = currencyCode === 'IDR' ? 'IDR (Rupiah)' : 'USD';

  const microsHelper = autoConvertMicros
    ? `
MICROS_DIVISOR = 1_000_000.0
MICROS_FIELD_NAMES = {
    "cost_micros",
    "average_cpc",
    "average_cpm",
    "cost_per_conversion",
    "cost_per_all_conversions",
    "value_per_conversion",
}


def convert_micros_value(value: Any) -> Optional[float]:
    """Convert Google Ads micros integer/string to standard currency units."""
    if value is None:
        return None
    try:
        return round(float(value) / MICROS_DIVISOR, 2)
    except (TypeError, ValueError):
        return None


def normalize_metrics_dict(payload: Any) -> Any:
    """Recursively convert Google Ads micros fields so LLMs read exact currency amounts."""
    if isinstance(payload, list):
        return [normalize_metrics_dict(item) for item in payload]
    if not isinstance(payload, dict):
        return payload

    normalized: Dict[str, Any] = {}
    for key, val in payload.items():
        if key in MICROS_FIELD_NAMES and isinstance(val, (int, float, str)):
            converted = convert_micros_value(val)
            clean_key = key.replace("_micros", "")
            normalized[clean_key] = converted
            normalized[f"{key}_raw"] = val
            normalized[f"{clean_key}_currency"] = "${currencyCode}"
        elif isinstance(val, (dict, list)):
            normalized[key] = normalize_metrics_dict(val)
        else:
            normalized[key] = val
    return normalized
`
    : `
def normalize_metrics_dict(payload: Any) -> Any:
    """Micros conversion disabled: returns raw Google Ads API metric values."""
    return payload
`;

  const loginCustomerCode = mccSupport
    ? `    login_customer_id = os.getenv("GOOGLE_ADS_LOGIN_CUSTOMER_ID") or os.getenv("LOGIN_CUSTOMER_ID")
    if login_customer_id:
        config["login_customer_id"] = sanitize_customer_id(login_customer_id)`
    : `    # Single-account mode (MCC login_customer_id disabled in builder config)`;

  const readOnlyGuard = readOnlyMode
    ? `READ_ONLY_MODE = True`
    : `READ_ONLY_MODE = os.getenv("GOOGLE_ADS_READ_ONLY", "false").lower() == "true"`;

  const readOnlyCheck = `    if READ_ONLY_MODE:
        return {
            "ok": False,
            "error": "READ_ONLY_MODE aktif. Operasi mutasi diblokir untuk melindungi akun Google Ads produksi.",
        }`;

  const transportRunner =
    transport === 'stdio'
      ? `if __name__ == "__main__":
    mcp.run(transport="stdio")`
      : `if __name__ == "__main__":
    host = os.getenv("MCP_HOST", "127.0.0.1")
    port = int(os.getenv("MCP_PORT", "8000"))
    mcp.settings.host = host
    mcp.settings.port = port
    # Supports Streamable HTTP at /mcp (and SSE fallback via MCP_TRANSPORT=sse)
    selected_transport = os.getenv("MCP_TRANSPORT", "streamable-http")
    mcp.run(transport=selected_transport)`;

  return `"""
Google Ads Model Context Protocol (MCP) Server
Dibangun menggunakan FastMCP + official google-ads Python SDK.

Konfigurasi:
- Transport : ${transport === 'stdio' ? 'stdio (Desktop / CLI Lokal)' : 'Streamable HTTP / SSE (Remote)'}
- MCC Mode  : ${mccSupport ? 'Aktif (LOGIN_CUSTOMER_ID)' : 'Single Account'}
- Micros    : ${autoConvertMicros ? `Auto-konversi / 1.000.000 ke ${currencyLabel}` : 'Raw micros'}
- Keamanan  : ${readOnlyMode ? 'Mode Read-Only Ketat (mutasi diblokir)' : 'Read + Controlled Mutation (RSA wajib PAUSED)'}
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, Dict, List, Literal, Optional
from urllib.parse import urlparse

from dotenv import load_dotenv
from google.ads.googleads.client import GoogleAdsClient
from google.ads.googleads.errors import GoogleAdsException
from google.protobuf.json_format import MessageToDict
from mcp.server.fastmcp import FastMCP

load_dotenv()

${readOnlyGuard}
API_VERSION = os.getenv("GOOGLE_ADS_API_VERSION", "v18")

mcp = FastMCP("${config.projectName}")

FORBIDDEN_GAQL_TOKENS = (
    "MUTATE",
    "INSERT",
    "UPDATE",
    "DELETE",
    "DROP",
    "ALTER",
    "CREATE",
    "TRUNCATE",
    "GRANT",
    "REVOKE",
)


def sanitize_customer_id(customer_id: str) -> str:
    """Strip hyphens/spaces and validate a 10-digit Google Ads Customer ID."""
    cleaned = re.sub(r"\\D", "", str(customer_id or ""))
    if not cleaned or len(cleaned) != 10:
        raise ValueError(
            f"Customer ID tidak valid: '{customer_id}'. Gunakan 10 digit angka (contoh: 1234567890 atau 123-456-7890)."
        )
    return cleaned


def sanitize_numeric_id(value: str, label: str) -> str:
    """Ensure campaign_id or ad_group_id contains digits only."""
    cleaned = re.sub(r"\\D", "", str(value or ""))
    if not cleaned:
        raise ValueError(f"{label} harus berupa angka yang valid, diterima: '{value}'.")
    return cleaned


def validate_select_gaql(gaql_query: str) -> str:
    """Enforce strict read-only SELECT-only GAQL query validation."""
    if not gaql_query or not isinstance(gaql_query, str):
        raise ValueError("Kueri GAQL tidak boleh kosong.")

    stripped = gaql_query.strip()
    if ";" in stripped:
        raise ValueError("Kueri GAQL tidak boleh mengandung karakter ';' (multi-statement dilarang).")
    if "--" in stripped or "/*" in stripped or "*/" in stripped:
        raise ValueError("Komentar SQL/GAQL tidak diizinkan demi keamanan validasi kueri.")

    upper = stripped.upper()
    if not re.match(r"^SELECT\\s+", upper):
        raise ValueError("Hanya kueri GAQL yang dimulai dengan 'SELECT' yang diizinkan pada execute_gaql_report.")

    for token in FORBIDDEN_GAQL_TOKENS:
        if re.search(rf"\\b{token}\\b", upper):
            raise ValueError(f"Kata kunci terlarang '{token}' terdeteksi. Tool ini bersifat read-only.")

    return stripped


def validate_https_url(raw_url: str) -> str:
    """Validate final URL scheme and host."""
    parsed = urlparse(raw_url.strip())
    if parsed.scheme not in ("https", "http") or not parsed.netloc:
        raise ValueError(f"Final URL tidak valid: '{raw_url}'. Harus diawali https:// atau http://.")
    return raw_url.strip()
${microsHelper}

def get_google_ads_client() -> GoogleAdsClient:
    """Initialize GoogleAdsClient from YAML path or environment variables."""
    yaml_path = os.getenv("GOOGLE_ADS_CONFIGURATION_FILE_PATH")
    if yaml_path and os.path.exists(yaml_path):
        return GoogleAdsClient.load_from_storage(path=yaml_path, version=API_VERSION)

    developer_token = os.getenv("GOOGLE_ADS_DEVELOPER_TOKEN") or os.getenv("DEVELOPER_TOKEN")
    client_id = os.getenv("GOOGLE_ADS_CLIENT_ID") or os.getenv("CLIENT_ID")
    client_secret = os.getenv("GOOGLE_ADS_CLIENT_SECRET") or os.getenv("CLIENT_SECRET")
    refresh_token = os.getenv("GOOGLE_ADS_REFRESH_TOKEN") or os.getenv("REFRESH_TOKEN")

    missing = [
        name
        for name, val in (
            ("DEVELOPER_TOKEN", developer_token),
            ("CLIENT_ID", client_id),
            ("CLIENT_SECRET", client_secret),
            ("REFRESH_TOKEN", refresh_token),
        )
        if not val
    ]
    if missing:
        raise EnvironmentError(
            f"Konfigurasi Google Ads API belum lengkap. Lengkapi env var: {', '.join(missing)} "
            "atau atur GOOGLE_ADS_CONFIGURATION_FILE_PATH ke file google-ads.yaml."
        )

    config: Dict[str, Any] = {
        "developer_token": developer_token,
        "client_id": client_id,
        "client_secret": client_secret,
        "refresh_token": refresh_token,
        "use_proto_plus": True,
    }
${loginCustomerCode}

    return GoogleAdsClient.load_from_dict(config, version=API_VERSION)


def format_google_ads_error(exc: GoogleAdsException) -> Dict[str, Any]:
    """Extract clean diagnostic information from GoogleAdsException."""
    details = []
    for err in exc.failure.errors:
        details.append(
            {
                "message": err.message,
                "error_code": str(err.error_code),
            }
        )
    return {
        "ok": False,
        "request_id": exc.request_id,
        "error": f"Google Ads API error ({exc.error.code().name})",
        "details": details,
    }


def run_gaql_query(customer_id: str, gaql_query: str) -> List[Dict[str, Any]]:
    """Execute GAQL search_stream and return normalized Python dictionaries."""
    cid = sanitize_customer_id(customer_id)
    validated_query = validate_select_gaql(gaql_query)
    client = get_google_ads_client()
    ga_service = client.get_service("GoogleAdsService")

    rows: List[Dict[str, Any]] = []
    stream = ga_service.search_stream(customer_id=cid, query=validated_query)
    for batch in stream:
        for row in batch.results:
            raw_dict = MessageToDict(row._pb, preserving_proto_field_name=True)
            rows.append(normalize_metrics_dict(raw_dict))
    return rows


@mcp.tool()
def list_accessible_customers() -> Dict[str, Any]:
    """Mendaftar semua Google Ads Customer ID yang dapat diakses oleh kredensial OAuth saat ini."""
    try:
        client = get_google_ads_client()
        customer_service = client.get_service("CustomerService")
        response = customer_service.list_accessible_customers()
        resource_names = list(response.resource_names)
        customers = []

        for rname in resource_names:
            cid = rname.split("/")[-1]
            entry: Dict[str, Any] = {"customer_id": cid, "resource_name": rname}
            try:
                ga_service = client.get_service("GoogleAdsService")
                query = (
                    "SELECT customer.id, customer.descriptive_name, customer.currency_code, "
                    "customer.time_zone, customer.manager FROM customer LIMIT 1"
                )
                for batch in ga_service.search_stream(customer_id=cid, query=query):
                    for row in batch.results:
                        entry.update(
                            {
                                "descriptive_name": row.customer.descriptive_name,
                                "currency_code": row.customer.currency_code,
                                "time_zone": row.customer.time_zone,
                                "is_manager_account": bool(row.customer.manager),
                            }
                        )
            except GoogleAdsException:
                entry["note"] = "Detail akun membutuhkan akses langsung atau LOGIN_CUSTOMER_ID MCC."
            customers.append(entry)

        return {"ok": True, "count": len(customers), "customers": customers}
    except GoogleAdsException as exc:
        return format_google_ads_error(exc)
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


@mcp.tool()
def execute_gaql_report(customer_id: str, gaql_query: str) -> Dict[str, Any]:
    """
    Menjalankan kueri GAQL SELECT (strict read-only) pada Customer ID tertentu.
    Contoh: SELECT campaign.id, campaign.name, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date DURING LAST_30_DAYS
    """
    try:
        rows = run_gaql_query(customer_id=customer_id, gaql_query=gaql_query)
        return {
            "ok": True,
            "customer_id": sanitize_customer_id(customer_id),
            "micros_auto_converted": ${autoConvertMicros ? 'True' : 'False'},
            "row_count": len(rows),
            "rows": rows,
        }
    except GoogleAdsException as exc:
        return format_google_ads_error(exc)
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


@mcp.tool()
def find_wasted_spend_search_terms(customer_id: str, days: int = 30) -> Dict[str, Any]:
    """
    Mengambil search_term_view dengan biaya > 0 dan konversi = 0 dalam rentang hari tertentu
    untuk menemukan pemborosan anggaran dan merekomendasikan Negative Keywords.
    """
    try:
        safe_days = max(1, min(int(days), 365))
        date_window = {
            7: "LAST_7_DAYS",
            14: "LAST_14_DAYS",
            30: "LAST_30_DAYS",
        }.get(safe_days)

        if date_window:
            date_clause = f"segments.date DURING {date_window}"
        else:
            from datetime import date, timedelta
            end_dt = date.today()
            start_dt = end_dt - timedelta(days=safe_days)
            date_clause = f"segments.date BETWEEN '{start_dt.isoformat()}' AND '{end_dt.isoformat()}'"

        gaql = f"""
            SELECT
                campaign.id,
                campaign.name,
                ad_group.id,
                ad_group.name,
                search_term_view.search_term,
                search_term_view.status,
                metrics.impressions,
                metrics.clicks,
                metrics.cost_micros,
                metrics.average_cpc,
                metrics.conversions
            FROM search_term_view
            WHERE {date_clause}
              AND metrics.cost_micros > 0
              AND metrics.conversions = 0
            ORDER BY metrics.cost_micros DESC
            LIMIT 100
        """.strip()

        rows = run_gaql_query(customer_id=customer_id, gaql_query=gaql)
        total_wasted = 0.0
        for r in rows:
            metrics = r.get("metrics", {})
            if ${autoConvertMicros ? 'True' : 'False'}:
                total_wasted += float(metrics.get("cost") or 0)
            else:
                total_wasted += float(metrics.get("cost_micros") or 0) / 1_000_000.0

        return {
            "ok": True,
            "customer_id": sanitize_customer_id(customer_id),
            "days": safe_days,
            "currency_code": "${currencyCode}",
            "total_wasted_spend": round(total_wasted, 2),
            "term_count": len(rows),
            "gaql_used": gaql,
            "wasted_search_terms": rows,
        }
    except GoogleAdsException as exc:
        return format_google_ads_error(exc)
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


@mcp.tool()
def audit_keyword_quality_score(customer_id: str, campaign_id: str) -> Dict[str, Any]:
    """
    Mengaudit Quality Score kata kunci pada kampanye tertentu (ad_group_criterion),
    mencakup quality_score, creative_quality_score, post_click_quality_score, dan search_predicted_ctr.
    """
    try:
        safe_campaign_id = sanitize_numeric_id(campaign_id, "campaign_id")
        gaql = f"""
            SELECT
                campaign.id,
                campaign.name,
                ad_group.id,
                ad_group.name,
                ad_group_criterion.criterion_id,
                ad_group_criterion.keyword.text,
                ad_group_criterion.keyword.match_type,
                ad_group_criterion.quality_info.quality_score,
                ad_group_criterion.quality_info.creative_quality_score,
                ad_group_criterion.quality_info.post_click_quality_score,
                ad_group_criterion.quality_info.search_predicted_ctr,
                metrics.impressions,
                metrics.clicks,
                metrics.cost_micros,
                metrics.average_cpc,
                metrics.conversions
            FROM keyword_view
            WHERE campaign.id = {safe_campaign_id}
              AND ad_group_criterion.status = 'ENABLED'
              AND segments.date DURING LAST_30_DAYS
            ORDER BY ad_group_criterion.quality_info.quality_score ASC, metrics.cost_micros DESC
            LIMIT 100
        """.strip()

        rows = run_gaql_query(customer_id=customer_id, gaql_query=gaql)
        low_qs_count = sum(
            1
            for r in rows
            if (r.get("ad_group_criterion", {}).get("quality_info", {}).get("quality_score") or 10) < 7
        )

        return {
            "ok": True,
            "customer_id": sanitize_customer_id(customer_id),
            "campaign_id": safe_campaign_id,
            "keyword_count": len(rows),
            "keywords_below_qs_7": low_qs_count,
            "gaql_used": gaql,
            "keywords": rows,
        }
    except GoogleAdsException as exc:
        return format_google_ads_error(exc)
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


@mcp.tool()
def add_campaign_negative_keywords(
    customer_id: str,
    campaign_id: str,
    keywords: List[str],
    match_type: Literal["EXACT", "PHRASE"] = "PHRASE",
) -> Dict[str, Any]:
    """
    Menambahkan daftar negative keywords (EXACT atau PHRASE) ke tingkat kampanye.
    Dilindungi oleh flag READ_ONLY_MODE.
    """
${readOnlyCheck}

    try:
        cid = sanitize_customer_id(customer_id)
        safe_campaign_id = sanitize_numeric_id(campaign_id, "campaign_id")
        if match_type not in ("EXACT", "PHRASE"):
            raise ValueError("match_type hanya boleh 'EXACT' atau 'PHRASE'.")

        cleaned_keywords = [kw.strip() for kw in keywords if kw and kw.strip()]
        if not cleaned_keywords:
            raise ValueError("Daftar keywords tidak boleh kosong.")
        if len(cleaned_keywords) > 100:
            raise ValueError("Maksimal 100 negative keywords per pemanggilan tool.")

        client = get_google_ads_client()
        campaign_service = client.get_service("CampaignService")
        criterion_service = client.get_service("CampaignCriterionService")
        campaign_resource = campaign_service.campaign_path(cid, safe_campaign_id)
        match_enum = getattr(client.enums.KeywordMatchTypeEnum, match_type)

        operations = []
        for text in cleaned_keywords:
            operation = client.get_type("CampaignCriterionOperation")
            criterion = operation.create
            criterion.campaign = campaign_resource
            criterion.negative = True
            criterion.keyword.text = text
            criterion.keyword.match_type = match_enum
            operations.append(operation)

        response = criterion_service.mutate_campaign_criteria(
            customer_id=cid, operations=operations
        )
        added = [res.resource_name for res in response.results]
        return {
            "ok": True,
            "customer_id": cid,
            "campaign_id": safe_campaign_id,
            "match_type": match_type,
            "added_count": len(added),
            "keywords": cleaned_keywords,
            "resource_names": added,
        }
    except GoogleAdsException as exc:
        return format_google_ads_error(exc)
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


@mcp.tool()
def create_paused_rsa_ad(
    customer_id: str,
    ad_group_id: str,
    headlines: List[str],
    descriptions: List[str],
    final_urls: List[str],
) -> Dict[str, Any]:
    """
    Membuat Responsive Search Ad (RSA) baru yang WAJIB berstatus PAUSED untuk ditinjau terlebih dahulu.
    Validasi:
    - 3 hingga 15 headlines, masing-masing <= 30 karakter.
    - 2 hingga 4 descriptions, masing-masing <= 90 karakter.
    - Minimal 1 final_url yang valid (https:// atau http://).
    """
${readOnlyCheck}

    try:
        cid = sanitize_customer_id(customer_id)
        safe_ad_group_id = sanitize_numeric_id(ad_group_id, "ad_group_id")

        clean_headlines = [h.strip() for h in headlines if h and h.strip()]
        clean_descriptions = [d.strip() for d in descriptions if d and d.strip()]
        clean_urls = [validate_https_url(u) for u in final_urls if u and u.strip()]

        if not (3 <= len(clean_headlines) <= 15):
            raise ValueError(f"RSA wajib memiliki 3–15 headlines (diterima {len(clean_headlines)}).")
        if not (2 <= len(clean_descriptions) <= 4):
            raise ValueError(f"RSA wajib memiliki 2–4 descriptions (diterima {len(clean_descriptions)}).")
        if not clean_urls:
            raise ValueError("Minimal 1 final_url yang valid wajib diisi.")

        too_long_h = [f"'{h}' ({len(h)} kar)" for h in clean_headlines if len(h) > 30]
        if too_long_h:
            raise ValueError(f"Headline melebihi batas 30 karakter: {', '.join(too_long_h)}")

        too_long_d = [f"'{d}' ({len(d)} kar)" for d in clean_descriptions if len(d) > 90]
        if too_long_d:
            raise ValueError(f"Description melebihi batas 90 karakter: {', '.join(too_long_d)}")

        client = get_google_ads_client()
        ad_group_service = client.get_service("AdGroupService")
        ad_group_ad_service = client.get_service("AdGroupAdService")

        operation = client.get_type("AdGroupAdOperation")
        ad_group_ad = operation.create
        ad_group_ad.ad_group = ad_group_service.ad_group_path(cid, safe_ad_group_id)
        # Mandatory safety policy: always create new ads in PAUSED state
        ad_group_ad.status = client.enums.AdGroupAdStatusEnum.PAUSED

        ad = ad_group_ad.ad
        ad.final_urls.extend(clean_urls)

        for text in clean_headlines:
            asset = client.get_type("AdTextAsset")
            asset.text = text
            ad.responsive_search_ad.headlines.append(asset)

        for text in clean_descriptions:
            asset = client.get_type("AdTextAsset")
            asset.text = text
            ad.responsive_search_ad.descriptions.append(asset)

        response = ad_group_ad_service.mutate_ad_group_ads(
            customer_id=cid, operations=[operation]
        )
        resource_name = response.results[0].resource_name
        return {
            "ok": True,
            "customer_id": cid,
            "ad_group_id": safe_ad_group_id,
            "status": "PAUSED",
            "headline_count": len(clean_headlines),
            "description_count": len(clean_descriptions),
            "final_urls": clean_urls,
            "resource_name": resource_name,
        }
    except GoogleAdsException as exc:
        return format_google_ads_error(exc)
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


${transportRunner}
`;
}

function generatePythonYamlExample(config: ProjectConfig): string {
  const loginLine = config.mccSupport
    ? `login_customer_id: 1234567890`
    : `# login_customer_id: 1234567890  # Aktifkan jika memakai akun MCC`;
  return `# Salin file ini menjadi google-ads.yaml dan isi dengan kredensial OAuth2 Google Ads Anda.
# JANGAN commit file google-ads.yaml asli ke GitHub!

developer_token: INSERT_DEVELOPER_TOKEN_HERE
client_id: INSERT_OAUTH2_CLIENT_ID_HERE
client_secret: INSERT_OAUTH2_CLIENT_SECRET_HERE
refresh_token: INSERT_OAUTH2_REFRESH_TOKEN_HERE
${loginLine}
use_proto_plus: True
`;
}

function generatePythonRequirements(config: ProjectConfig): string {
  const base = [
    'mcp[cli]>=1.6.0',
    'google-ads>=25.1.0',
    'python-dotenv>=1.0.1',
    'protobuf>=5.27.0',
  ];
  if (config.transport === 'http') {
    base.push('uvicorn>=0.30.0', 'starlette>=0.38.0');
  }
  return base.join('\n') + '\n';
}

function generateEnvExample(config: ProjectConfig): string {
  const mccLines = config.mccSupport
    ? `LOGIN_CUSTOMER_ID=1234567890\nGOOGLE_ADS_LOGIN_CUSTOMER_ID=1234567890`
    : `# LOGIN_CUSTOMER_ID=1234567890`;

  const transportLines =
    config.transport === 'http'
      ? `\n# Konfigurasi Transport Remote (Streamable HTTP / SSE)\nMCP_TRANSPORT=streamable-http\nMCP_HOST=127.0.0.1\nMCP_PORT=8000`
      : '';

  const sdkSpecific =
    config.sdk === 'python'
      ? `\n# Opsional: gunakan path google-ads.yaml sebagai pengganti env var di atas\n# GOOGLE_ADS_CONFIGURATION_FILE_PATH=./google-ads.yaml\nGOOGLE_ADS_API_VERSION=v18`
      : '';

  return `# Kredensial Google Ads API (JANGAN commit file .env ke GitHub)
DEVELOPER_TOKEN=your_developer_token_here
CLIENT_ID=your_oauth_client_id.apps.googleusercontent.com
CLIENT_SECRET=your_oauth_client_secret
REFRESH_TOKEN=your_oauth_refresh_token
${mccLines}

# Keamanan Server
GOOGLE_ADS_READ_ONLY=${config.readOnlyMode ? 'true' : 'false'}${sdkSpecific}${transportLines}
`;
}

function generateClaudeDesktopConfig(config: ProjectConfig): string {
  if (config.transport === 'http') {
    return JSON.stringify(
      {
        mcpServers: {
          [config.projectName]: {
            url: 'http://127.0.0.1:8000/mcp',
            transport: 'streamable-http',
          },
        },
      },
      null,
      2
    );
  }

  const envBlock: Record<string, string> = {
    DEVELOPER_TOKEN: 'YOUR_DEVELOPER_TOKEN',
    CLIENT_ID: 'YOUR_CLIENT_ID',
    CLIENT_SECRET: 'YOUR_CLIENT_SECRET',
    REFRESH_TOKEN: 'YOUR_REFRESH_TOKEN',
    GOOGLE_ADS_READ_ONLY: config.readOnlyMode ? 'true' : 'false',
  };
  if (config.mccSupport) {
    envBlock.LOGIN_CUSTOMER_ID = '1234567890';
  }

  if (config.sdk === 'python') {
    return JSON.stringify(
      {
        mcpServers: {
          [config.projectName]: {
            command: 'python3',
            args: ['/ABSOLUTE/PATH/TO/google_ads_mcp.py'],
            env: envBlock,
          },
        },
      },
      null,
      2
    );
  }

  return JSON.stringify(
    {
      mcpServers: {
        [config.projectName]: {
          command: 'node',
          args: ['/ABSOLUTE/PATH/TO/dist/index.js'],
          env: envBlock,
        },
      },
    },
    null,
    2
  );
}

function generateTypescriptMain(config: ProjectConfig): string {
  const { transport, mccSupport, autoConvertMicros, readOnlyMode, currencyCode } = config;
  const currencyLabel = currencyCode === 'IDR' ? 'IDR (Rupiah)' : 'USD';

  const microsHelper = autoConvertMicros
    ? `
const MICROS_DIVISOR = 1_000_000;
const MICROS_FIELDS = new Set([
  'cost_micros',
  'average_cpc',
  'average_cpm',
  'cost_per_conversion',
  'cost_per_all_conversions',
  'value_per_conversion',
]);

function normalizeMetrics<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => normalizeMetrics(item)) as T;
  }
  if (input === null || typeof input !== 'object') {
    return input;
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (MICROS_FIELDS.has(key) && (typeof value === 'number' || typeof value === 'string')) {
      const numeric = Number(value);
      const converted = Number.isFinite(numeric) ? Number((numeric / MICROS_DIVISOR).toFixed(2)) : null;
      const cleanKey = key.replace('_micros', '');
      out[cleanKey] = converted;
      out[\`\${key}_raw\`] = value;
      out[\`\${cleanKey}_currency\`] = '${currencyCode}';
    } else if (typeof value === 'object' && value !== null) {
      out[key] = normalizeMetrics(value);
    } else {
      out[key] = value;
    }
  }
  return out as T;
}
`
    : `
function normalizeMetrics<T>(input: T): T {
  return input;
}
`;

  const loginCustomerField = mccSupport
    ? `    ...(process.env.LOGIN_CUSTOMER_ID || process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID
      ? { login_customer_id: sanitizeCustomerId(process.env.LOGIN_CUSTOMER_ID || process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || '') }
      : {}),`
    : `    // Single-account mode (MCC login_customer_id disabled)`;

  const httpImport =
    transport === 'http'
      ? `import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';`
      : `import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';`;

  const bootstrapCode =
    transport === 'http'
      ? `async function main(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/mcp', async (req, res) => {
    const server = createMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', server: '${config.projectName}' });
  });

  const host = process.env.MCP_HOST || '127.0.0.1';
  const port = Number(process.env.MCP_PORT || '8000');
  app.listen(port, host, () => {
    console.error(\`[${config.projectName}] Streamable HTTP MCP berjalan di http://\${host}:\${port}/mcp\`);
  });
}`
      : `async function main(): Promise<void> {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[${config.projectName}] Berjalan pada transport stdio.');
}`;

  return `/**
 * Google Ads Model Context Protocol (MCP) Server (TypeScript)
 * SDK: @modelcontextprotocol/sdk + google-ads-api + zod
 *
 * Transport : ${transport === 'stdio' ? 'stdio (Desktop / CLI Lokal)' : 'Streamable HTTP / SSE (Remote)'}
 * MCC Mode  : ${mccSupport ? 'Aktif (LOGIN_CUSTOMER_ID)' : 'Single Account'}
 * Micros    : ${autoConvertMicros ? `Auto-konversi / 1.000.000 ke ${currencyLabel}` : 'Raw micros'}
 * Keamanan  : ${readOnlyMode ? 'Mode Read-Only Ketat' : 'Read + Controlled Mutation (RSA wajib PAUSED)'}
 */

import 'dotenv/config';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
${httpImport}
import { GoogleAdsApi, enums } from 'google-ads-api';
import { z } from 'zod';

const READ_ONLY_MODE = ${readOnlyMode ? 'true' : "process.env.GOOGLE_ADS_READ_ONLY === 'true'"};

const FORBIDDEN_GAQL_TOKENS = [
  'MUTATE',
  'INSERT',
  'UPDATE',
  'DELETE',
  'DROP',
  'ALTER',
  'CREATE',
  'TRUNCATE',
  'GRANT',
  'REVOKE',
];

function sanitizeCustomerId(customerId: string): string {
  const cleaned = String(customerId || '').replace(/\\D/g, '');
  if (cleaned.length !== 10) {
    throw new Error(\`Customer ID tidak valid: '\${customerId}'. Gunakan 10 digit angka.\`);
  }
  return cleaned;
}

function sanitizeNumericId(value: string, label: string): string {
  const cleaned = String(value || '').replace(/\\D/g, '');
  if (!cleaned) {
    throw new Error(\`\${label} harus berupa angka yang valid.\`);
  }
  return cleaned;
}

function validateSelectGaql(gaqlQuery: string): string {
  const trimmed = String(gaqlQuery || '').trim();
  if (!trimmed) {
    throw new Error('Kueri GAQL tidak boleh kosong.');
  }
  if (trimmed.includes(';')) {
    throw new Error("Multi-statement (';') tidak diizinkan.");
  }
  if (trimmed.includes('--') || trimmed.includes('/*') || trimmed.includes('*/')) {
    throw new Error('Komentar SQL/GAQL tidak diizinkan.');
  }
  const upper = trimmed.toUpperCase();
  if (!/^SELECT\\s+/.test(upper)) {
    throw new Error("Hanya kueri 'SELECT' yang diizinkan pada execute_gaql_report.");
  }
  for (const token of FORBIDDEN_GAQL_TOKENS) {
    if (new RegExp(\`\\\\b\${token}\\\\b\`).test(upper)) {
      throw new Error(\`Kata kunci terlarang '\${token}' terdeteksi pada kueri GAQL.\`);
    }
  }
  return trimmed;
}

function validateHttpUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(\`Final URL harus menggunakan https:// atau http://: \${rawUrl}\`);
  }
  return parsed.toString();
}
${microsHelper}

function createGoogleAdsApi(): GoogleAdsApi {
  const clientId = process.env.CLIENT_ID || process.env.GOOGLE_ADS_CLIENT_ID;
  const clientSecret = process.env.CLIENT_SECRET || process.env.GOOGLE_ADS_CLIENT_SECRET;
  const developerToken = process.env.DEVELOPER_TOKEN || process.env.GOOGLE_ADS_DEVELOPER_TOKEN;

  if (!clientId || !clientSecret || !developerToken) {
    throw new Error('Env var CLIENT_ID, CLIENT_SECRET, dan DEVELOPER_TOKEN wajib diisi.');
  }

  return new GoogleAdsApi({
    client_id: clientId,
    client_secret: clientSecret,
    developer_token: developerToken,
  });
}

function getCustomer(customerId: string) {
  const refreshToken = process.env.REFRESH_TOKEN || process.env.GOOGLE_ADS_REFRESH_TOKEN;
  if (!refreshToken) {
    throw new Error('Env var REFRESH_TOKEN wajib diisi.');
  }
  const api = createGoogleAdsApi();
  return api.Customer({
    customer_id: sanitizeCustomerId(customerId),
    refresh_token: refreshToken,
${loginCustomerField}
  });
}

function asJsonResult(payload: unknown, isError = false) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

function createMcpServer(): McpServer {
  const server = new McpServer({
    name: '${config.projectName}',
    version: '1.0.0',
  });

  // 1. list_accessible_customers
  server.tool(
    'list_accessible_customers',
    'Mendaftar semua Google Ads Customer ID yang terhubung dengan kredensial OAuth saat ini.',
    {},
    async () => {
      try {
        const refreshToken = process.env.REFRESH_TOKEN || process.env.GOOGLE_ADS_REFRESH_TOKEN;
        if (!refreshToken) {
          throw new Error('Env var REFRESH_TOKEN wajib diisi.');
        }
        const api = createGoogleAdsApi();
        const response = await api.listAccessibleCustomers(refreshToken);
        const customers = response.resource_names.map((resourceName) => ({
          resource_name: resourceName,
          customer_id: resourceName.split('/').pop() || '',
        }));
        return asJsonResult({ ok: true, count: customers.length, customers });
      } catch (err) {
        return asJsonResult({ ok: false, error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
  );

  // 2. execute_gaql_report
  server.tool(
    'execute_gaql_report',
    'Menjalankan kueri GAQL SELECT (strict read-only) pada akun Google Ads.',
    {
      customer_id: z.string().describe('10-digit Google Ads Customer ID (contoh: 1234567890)'),
      gaql_query: z.string().describe('Kueri GAQL yang dimulai dengan SELECT'),
    },
    async ({ customer_id, gaql_query }) => {
      try {
        const safeQuery = validateSelectGaql(gaql_query);
        const customer = getCustomer(customer_id);
        const rawRows = await customer.query(safeQuery);
        const rows = normalizeMetrics(rawRows);
        return asJsonResult({
          ok: true,
          customer_id: sanitizeCustomerId(customer_id),
          micros_auto_converted: ${autoConvertMicros ? 'true' : 'false'},
          row_count: rows.length,
          rows,
        });
      } catch (err) {
        return asJsonResult({ ok: false, error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
  );

  // 3. find_wasted_spend_search_terms
  server.tool(
    'find_wasted_spend_search_terms',
    'Mengambil search_term_view dengan biaya > 0 dan konversi = 0 untuk rekomendasi Negative Keywords.',
    {
      customer_id: z.string().describe('10-digit Google Ads Customer ID'),
      days: z.number().int().min(1).max(365).default(30).describe('Rentang hari analisis (default 30)'),
    },
    async ({ customer_id, days }) => {
      try {
        const dateWindow =
          days === 7 ? 'LAST_7_DAYS' : days === 14 ? 'LAST_14_DAYS' : days === 30 ? 'LAST_30_DAYS' : null;
        let dateClause: string;
        if (dateWindow) {
          dateClause = \`segments.date DURING \${dateWindow}\`;
        } else {
          const end = new Date();
          const start = new Date(end.getTime() - days * 86_400_000);
          dateClause = \`segments.date BETWEEN '\${start.toISOString().slice(0, 10)}' AND '\${end.toISOString().slice(0, 10)}'\`;
        }

        const gaql = \`
          SELECT
            campaign.id,
            campaign.name,
            ad_group.id,
            ad_group.name,
            search_term_view.search_term,
            search_term_view.status,
            metrics.impressions,
            metrics.clicks,
            metrics.cost_micros,
            metrics.average_cpc,
            metrics.conversions
          FROM search_term_view
          WHERE \${dateClause}
            AND metrics.cost_micros > 0
            AND metrics.conversions = 0
          ORDER BY metrics.cost_micros DESC
          LIMIT 100
        \`.trim();

        const customer = getCustomer(customer_id);
        const rawRows = await customer.query(gaql);
        const rows = normalizeMetrics(rawRows) as Array<Record<string, any>>;
        const totalWasted = rows.reduce((acc, row) => {
          const cost = ${autoConvertMicros ? 'Number(row?.metrics?.cost || 0)' : 'Number(row?.metrics?.cost_micros || 0) / 1_000_000'};
          return acc + (Number.isFinite(cost) ? cost : 0);
        }, 0);

        return asJsonResult({
          ok: true,
          customer_id: sanitizeCustomerId(customer_id),
          days,
          currency_code: '${currencyCode}',
          total_wasted_spend: Number(totalWasted.toFixed(2)),
          term_count: rows.length,
          gaql_used: gaql,
          wasted_search_terms: rows,
        });
      } catch (err) {
        return asJsonResult({ ok: false, error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
  );

  // 4. audit_keyword_quality_score
  server.tool(
    'audit_keyword_quality_score',
    'Mengambil ad_group_criterion beserta quality_score, creative_quality_score, post_click_quality_score, dan search_predicted_ctr.',
    {
      customer_id: z.string().describe('10-digit Google Ads Customer ID'),
      campaign_id: z.string().describe('ID kampanye numerik'),
    },
    async ({ customer_id, campaign_id }) => {
      try {
        const safeCampaignId = sanitizeNumericId(campaign_id, 'campaign_id');
        const gaql = \`
          SELECT
            campaign.id,
            campaign.name,
            ad_group.id,
            ad_group.name,
            ad_group_criterion.criterion_id,
            ad_group_criterion.keyword.text,
            ad_group_criterion.keyword.match_type,
            ad_group_criterion.quality_info.quality_score,
            ad_group_criterion.quality_info.creative_quality_score,
            ad_group_criterion.quality_info.post_click_quality_score,
            ad_group_criterion.quality_info.search_predicted_ctr,
            metrics.impressions,
            metrics.clicks,
            metrics.cost_micros,
            metrics.average_cpc,
            metrics.conversions
          FROM keyword_view
          WHERE campaign.id = \${safeCampaignId}
            AND ad_group_criterion.status = 'ENABLED'
            AND segments.date DURING LAST_30_DAYS
          ORDER BY ad_group_criterion.quality_info.quality_score ASC, metrics.cost_micros DESC
          LIMIT 100
        \`.trim();

        const customer = getCustomer(customer_id);
        const rawRows = await customer.query(gaql);
        const rows = normalizeMetrics(rawRows) as Array<Record<string, any>>;
        const belowSeven = rows.filter(
          (row) => Number(row?.ad_group_criterion?.quality_info?.quality_score ?? 10) < 7
        ).length;

        return asJsonResult({
          ok: true,
          customer_id: sanitizeCustomerId(customer_id),
          campaign_id: safeCampaignId,
          keyword_count: rows.length,
          keywords_below_qs_7: belowSeven,
          gaql_used: gaql,
          keywords: rows,
        });
      } catch (err) {
        return asJsonResult({ ok: false, error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
  );

  // 5. add_campaign_negative_keywords
  server.tool(
    'add_campaign_negative_keywords',
    'Menambahkan negative keywords (EXACT atau PHRASE) ke kampanye.',
    {
      customer_id: z.string().describe('10-digit Google Ads Customer ID'),
      campaign_id: z.string().describe('ID kampanye numerik'),
      keywords: z.array(z.string().min(1)).min(1).max(100).describe('Daftar kata kunci negatif'),
      match_type: z.enum(['EXACT', 'PHRASE']).default('PHRASE').describe('Tipe pencocokan negatif'),
    },
    async ({ customer_id, campaign_id, keywords, match_type }) => {
      if (READ_ONLY_MODE) {
        return asJsonResult(
          { ok: false, error: 'READ_ONLY_MODE aktif. Penambahan negative keywords diblokir.' },
          true
        );
      }
      try {
        const cid = sanitizeCustomerId(customer_id);
        const safeCampaignId = sanitizeNumericId(campaign_id, 'campaign_id');
        const customer = getCustomer(cid);
        const matchEnum =
          match_type === 'EXACT' ? enums.KeywordMatchType.EXACT : enums.KeywordMatchType.PHRASE;

        const operations = keywords.map((kw) => ({
          campaign: \`customers/\${cid}/campaigns/\${safeCampaignId}\`,
          negative: true,
          keyword: {
            text: kw.trim(),
            match_type: matchEnum,
          },
        }));

        const response = await customer.campaignCriteria.create(operations);
        return asJsonResult({
          ok: true,
          customer_id: cid,
          campaign_id: safeCampaignId,
          match_type,
          added_count: response.results.length,
          keywords,
          resource_names: response.results.map((r) => r.resource_name),
        });
      } catch (err) {
        return asJsonResult({ ok: false, error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
  );

  // 6. create_paused_rsa_ad
  server.tool(
    'create_paused_rsa_ad',
    'Membuat Responsive Search Ad baru yang WAJIB berstatus PAUSED (Headline <= 30 kar, Description <= 90 kar).',
    {
      customer_id: z.string().describe('10-digit Google Ads Customer ID'),
      ad_group_id: z.string().describe('ID ad group numerik'),
      headlines: z
        .array(z.string().min(1).max(30, 'Headline maksimal 30 karakter'))
        .min(3, 'Minimal 3 headlines')
        .max(15, 'Maksimal 15 headlines'),
      descriptions: z
        .array(z.string().min(1).max(90, 'Description maksimal 90 karakter'))
        .min(2, 'Minimal 2 descriptions')
        .max(4, 'Maksimal 4 descriptions'),
      final_urls: z.array(z.string().url()).min(1, 'Minimal 1 final URL'),
    },
    async ({ customer_id, ad_group_id, headlines, descriptions, final_urls }) => {
      if (READ_ONLY_MODE) {
        return asJsonResult(
          { ok: false, error: 'READ_ONLY_MODE aktif. Pembuatan iklan RSA diblokir.' },
          true
        );
      }
      try {
        const cid = sanitizeCustomerId(customer_id);
        const safeAdGroupId = sanitizeNumericId(ad_group_id, 'ad_group_id');
        const safeUrls = final_urls.map(validateHttpUrl);
        const customer = getCustomer(cid);

        const response = await customer.adGroupAds.create([
          {
            ad_group: \`customers/\${cid}/adGroups/\${safeAdGroupId}\`,
            status: enums.AdGroupAdStatus.PAUSED,
            ad: {
              final_urls: safeUrls,
              responsive_search_ad: {
                headlines: headlines.map((text) => ({ text: text.trim() })),
                descriptions: descriptions.map((text) => ({ text: text.trim() })),
              },
            },
          },
        ]);

        return asJsonResult({
          ok: true,
          customer_id: cid,
          ad_group_id: safeAdGroupId,
          status: 'PAUSED',
          headline_count: headlines.length,
          description_count: descriptions.length,
          final_urls: safeUrls,
          resource_name: response.results[0]?.resource_name,
        });
      } catch (err) {
        return asJsonResult({ ok: false, error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
  );

  return server;
}

${bootstrapCode}

main().catch((err) => {
  console.error('Fatal MCP error:', err);
  process.exit(1);
});
`;
}

function generateTypescriptPackageJson(config: ProjectConfig): string {
  const deps: Record<string, string> = {
    '@modelcontextprotocol/sdk': '^1.12.0',
    'google-ads-api': '^19.1.0',
    dotenv: '^16.4.7',
    zod: '^3.24.2',
  };
  const devDeps: Record<string, string> = {
    '@types/node': '^22.14.0',
    typescript: '^5.8.2',
  };
  if (config.transport === 'http') {
    deps.express = '^4.21.2';
    devDeps['@types/express'] = '^5.0.0';
  }
  return JSON.stringify(
    {
      name: config.projectName,
      version: '1.0.0',
      description: 'Model Context Protocol (MCP) Server for Google Ads API',
      type: 'module',
      main: 'dist/index.js',
      scripts: {
        build: 'tsc',
        start: 'node dist/index.js',
        dev: 'tsc && node dist/index.js',
      },
      dependencies: deps,
      devDependencies: devDeps,
    },
    null,
    2
  );
}

function generateTypescriptTsConfig(): string {
  return JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        outDir: 'dist',
        rootDir: 'src',
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
      },
      include: ['src/**/*'],
    },
    null,
    2
  );
}

function generateReadme(config: ProjectConfig): string {
  const isPython = config.sdk === 'python';
  const transportLabel =
    config.transport === 'stdio' ? 'stdio (Desktop / CLI Lokal)' : 'Streamable HTTP / SSE (Remote)';
  const setupBlock = isPython
    ? `\`\`\`bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# atau gunakan YAML:
cp google-ads.yaml.example google-ads.yaml
python3 google_ads_mcp.py
\`\`\``
    : `\`\`\`bash
npm install
cp .env.example .env
npm run build
npm start
\`\`\``;

  return `# ${config.projectName}

Server Model Context Protocol (MCP) siap pakai untuk **Google Ads API** yang dibangun dengan ${
    isPython ? 'Python `FastMCP` + library resmi `google-ads`' : 'TypeScript `@modelcontextprotocol/sdk` + `google-ads-api` + `zod`'
  }.

## Konfigurasi Proyek
- **SDK**: ${isPython ? 'Python (FastMCP + google-ads)' : 'TypeScript (MCP SDK + google-ads-api + zod)'}
- **Transport**: ${transportLabel}
- **Multi-Akun MCC**: ${config.mccSupport ? 'Aktif (`LOGIN_CUSTOMER_ID`)' : 'Single Account'}
- **Konversi Micros**: ${
    config.autoConvertMicros
      ? `Otomatis dibagi \`1.000.000\` ke ${config.currencyCode} agar pembacaan biaya LLM akurat`
      : 'Raw micros (tidak dikonversi)'
  }
- **Mode Keamanan**: ${
    config.readOnlyMode ? 'Mode Read-Only Ketat (semua mutasi diblokir)' : 'Read + Controlled Mutation (RSA wajib PAUSED)'
  }

## Daftar MCP Tools
1. \`list_accessible_customers\` — Menampilkan seluruh Customer ID yang dapat diakses kredensial OAuth.
2. \`execute_gaql_report(customer_id, gaql_query)\` — Menjalankan kueri GAQL \`SELECT\` dengan validasi ketat read-only.
3. \`find_wasted_spend_search_terms(customer_id, days)\` — Audit \`search_term_view\` dengan biaya > 0 dan konversi = 0.
4. \`audit_keyword_quality_score(customer_id, campaign_id)\` — Audit Quality Score, Creative Quality, Landing Page Experience, dan Expected CTR.
5. \`add_campaign_negative_keywords(customer_id, campaign_id, keywords, match_type)\` — Menambah negative keyword (\`EXACT\` atau \`PHRASE\`).
6. \`create_paused_rsa_ad(customer_id, ad_group_id, headlines, descriptions, final_urls)\` — Membuat Responsive Search Ad baru berstatus \`PAUSED\` dengan validasi karakter (Headline <= 30, Description <= 90).

## Instalasi Cepat
${setupBlock}

## Integrasi Claude Desktop
Salin isi file \`claude_desktop_config.json\` ke lokasi konfigurasi Claude Desktop Anda dan sesuaikan path absolut serta kredensial OAuth Google Ads API.

## Kredensial yang Diperlukan
- \`DEVELOPER_TOKEN\`
- \`CLIENT_ID\`
- \`CLIENT_SECRET\`
- \`REFRESH_TOKEN\`
${config.mccSupport ? '- `LOGIN_CUSTOMER_ID` (ID akun Manager / MCC tanpa tanda hubung)' : ''}

> **Catatan Keamanan**: Jangan pernah meng-commit file \`.env\` atau \`google-ads.yaml\` berisi kredensial asli ke repositori publik.
`;
}

export function generateDefaultProjectFiles(config: ProjectConfig): GeneratedFile[] {
  if (config.sdk === 'python') {
    return [
      {
        path: 'google_ads_mcp.py',
        language: 'python',
        content: generatePythonMain(config),
        description: 'Server utama FastMCP lengkap dengan 6 tools Google Ads API & validasi GAQL.',
      },
      {
        path: 'google-ads.yaml.example',
        language: 'yaml',
        content: generatePythonYamlExample(config),
        description: 'Template konfigurasi YAML resmi library google-ads.',
      },
      {
        path: '.env.example',
        language: 'env',
        content: generateEnvExample(config),
        description: 'Daftar environment variables autentikasi OAuth2 & MCC.',
      },
      {
        path: 'requirements.txt',
        language: 'text',
        content: generatePythonRequirements(config),
        description: 'Dependensi Python yang dibutuhkan server MCP.',
      },
      {
        path: 'claude_desktop_config.json',
        language: 'json',
        content: generateClaudeDesktopConfig(config),
        description: 'Konfigurasi integrasi siap pakai untuk Claude Desktop.',
      },
      {
        path: 'README.md',
        language: 'markdown',
        content: generateReadme(config),
        description: 'Panduan instalasi, daftar tools, dan keamanan.',
      },
    ];
  }

  return [
    {
      path: 'src/index.ts',
      language: 'typescript',
      content: generateTypescriptMain(config),
      description: 'Server utama TypeScript MCP SDK lengkap dengan Zod schema & 6 tools Google Ads API.',
    },
    {
      path: 'package.json',
      language: 'json',
      content: generateTypescriptPackageJson(config),
      description: 'Manifes proyek Node.js dan dependensi MCP SDK.',
    },
    {
      path: 'tsconfig.json',
      language: 'json',
      content: generateTypescriptTsConfig(),
      description: 'Konfigurasi kompiler TypeScript ES2022 NodeNext.',
    },
    {
      path: '.env.example',
      language: 'env',
      content: generateEnvExample(config),
      description: 'Daftar environment variables autentikasi OAuth2 & MCC.',
    },
    {
      path: 'claude_desktop_config.json',
      language: 'json',
      content: generateClaudeDesktopConfig(config),
      description: 'Konfigurasi integrasi siap pakai untuk Claude Desktop.',
    },
    {
      path: 'README.md',
      language: 'markdown',
      content: generateReadme(config),
      description: 'Panduan instalasi, daftar tools, dan keamanan.',
    },
  ];
}
