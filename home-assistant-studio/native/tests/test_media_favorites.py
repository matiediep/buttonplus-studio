from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from homeassistant.components.media_player import DATA_COMPONENT

from custom_components.buttonplus_studio import media_favorites


class TestMediaFavorites(IsolatedAsyncioTestCase):
    async def test_sonos_favorites_keep_the_folder_type_and_playback_id(self):
        entity = "media_player.sonos"
        folders = list(media_favorites.SONOS_CATEGORIES.items())
        folders.append(("object.item.audioItem.musicTrack", None))
        children = [SimpleNamespace(media_content_type="favorites_folder", media_content_id=kind, can_play=False)
                    for kind, _category in folders]

        async def browse(kind, identifier):
            if kind == "favorites":
                return SimpleNamespace(children=children)
            return SimpleNamespace(children=[SimpleNamespace(
                media_content_type="favorite_item_id", media_content_id=f"FV:2/{identifier}",
                can_play=True, title=identifier, thumbnail=None,
            )])

        player = SimpleNamespace(available=True, async_browse_media=browse)
        component = SimpleNamespace(get_entity=lambda _entity: player)
        hass = SimpleNamespace(data={DATA_COMPONENT: component},
                               services=SimpleNamespace(async_call=AsyncMock()))
        registry = SimpleNamespace(async_get=lambda _entity: SimpleNamespace(platform="sonos", disabled_by=None))

        result = await media_favorites.catalogue(hass, registry, [entity])
        self.assertEqual([(item["id"], item.get("category")) for item in result[entity]["items"]],
                         [(f"FV:2/{kind}", category) for kind, category in folders])
        await media_favorites.play(hass, registry, entity, f"FV%3A2%2F{folders[0][0]}")
        hass.services.async_call.assert_awaited_once_with("media_player", "play_media", {
            "entity_id": entity, "media_content_type": "favorite_item_id",
            "media_content_id": f"FV:2/{folders[0][0]}",
        }, blocking=True)

        children.clear()
        self.assertEqual(await media_favorites.catalogue(hass, registry, [entity]), {entity: {"items": []}})
        player.available = False
        self.assertEqual(await media_favorites.catalogue(hass, registry, [entity]), {entity: None})

    async def test_bluos_catalogue_keeps_types_and_uses_the_original_preset(self):
        entity = "media_player.bluos"
        player_api = SimpleNamespace(base_url="http://192.0.2.42:11000", load_preset=AsyncMock())
        presets = [
            SimpleNamespace(id=1, name="Opaque", url="Spotify:preset:opaque/0"),
            SimpleNamespace(id=2, name="Album", url="/Add?service=Deezer&albumid=42&playnow=1"),
        ]
        player = SimpleNamespace(
            available=True, is_grouped=False, is_leader=False,
            coordinator=SimpleNamespace(player=player_api, data=SimpleNamespace(presets=presets)),
        )
        component = SimpleNamespace(get_entity=lambda _entity: player)
        hass = SimpleNamespace(data={DATA_COMPONENT: component})
        registry = SimpleNamespace(async_get=lambda _entity: SimpleNamespace(platform="bluesound", disabled_by=None))
        saved = media_favorites.bluos_favorites
        with patch.object(saved, "read", return_value=[
            {"id": "tunein:1", "name": "Station", "category": "stations", "play_path": "/Play?url=tunein:s1"},
        ]), patch.object(saved, "read_library", return_value=[
            {"id": "bluos:playlist", "name": "Playlist", "category": "playlists", "play_path": "/Load?name=Playlist"},
        ]), patch.object(saved, "play") as play:
            result = await media_favorites.catalogue(hass, registry, [entity])
            self.assertEqual([(item["id"], item.get("category")) for item in result[entity]["items"]],
                             [("tunein:1", "stations"), ("1", None),
                              ("2", "albums"), ("bluos:playlist", "playlists")])
            await media_favorites.play(hass, registry, entity, "bluos%3Aplaylist")
            play.assert_awaited_once_with(hass, player_api.base_url, "bluos:playlist")
            await media_favorites.play(hass, registry, entity, "1")
            player_api.load_preset.assert_awaited_once_with(1)


class TestFavoriteCover(IsolatedAsyncioTestCase):
    async def test_only_requested_cover_uses_owner_upload(self):
        """Check slot resolution, owner header, unchanged pixels and stale design rejection."""
        from asyncio import Lock
        from base64 import b64encode
        from custom_components.buttonplus_studio import favorite_artwork

        request = bytes.fromhex("11223344010000000000000002")
        design = {"token": "11223344", "favoriteArtwork": {"media_player.room": {"other": 1, "song": 2}}}
        transport = SimpleNamespace(lock=lambda _: Lock(), record=lambda _: "owner", upload_bulk=AsyncMock())
        studio = SimpleNamespace(data={"applied": {"panel": design}, "placements": {}}, hass=None,
                                 devices=SimpleNamespace(entities={}), transport=transport,
                                 favorite_requests={"panel": [request, None]})
        selected = {"id": "song", "image": "https://test.invalid/song"}
        rows = {"media_player.room": {"items": [{"id": "other"}, selected]}}
        pixels = bytes(range(256))*50
        with patch.object(media_favorites, "catalogue", return_value=rows) as catalogue, \
                patch.object(favorite_artwork, "prepare", return_value={"images": [b64encode(pixels)]}) as prepare:
            await favorite_artwork.respond(studio, "panel")
            prepare.assert_awaited_once_with(None, {"media_player.room": [selected]}, 80)
            header = request[:12]+bytes.fromhex("000250005000000000")
            transport.upload_bulk.assert_awaited_once_with("panel", "artwork", header+pixels, writer="owner")
            design["token"] = "44332211"
            studio.favorite_requests["panel"] = [request, None]
            await favorite_artwork.respond(studio, "panel")
            self.assertEqual(catalogue.await_count, 1)
            self.assertFalse(studio.favorite_requests)
