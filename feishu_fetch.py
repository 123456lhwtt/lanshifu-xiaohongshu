#!/usr/bin/env python3
"""Fetch Feishu/Lark document content via Open API.

Usage:
    python3 feishu_fetch.py "https://xxx.feishu.cn/wiki/YYAV..."
    python3 feishu_fetch.py "https://xxx.feishu.cn/docx/doxcn..."

Credentials are read from .env file in the same directory:
    FEISHU_APP_ID=xxx
    FEISHU_APP_SECRET=xxx
"""

import json
import os
import re
import sys
import time
import urllib.request
import urllib.error

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TOKEN_CACHE = os.path.join(SCRIPT_DIR, ".feishu_token_cache")
BASE_URL = "https://open.feishu.cn/open-apis"


def load_credentials():
    """Load App ID and App Secret from .env file."""
    env_path = os.path.join(SCRIPT_DIR, ".env")
    creds = {}
    try:
        with open(env_path, "r") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    key, _, value = line.partition("=")
                    creds[key.strip()] = value.strip().strip('"').strip("'")
    except FileNotFoundError:
        print("ERROR: .env file not found. Create one with FEISHU_APP_ID and FEISHU_APP_SECRET.",
              file=sys.stderr)
        sys.exit(1)
    return creds


def get_tenant_token(app_id, app_secret):
    """Get tenant_access_token, using cache if not expired."""
    # Try cached token
    try:
        with open(TOKEN_CACHE, "r") as f:
            cache = json.load(f)
            if cache.get("expires_at", 0) > time.time() + 60:
                return cache["token"]
    except (FileNotFoundError, json.JSONDecodeError, KeyError):
        pass

    # Request new token
    url = f"{BASE_URL}/auth/v3/tenant_access_token/internal/"
    data = json.dumps({"app_id": app_id, "app_secret": app_secret}).encode()
    req = urllib.request.Request(url, data=data, method="POST")
    req.add_header("Content-Type", "application/json; charset=utf-8")

    try:
        with urllib.request.urlopen(req) as resp:
            result = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        print(f"ERROR: Failed to get access token: {e.code} {e.reason}",
              file=sys.stderr)
        body = e.read().decode()
        print(f"  Response: {body}", file=sys.stderr)
        sys.exit(1)

    if result.get("code") != 0:
        print(f"ERROR: Auth failed: [{result.get('code')}] {result.get('msg')}",
              file=sys.stderr)
        sys.exit(1)

    token = result["tenant_access_token"]
    expires_in = result.get("expire", 7200)

    # Cache token
    with open(TOKEN_CACHE, "w") as f:
        json.dump({
            "token": token,
            "expires_at": time.time() + expires_in
        }, f)

    return token


def api_get(url_path, token):
    """Send authenticated GET request to Feishu API."""
    url = f"{BASE_URL}{url_path}"
    req = urllib.request.Request(url, method="GET")
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Content-Type", "application/json; charset=utf-8")

    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        print(f"ERROR: API request failed [{e.code}]: {body}", file=sys.stderr)
        sys.exit(1)


def parse_url(url):
    """Parse Feishu URL, return (type, token).

    Supported formats:
        https://xxx.feishu.cn/docx/{document_id}
        https://xxx.feishu.cn/wiki/{wiki_token}
    """
    # Wiki URL
    wiki_match = re.search(r'/wiki/([A-Za-z0-9_-]+)', url)
    if wiki_match:
        return ("wiki", wiki_match.group(1))

    # Docx URL
    docx_match = re.search(r'/docx/([A-Za-z0-9_-]+)', url)
    if docx_match:
        return ("docx", docx_match.group(1))

    print("ERROR: Cannot parse Feishu URL. Expected /docx/ or /wiki/ in URL.",
          file=sys.stderr)
    sys.exit(1)


def fetch_wiki(token, wiki_token):
    """Resolve wiki token to document token, then fetch raw content."""
    # Step 1: Resolve wiki node to get actual document token
    url_path = f"/wiki/v2/spaces/get_node?token={wiki_token}"
    result = api_get(url_path, token)

    if result.get("code") != 0:
        print(f"ERROR: Wiki API failed: [{result.get('code')}] {result.get('msg')}",
              file=sys.stderr)
        sys.exit(1)

    node = result.get("data", {}).get("node", {})
    obj_token = node.get("obj_token", "")
    obj_type = node.get("obj_type", "")
    title = node.get("title", "")

    if not obj_token:
        print(f"ERROR: Wiki node has no obj_token. obj_type={obj_type}",
              file=sys.stderr)
        sys.exit(1)

    if obj_type == "docx":
        return fetch_docx_raw(token, obj_token, title)
    elif obj_type == "doc":
        return fetch_doc_raw(token, obj_token, title)
    else:
        print(f"NOTE: Wiki node type is '{obj_type}', attempting to read as docx...",
              file=sys.stderr)
        return fetch_docx_raw(token, obj_token, title)


def fetch_docx_raw(token, document_id, title=""):
    """Fetch raw text content of a docx document."""
    url_path = f"/docx/v1/documents/{document_id}/raw_content"
    result = api_get(url_path, token)

    if result.get("code") != 0:
        print(f"ERROR: Docx API failed: [{result.get('code')}] {result.get('msg')}",
              file=sys.stderr)
        sys.exit(1)

    content = result.get("data", {}).get("content", "")
    if title:
        print(f"# {title}\n")
    print(content)


def fetch_doc_raw(token, document_id, title=""):
    """Fetch content of an old-format doc."""
    url_path = f"/doc/v2/documents/{document_id}/raw_content"
    result = api_get(url_path, token)

    if result.get("code") != 0:
        print(f"ERROR: Doc API failed: [{result.get('code')}] {result.get('msg')}",
              file=sys.stderr)
        sys.exit(1)

    content = result.get("data", {}).get("content", "")
    if title:
        print(f"# {title}\n")
    print(content)


def main():
    if len(sys.argv) < 2:
        print("Usage: python3 feishu_fetch.py <feishu_url>", file=sys.stderr)
        sys.exit(1)

    url = sys.argv[1]
    creds = load_credentials()

    app_id = creds.get("FEISHU_APP_ID", "")
    app_secret = creds.get("FEISHU_APP_SECRET", "")

    if not app_id or not app_secret:
        print("ERROR: FEISHU_APP_ID and FEISHU_APP_SECRET must be set in .env",
              file=sys.stderr)
        sys.exit(1)

    token = get_tenant_token(app_id, app_secret)
    doc_type, doc_token = parse_url(url)

    if doc_type == "wiki":
        fetch_wiki(token, doc_token)
    elif doc_type == "docx":
        fetch_docx_raw(token, doc_token)
    else:
        fetch_docx_raw(token, doc_token)


if __name__ == "__main__":
    main()
