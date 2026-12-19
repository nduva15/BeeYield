"""
Vercel Serverless wrapper for Shop CEBA AI.
Delegates to backend/app/services/shop_ceba_service.py so serverless and Docker
share one exact implementation of auth, per-user isolation, and the 3-layer financial firewall.
"""

from __future__ import annotations

import os
import sys

_BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend"))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from app.services.shop_ceba_service import (  # noqa: E402, F401
    build_grounded_fallback_reply,
    build_shop_system_prompt,
    classify_intent,
    detect_language,
    detect_sentiment,
    extract_bearer_token,
    extract_topic_tags,
    fetch_user_shop_context,
    get_shop_anon_key,
    get_shop_service_role_key,
    get_shop_supabase_url,
    handle_shop_ceba_chat,
    handle_shop_ceba_context,
    handle_shop_ceba_feedback,
    handle_shop_ceba_options,
    hash_customer_id,
    is_internal_financial_query,
    log_shop_ceba_insight,
    record_shop_ceba_feedback,
    scrub_customer_output,
    scrub_pii_and_financials,
    shop_ceba_cors_headers,
    summarize_context_for_endpoint,
    verify_bearer_token,
)

__all__ = [
    "handle_shop_ceba_options",
    "handle_shop_ceba_context",
    "handle_shop_ceba_chat",
    "handle_shop_ceba_feedback",
    "is_internal_financial_query",
    "scrub_pii_and_financials",
    "scrub_customer_output",
    "fetch_user_shop_context",
    "verify_bearer_token",
    "log_shop_ceba_insight",
    "record_shop_ceba_feedback",
]
