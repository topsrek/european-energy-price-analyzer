"""
Main price source: SMARD.de (Bundesnetzagentur). energy-charts.info is the backup.

SMARD serves the day-ahead prices as static JSON files, one per week, without a token.
"""

import logging
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional, Tuple

import requests

logger = logging.getLogger(__name__)

BASE_URL = "https://www.smard.de/app/chart_data"
REQUEST_TIMEOUT_SECONDS = 30
# Bidding zone -> (SMARD series, SMARD region). France is listed as a neighbour of DE-LU.
SERIES = {
    "AT": (4170, "AT"),
    "DE-LU": (4169, "DE-LU"),
    "FR": (254, "DE-LU"),
}
# Quarter-hour prices exist from this delivery day on; older ranges come from the backup.
FIRST_QUARTER_HOUR_DAY = date(2025, 10, 1)


def download_smard_prices(
    country_code: str, start_date: date, end_date: date
) -> Optional[Tuple[List[int], List[float]]]:
    """Quarter-hour (unix seconds, EUR/MWh) for the market days start_date..end_date.

    Returns None when SMARD cannot serve the range, so the caller uses the backup.
    """
    if country_code not in SERIES or start_date < FIRST_QUARTER_HOUR_DAY:
        return None
    series, region = SERIES[country_code]
    base = f"{BASE_URL}/{series}/{region}"

    # Market days start at 22:00Z (CEST) or 23:00Z (CET). The wider bounds only add an
    # hour of real prices, which the merge dedupes.
    start = datetime.combine(start_date - timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
    window_start = int((start + timedelta(hours=22)).timestamp())
    end = datetime.combine(end_date, datetime.min.time(), tzinfo=timezone.utc)
    window_end = int((end + timedelta(hours=23)).timestamp())

    try:
        with requests.Session() as session:
            def get_json(url: str) -> dict:
                response = session.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
                response.raise_for_status()
                return response.json()

            weeks = sorted(get_json(f"{base}/index_quarterhour.json")["timestamps"])
            prices = {}
            for index, week in enumerate(weeks):
                next_week = weeks[index + 1] if index + 1 < len(weeks) else float("inf")
                if week >= window_end * 1000 or next_week <= window_start * 1000:
                    continue
                payload = get_json(f"{base}/{series}_{region}_quarterhour_{week}.json")
                for milliseconds, price in payload["series"]:
                    timestamp = milliseconds // 1000
                    # Slots that are not published yet are listed with null.
                    if price is not None and window_start <= timestamp < window_end:
                        prices[timestamp] = price
    except (requests.exceptions.RequestException, ValueError, KeyError, TypeError) as exc:
        logger.warning("SMARD download failed for %s %s to %s: %s", country_code, start_date, end_date, exc)
        return None

    if not prices:
        logger.warning("SMARD has no prices for %s %s to %s", country_code, start_date, end_date)
        return None

    logger.info("Downloaded %s SMARD records for %s %s to %s", len(prices), country_code, start_date, end_date)
    timestamps = sorted(prices)
    return timestamps, [prices[timestamp] for timestamp in timestamps]
