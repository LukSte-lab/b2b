#!/usr/bin/env python3
"""Pull Garmin Connect activities and daily wellness as JSON on stdout.

Credentials come from GARMIN_EMAIL and GARMIN_PASSWORD. OAuth tokens are
cached in GARMIN_TOKEN_DIR (default /data/garmin) so later runs reuse them.
Never prints the email or password.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import traceback


def fail(code: str, message: str) -> None:
    json.dump({"error": code, "message": message}, sys.stdout)
    sys.stdout.write("\n")
    raise SystemExit(2)


def num(value):
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number:
        return None
    return number


def weight_kg(value):
    grams = num(value)
    if grams is None:
        return None
    # Connect stores body mass in grams.
    if grams > 300:
        return round(grams / 1000, 2)
    return round(grams, 2)


def fat_pct(value):
    fat = num(value)
    if fat is None:
        return None
    if 0 < fat <= 1:
        return round(fat * 100, 1)
    return round(fat, 1)


def activity_row(raw: dict) -> dict | None:
    activity_id = raw.get("activityId")
    start = str(raw.get("startTimeLocal") or "")
    if not activity_id or len(start) < 10:
        return None
    type_info = raw.get("activityType") or {}
    type_key = type_info.get("typeKey") if isinstance(type_info, dict) else str(type_info)
    return {
        "id": str(activity_id),
        "name": raw.get("activityName") or type_key or "Activity",
        "typeKey": type_key or "other",
        "date": start[:10],
        "durationSec": num(raw.get("duration") if raw.get("duration") is not None else raw.get("elapsedDuration")),
        "distanceM": num(raw.get("distance")),
        "avgHr": num(raw.get("averageHR")),
        "maxHr": num(raw.get("maxHR")),
        "speedMps": num(raw.get("averageSpeed")),
        "calories": num(raw.get("calories")),
        "aerobicTe": num(raw.get("aerobicTrainingEffect")),
        "anaerobicTe": num(raw.get("anaerobicTrainingEffect")),
        "trainingLoad": num(raw.get("activityTrainingLoad")),
    }


def sleep_fields(raw) -> tuple:
    dto = (raw or {}).get("dailySleepDTO") if isinstance(raw, dict) else None
    if not isinstance(dto, dict):
        return None, None
    seconds = num(dto.get("sleepTimeSeconds"))
    hours = round(seconds / 3600, 2) if seconds else None
    scores = dto.get("sleepScores") or {}
    overall = scores.get("overall") if isinstance(scores, dict) else None
    score = num(overall.get("value")) if isinstance(overall, dict) else num(overall)
    return hours, score


def hrv_value(raw):
    summary = (raw or {}).get("hrvSummary") if isinstance(raw, dict) else None
    if not isinstance(summary, dict):
        return None
    return num(summary.get("lastNightAvg") or summary.get("weeklyAvg"))


def readiness_value(raw):
    if isinstance(raw, list):
        raw = raw[0] if raw else None
    if not isinstance(raw, dict):
        return None
    return num(raw.get("score") or raw.get("trainingReadinessScore"))


def resting_hr(summary, rhr):
    if isinstance(summary, dict) and summary.get("restingHeartRate") is not None:
        return num(summary.get("restingHeartRate"))
    if isinstance(rhr, dict):
        return num(rhr.get("restingHeartRate") or rhr.get("value"))
    return None


def body_by_date(raw) -> dict:
    found = {}
    items = []
    if isinstance(raw, dict):
        items = raw.get("dateWeightList") or raw.get("bodyComposition") or []
    if isinstance(raw, list):
        items = raw
    if not isinstance(items, list):
        return found
    for item in items:
        if not isinstance(item, dict):
            continue
        date = str(item.get("calendarDate") or item.get("date") or "")[:10]
        if len(date) != 10:
            continue
        found[date] = {
            "weightKg": weight_kg(item.get("weight") if item.get("weight") is not None else item.get("weightInGrams")),
            "bodyFatPct": fat_pct(item.get("bodyFat") if item.get("bodyFat") is not None else item.get("bodyFatPercentage")),
        }
    return found


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--since", required=True)
    parser.add_argument("--until", required=True)
    parser.add_argument("--wellness", default="")
    args = parser.parse_args()

    email = os.environ.get("GARMIN_EMAIL", "").strip()
    password = os.environ.get("GARMIN_PASSWORD", "").strip()
    token_dir = os.environ.get("GARMIN_TOKEN_DIR", "/data/garmin")
    if not email or not password:
        fail("config", "Garmin is not configured. Set GARMIN_EMAIL and GARMIN_PASSWORD.")

    try:
        from garminconnect import (
            Garmin,
            GarminConnectAuthenticationError,
            GarminConnectTooManyRequestsError,
        )
    except Exception as exc:  # pragma: no cover - image should have the package
        fail("config", f"garminconnect is not installed ({exc.__class__.__name__}).")

    os.makedirs(token_dir, exist_ok=True)
    client = Garmin(email, password, return_on_mfa=True)
    try:
        status, _state = client.login(token_dir)
    except GarminConnectTooManyRequestsError:
        fail("rate", "Garmin blocked the login for now. Wait a few minutes, then use Sync now. Saved tokens will be used next time.")
    except GarminConnectAuthenticationError as exc:
        text = str(exc)
        lowered = text.lower()
        if "locked" in lowered or "sso.garmin.com" in lowered:
            fail("auth", "Garmin refused the login. Check the account at https://sso.garmin.com, then Sync now.")
        fail("auth", "Garmin rejected the saved session and the password login. Check GARMIN_EMAIL and GARMIN_PASSWORD.")
    except Exception:
        traceback.print_exc(file=sys.stderr)
        fail("network", "Could not reach Garmin Connect.")

    if status == "needs_mfa":
        fail(
            "mfa",
            "Garmin asked for a verification code. Approve the login on your phone or at https://sso.garmin.com, then use Sync now.",
        )

    try:
        raw_activities = client.get_activities_by_date(args.since, args.until)
    except GarminConnectTooManyRequestsError:
        fail("rate", "Garmin rate-limited the activity request. The next hourly sync will try again.")
    except Exception:
        traceback.print_exc(file=sys.stderr)
        fail("network", "Signed in, but the activity download failed.")

    if isinstance(raw_activities, dict):
        raw_activities = raw_activities.get("activities") or raw_activities.get("activityList") or []
    activities = []
    for raw in raw_activities or []:
        row = activity_row(raw)
        if row and row["date"] >= args.since:
            activities.append(row)

    wellness_dates = [part for part in args.wellness.split(",") if part]
    bodies = {}
    if wellness_dates:
        try:
            bodies = body_by_date(client.get_body_composition(wellness_dates[0], wellness_dates[-1]))
        except Exception:
            bodies = {}

    wellness = []
    for day in wellness_dates:
        entry = {
            "date": day,
            "sleepHours": None,
            "sleepScore": None,
            "hrv": None,
            "readiness": None,
            "restingHr": None,
            "weightKg": (bodies.get(day) or {}).get("weightKg"),
            "bodyFatPct": (bodies.get(day) or {}).get("bodyFatPct"),
        }
        try:
            hours, score = sleep_fields(client.get_sleep_data(day))
            entry["sleepHours"] = hours
            entry["sleepScore"] = score
        except Exception:
            pass
        try:
            entry["hrv"] = hrv_value(client.get_hrv_data(day))
        except Exception:
            pass
        try:
            entry["readiness"] = readiness_value(client.get_training_readiness(day))
        except Exception:
            pass
        try:
            summary = client.get_user_summary(day)
        except Exception:
            summary = None
        try:
            rhr = client.get_rhr_day(day)
        except Exception:
            rhr = None
        entry["restingHr"] = resting_hr(summary, rhr)
        if any(entry[key] is not None for key in ("sleepHours", "sleepScore", "hrv", "readiness", "restingHr", "weightKg", "bodyFatPct")):
            wellness.append(entry)

    json.dump({"activities": activities, "wellness": wellness}, sys.stdout)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
