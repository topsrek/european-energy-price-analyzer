"""Main source SMARD.de and its energy-charts.info backup (no network access)."""

import logging
import sys
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import build_interval_dataset  # noqa: E402
import smard_downloader  # noqa: E402
import smart_batch_downloader as sbd  # noqa: E402

DAY = date(2026, 12, 25)
DAY_START = datetime(2026, 12, 24, 23, tzinfo=timezone.utc)
WEEK_MS = 7 * 86400 * 1000
WEEK = int(datetime(2026, 12, 20, 23, tzinfo=timezone.utc).timestamp()) * 1000


class SmardSourceTest(unittest.TestCase):
    def setUp(self):
        logging.disable(logging.CRITICAL)
        self.addCleanup(logging.disable, logging.NOTSET)
        patcher = mock.patch("time.sleep")
        patcher.start()
        self.addCleanup(patcher.stop)

    def serve(self, energy_charts_status=503, smard_status=200):
        """SMARD has prices up to the end of DAY; Energy-Charts has 9.0 for all of DAY."""
        self.urls = []

        def get(_session, url, **_kwargs):
            self.urls.append(url)
            response = mock.Mock(headers={}, status_code=200)
            status = smard_status if "smard.de" in url else energy_charts_status
            if status != 200:
                response.raise_for_status.side_effect = requests.exceptions.HTTPError(
                    response=mock.Mock(status_code=status)
                )
            elif "energy-charts" in url:
                times = [int(DAY_START.timestamp()) + 900 * i for i in range(96)]
                response.json.return_value = {"unix_seconds": times, "price": [9.0] * 96}
            elif "index_" in url:
                response.json.return_value = {"timestamps": [WEEK - WEEK_MS, WEEK]}
            else:
                last = (DAY_START + timedelta(days=1)).timestamp() * 1000
                times = range(WEEK, WEEK + WEEK_MS, 900_000)
                response.json.return_value = {
                    "series": [[t, float(i % 4) if t < last else None] for i, t in enumerate(times)]
                }
            return response

        patcher = mock.patch.object(requests.Session, "get", autospec=True, side_effect=get)
        patcher.start()
        self.addCleanup(patcher.stop)

    def hourly(self):
        downloader = mock.Mock(country_code="FR", downloader=sbd.EnergyPriceDownloader("FR"))
        return sbd.SmartBatchDownloader.download_window(downloader, DAY, DAY)

    def test_hourly_uses_smard_first(self):
        self.serve()
        records = dict(self.hourly())
        for hour in range(24):
            self.assertEqual(records[DAY_START + timedelta(hours=hour)], 1.5)
        self.assertEqual(max(records), DAY_START + timedelta(hours=23))
        self.assertEqual(len(self.urls), 2)  # the index and only the week that is needed
        self.assertIn(f"/254/DE-LU/254_DE-LU_quarterhour_{WEEK}.json", self.urls[1])

    def test_interval_uses_smard_first(self):
        self.serve()
        records = dict(build_interval_dataset.fetch_interval_records("AT", DAY, DAY))
        for quarter in range(96):
            self.assertEqual(records[DAY_START + timedelta(minutes=15 * quarter)], quarter % 4)
        self.assertEqual(max(records), DAY_START + timedelta(hours=23, minutes=45))

    def test_energy_charts_is_used_when_smard_fails(self):
        self.serve(energy_charts_status=200, smard_status=503)
        self.assertEqual(self.hourly(), [(DAY_START + timedelta(hours=i), 9.0) for i in range(24)])
        records = build_interval_dataset.fetch_interval_records("AT", DAY, DAY)
        self.assertEqual([price for _, price in records], [9.0] * 96)

    def test_both_sources_down_is_still_a_failure(self):
        self.serve(smard_status=503)
        self.assertIsNone(self.hourly())
        with self.assertRaises(RuntimeError):
            build_interval_dataset.fetch_interval_records("AT", DAY, DAY)

    def test_ranges_before_quarter_hours_are_not_served(self):
        self.serve()
        self.assertIsNone(smard_downloader.download_smard_prices("AT", date(2025, 9, 30), DAY))
        self.assertEqual(self.urls, [])


if __name__ == "__main__":
    unittest.main()
