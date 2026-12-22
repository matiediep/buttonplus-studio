"""Verify the collection projection from Home Assistant's calendar service."""
from datetime import date, datetime
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch
from zoneinfo import ZoneInfo

from custom_components.buttonplus_studio.waste_schedule import PREFIX, WasteSchedule
from custom_components.buttonplus_studio.notification_commands import encode

from custom_components.buttonplus_studio.values import binding_value, wire_text

class WasteScheduleTest(IsolatedAsyncioTestCase):
    """Test the known Home Assistant calendar shape and bounded read policy."""

    async def test_reads_only_the_requested_week_and_reuses_one_projection(self):
        """Use one calendar read for future rows and both reminder days."""
        entity = "calendar.waste_test"
        date_time = datetime(2026, 12, 11, 12, tzinfo=ZoneInfo("Europe/Amsterdam"))
        service = AsyncMock(return_value={entity: {"events": [
            {"start": "2026-12-11", "summary": "Papier"},
            {"start": "2026-12-12", "summary": "Mini Recyclagepark"},
            {"start": "2026-12-12", "summary": "PMD"},
            {"start": "2026-12-15", "summary": "GFT"},
            {"start": "2026-12-19", "summary": "Huisvuil"},
        ]}})
        hass = SimpleNamespace(services=SimpleNamespace(async_call=service),
                               loop=SimpleNamespace(time=lambda: 1.0))
        studio = SimpleNamespace(hass=hass, settings=lambda: {"dateTime": {"langCode": "nl"}})
        waste = WasteSchedule(studio)
        source = PREFIX + entity
        waste.sources = lambda: {source: ("Afvalkalender", entity)}
        with patch("custom_components.buttonplus_studio.waste_schedule.dt_util.now", return_value=date_time):
            values = await waste.readings([source + "|waste-label-1", source + "|waste-icon-2"])
            rows, message, available = (await waste.projections([source]))[source]
        self.assertEqual(values[source + "|waste-label-1"]["value"], "PMD")
        self.assertEqual(values[source + "|waste-icon-2"]["value"], "gft")
        self.assertEqual([rows.get(f"waste-day-{i}") for i in range(4)],
                         ["zaterdag", "zaterdag", "dinsdag", None])
        self.assertTrue(available)
        self.assertEqual(message, [("today", "Papier", "Vandaag ophaling · Papier"), ("tomorrow", "PMD", "Morgen ophaling · PMD")])
        service.assert_awaited_once_with(
            "calendar", "get_events",
            {"start_date_time": "2026-12-11T00:00:00+01:00", "end_date_time": "2026-12-19T00:00:00+01:00"},
            target={"entity_id": entity}, blocking=True, return_response=True,
        )

    def test_empty_waste_rows_stay_blank_on_the_wire(self):
        """Keep a missing waste label blank while preserving normal missing-value indicators."""
        source = PREFIX + "calendar.waste_test"
        row = {"source": source + "|waste-label-4"}
        self.assertEqual(wire_text(binding_value(row, {"value": ""}, {}, [])), b"\xc2\xa0")
        self.assertEqual(binding_value(row, {"value": "Papier"}, {}, []), "Papier")
        self.assertEqual(binding_value({"source": "sensor.room|state"}, {}, {}, []), "—")

    async def test_calendars_normalize_dates_and_day_words_in_home_assistant_time(self):
        """Resolve relative starts and preserve the local day of dated events."""
        entity = "calendar.waste_test"
        now = datetime(2026, 12, 31, 23, 45, tzinfo=ZoneInfo("Europe/Amsterdam"))
        service = AsyncMock(return_value={entity: {"events": [
            {"start": "2026-12-31T23:15:00Z", "summary": "PMD"},
            {"start": " vandaag ", "summary": "GFT"},
            {"start": "MORGEN", "summary": "Papier"},
            {"start": "overmorgen", "summary": "Glas"},
            {"start": "2027-01-03", "summary": "Vandaag"},
            {"start": "morgen misschien", "summary": "Onbekend"},
            {"start": "2027-02-31", "summary": "Ongeldige datum"},
        ]}})
        waste = WasteSchedule(SimpleNamespace(hass=SimpleNamespace(services=SimpleNamespace(async_call=service))))
        self.assertEqual(await waste._events(entity, now), [
            (date(2027, 1, 1), "PMD"),
            (date(2026, 12, 31), "GFT"),
            (date(2027, 1, 1), "Papier"),
            (date(2027, 1, 2), "Glas"),
            (date(2027, 1, 3), "Vandaag"),
        ])

    async def test_rad_uses_absolute_dates_and_recovers_custom_sensor_formats(self):
        """Prefer exact dates, recover formatted dates and resolve relative states."""
        now = datetime(2026, 12, 31, 23, 45, tzinfo=ZoneInfo("Europe/Amsterdam"))
        states = {
            "sensor.rad_hw_afval_gft": SimpleNamespace(state="02-01-2027", attributes={
                "last_update": "30-12-2026 10:00", "next_pickup_in_days": 2,
            }),
            "sensor.rad_hw_afval_pmd": SimpleNamespace(state="vr 01 jan", attributes={
                "last_update": "30-12-2026 10:00", "next_pickup_in_days": 2,
            }),
            "sensor.rad_hw_afval_oud_papier": SimpleNamespace(state="Morgen", attributes={}),
            "sensor.rad_hw_afval_restafval": SimpleNamespace(state="unavailable", attributes={
                "last_update": "31-12-2026 10:00", "next_pickup_in_days": 1,
            }),
        }
        hass = SimpleNamespace(states=states, loop=SimpleNamespace(time=lambda: 1.0))
        waste = WasteSchedule(SimpleNamespace(hass=hass, settings=lambda: {"dateTime": {"langCode": "nl"}}))
        self.assertEqual(await waste._events(None, now), [
            (date(2027, 1, 2), "GFT"),
            (date(2027, 1, 1), "PMD"),
            (date(2027, 1, 1), "Papier"),
        ])
        source = PREFIX + "rad-afval"
        waste.sources = lambda: {source: ("RAD", None)}
        with patch("custom_components.buttonplus_studio.waste_schedule.dt_util.now", return_value=now):
            rows, message, available = (await waste.projections([source]))[source]
        self.assertTrue(available)
        self.assertEqual([rows[f"waste-label-{i}"] for i in range(3)], ["PMD", "Papier", "GFT"])
        self.assertEqual(message, [("tomorrow", "PMD", "Morgen ophaling · PMD"),
                                   ("tomorrow", "Papier", "Morgen ophaling · Papier")])

    async def test_unavailable_calendar_preserves_reminder_across_restart(self):
        """Keep the saved panel notification during an outage and clear it after recovery."""
        source = PREFIX + "calendar.waste_test"
        panel = "panel"
        studio = SimpleNamespace(hass=None, automation=object(), data={
            "panels": {panel: {"firmware": "0.3.329"}},
            "applied": {panel: {"values": [{"source": source + "|waste-label-0"}]}},
        })
        failed_read = ({"waste-status": "Bron niet beschikbaar"}, [], False)
        empty_calendar = ({"waste-status": "Geen bekende ophalingen"}, [], True)
        restarted = WasteSchedule(studio)
        restarted.projections = AsyncMock(side_effect=[{source: failed_read}, {source: empty_calendar}])
        with patch("custom_components.buttonplus_studio.waste_schedule.update_notification", new_callable=AsyncMock) as send:
            await restarted.reminders()
            send.assert_not_awaited()
            await restarted.reminders()
            self.assertEqual(send.await_args.args[2], "remove_notification")

    async def test_reminder_uses_each_panels_confirmed_template(self):
        """Apply the three modes and the legacy default using the same read."""
        source = PREFIX + "calendar.waste_test"
        modes = {"before": "tomorrow", "day": "today", "both": "both", "legacy": None}
        applied = {
            panel: {
                "values": [{"source": source + "|waste-label-0"}],
                "state": {
                    "panels": [{"id": panel, "pages": [{"enabled": True, "templateId": "waste"}]}],
                    "pageTemplates": [{"id": "waste", "kind": "waste", "device": source,
                                       **({"notificationDays": mode} if mode else {})}],
                },
            } for panel, mode in modes.items()
        }
        studio = SimpleNamespace(hass=None, automation=object(), data={
            "panels": {panel: {"firmware": "0.3.335"} for panel in modes}, "applied": applied,
        })
        schedule = WasteSchedule(studio)
        schedule.projections = AsyncMock(return_value={
            source: ({}, [("today", "Papier", "Vandaag ophaling · Papier"), ("tomorrow", "PMD", "Morgen ophaling · PMD")], True),
        })
        now = datetime(2026, 12, 12, 0, 0, tzinfo=ZoneInfo("Europe/Amsterdam"))
        with (patch("custom_components.buttonplus_studio.waste_schedule.dt_util.now", return_value=now),
              patch("custom_components.buttonplus_studio.waste_schedule.update_notification", new_callable=AsyncMock) as send):
            await schedule.reminders()
            sends = [call.args for call in send.await_args_list if call.args[2] == "upsert_notification"]
            self.assertEqual([(panel, fields["text"], fields["color"]) for _, panel, _, fields in sends], [
                ("before", "Morgen ophaling · PMD", "orange"), ("day", "Vandaag ophaling · Papier", "blue"),
                ("both", "Vandaag ophaling · Papier", "blue"), ("both", "Morgen ophaling · PMD", "orange"),
                ("legacy", "Morgen ophaling · PMD", "orange"),
            ])
            self.assertTrue(all(fields["expires_at"] == int(datetime(
                2026, 12, 13, tzinfo=now.tzinfo).timestamp()) for _, _, _, fields in sends))
            send.reset_mock()
            await schedule.reminders()
            send.assert_not_awaited()

    async def test_waste_colors_and_removal(self):
        """Keep same-colour pickups separate and update only changed slots."""
        source = PREFIX + "calendar.waste_test"
        template = {"id": "w", "kind": "waste", "device": source, "notificationColors": {"paper": "indigo"}}
        state = {"pageTemplates": [template], "panels": [{"id": "p", "pages": [{"enabled": True, "templateId": "w"}]}]}
        studio = SimpleNamespace(hass=None, automation=object(), data={
            "panels": {"p": {"firmware": "0.3.335"}},
            "applied": {"p": {"values": [{"source": source + "|waste-label-0"}], "state": state}},
        })
        schedule = WasteSchedule(studio)
        rows = [("tomorrow", label, "Morgen · " + label) for label in
                ("GFT", "Kerstbomen", "KCA", "Restafval", "Papier", "Plastic", "Onbekend", "Glas", "Textiel")]
        schedule.projections = AsyncMock(return_value={source: ({}, rows, True)})
        with patch("custom_components.buttonplus_studio.waste_schedule.update_notification", new_callable=AsyncMock) as send:
            await schedule.reminders()
            fields = [call.args[3] for call in send.await_args_list if call.args[2] == "upsert_notification"]
            self.assertEqual(len({entry["notification_id"] for entry in fields}), len(rows))
            self.assertEqual([entry["color"] for entry in fields], [
                "green", "green", "red", "charcoal", "indigo", "orange", "green", "yellow", "purple"])
            send.reset_mock()
            template["notificationColors"]["paper"] = "cyan"
            rows.pop()
            await schedule.reminders()
            self.assertEqual(send.await_count, 2)
            self.assertEqual(send.await_args_list[0].args[3]["color"], "cyan")
            self.assertEqual(send.await_args.args[2:], ("remove_notification", {"notification_id": fields[-1]["notification_id"]}))

    def test_expiring_reminder_has_a_separate_wire_operation(self):
        """Preserve the previous operation and add the UTC expiration to the new one."""
        fields = {"notification_id": "waste", "text": "PMD", "color": "green"}
        self.assertEqual(encode("upsert_notification", fields, now=1000), b"\x01\x05waste\x06PMD")
        self.assertEqual(encode("upsert_notification", {**fields, "expires_at": 2000}, now=1000),
                         b"\x05\x05waste\x06\xd0\x07\x00\x00PMD")
