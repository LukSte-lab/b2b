#!/usr/bin/env python3
"""Sign in to Garmin once and print the OAuth token JSON.

Run this on your own machine. Cloudflare Workers cannot complete Garmin's
browser login (it needs TLS impersonation). The Worker only refreshes the
token this script prints and then calls connectapi.

Stdout is the token. Do not commit it, and delete the file after loading it
into D1.
"""

from __future__ import annotations

import json
import os
import sys
import traceback


def fail(code: str, message: str) -> None:
    json.dump({"error": code, "message": message}, sys.stderr)
    sys.stderr.write("\n")
    raise SystemExit(2)


def main() -> None:
    email = os.environ.get("GARMIN_EMAIL", "").strip()
    password = os.environ.get("GARMIN_PASSWORD", "").strip()
    token_dir = os.environ.get("GARMIN_TOKEN_DIR", os.path.join(os.getcwd(), "data", "garmin"))
    if not email or not password:
        fail("config", "Set GARMIN_EMAIL and GARMIN_PASSWORD in the environment for this command.")

    try:
        from garminconnect import (
            Garmin,
            GarminConnectAuthenticationError,
            GarminConnectTooManyRequestsError,
        )
    except Exception as exc:
        fail("config", f"garminconnect is not installed ({exc.__class__.__name__}). pip install -r requirements.txt")

    os.makedirs(token_dir, exist_ok=True)
    client = Garmin(email, password, return_on_mfa=True)
    try:
        status, _state = client.login(token_dir)
    except GarminConnectTooManyRequestsError:
        fail("rate", "Garmin blocked the login for now. Wait a few minutes and run this again.")
    except GarminConnectAuthenticationError:
        fail("auth", "Garmin refused the login. Check the account at https://sso.garmin.com.")
    except Exception:
        traceback.print_exc(file=sys.stderr)
        fail("network", "Could not reach Garmin Connect.")

    if status == "needs_mfa":
        fail(
            "mfa",
            "Garmin asked for a verification code. Approve it at https://sso.garmin.com, then run this again.",
        )

    # garminconnect 0.3.21 stores tokens on the inner client (client.dumps is gone).
    inner = getattr(client, "client", None)
    if inner is None or not hasattr(inner, "dumps"):
        fail("config", "garminconnect client has no dumps(); cannot export tokens.")
    data = json.loads(inner.dumps())
    name = getattr(client, "display_name", None)
    if name:
        data["display_name"] = name
    if not data.get("di_token") or not data.get("di_refresh_token") or not data.get("di_client_id"):
        fail("config", "Login finished but token fields were missing.")
    sys.stdout.write(json.dumps(data))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
