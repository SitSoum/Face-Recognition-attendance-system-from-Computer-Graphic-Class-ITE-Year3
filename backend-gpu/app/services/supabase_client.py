# app/services/supabase_client.py
import logging
import os

import httpx
from dotenv import load_dotenv
from supabase import create_client
from supabase.lib.client_options import SyncClientOptions

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_KEY")

logger = logging.getLogger("uvicorn.error")

# Methods that are safe to send twice. POST and PATCH are left out so a check-in is never recorded twice.
REPEATABLE_METHODS = {"GET", "HEAD", "OPTIONS", "PUT", "DELETE"}
# Errors raised when a pooled connection was already closed by Supabase before the request went out.
STALE_CONNECTION_ERRORS = (httpx.RemoteProtocolError, httpx.ReadError, httpx.WriteError)


class RetryStaleConnectionTransport(httpx.HTTPTransport):
    """Retry a repeatable request once, on a fresh connection, when its pooled connection was dropped."""

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        try:
            return super().handle_request(request)
        except STALE_CONNECTION_ERRORS as error:
            if request.method not in REPEATABLE_METHODS:
                raise
            logger.info("Retrying %s %s after a dropped Supabase connection: %r", request.method, request.url.path, error)
            return super().handle_request(request)


# HTTP/1.1 rather than the library's HTTP/2 default: FastAPI serves requests from several threads, and with
# HTTP/2 they all share one connection, so a single dropped connection failed every request in flight at once.
http_client = httpx.Client(
    transport=RetryStaleConnectionTransport(http2=False),
    timeout=httpx.Timeout(120.0, connect=10.0),
    follow_redirects=True,
)

supabase = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY, options=SyncClientOptions(httpx_client=http_client))
