import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import server
from utils import validate_dungeon_map_preset_payload

class DungeonInteractionTests(unittest.TestCase):
    def test_directional_rules_roundtrip_and_invalid_types_fail(self):
        source = json.loads((Path(__file__).resolve().parents[1] / 'config/dungeonMapPresets/dungeon_direction_test.json').read_text(encoding='utf-8'))
        self.assertEqual(validate_dungeon_map_preset_payload({'dungeon_direction_test': source}), [])
        for change in [{'worldSides': ['up']}, {'localSides': ['front', 'front']}, {'localSides': [None]}, {'directionSpace': 'camera'}, {'onceScope': 'permanent'}, {'ruleName': 123}]:
            bad = copy.deepcopy(source); bad['components']['event'][0].update(change)
            self.assertTrue(validate_dungeon_map_preset_payload({'dungeon_direction_test': bad}), change)
        source['components']['grid-facing'] = [{'id': 'compass:facing', 'entityId': 'compass', 'type': 'grid-facing', 'version': 1, 'facing': 'east'}]
        self.assertEqual(validate_dungeon_map_preset_payload({'dungeon_direction_test': source}), [])
        for value in [None, {}, [None], [dict(source['components']['grid-facing'][0], facing='up')]]:
            bad = copy.deepcopy(source); bad['components']['grid-facing'] = value
            self.assertTrue(validate_dungeon_map_preset_payload({'dungeon_direction_test': bad}))

    def source(self):
        return json.loads((Path(__file__).resolve().parents[1] / 'config/dungeonMapPresets/dungeon_interaction_test.json').read_text(encoding='utf-8'))

    def test_typed_events_save_and_reload_without_changing_actor_or_target(self):
        source = self.source()
        self.assertEqual(validate_dungeon_map_preset_payload({'dungeon_interaction_test': source}), [])
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(server, 'DUNGEON_MAP_PRESET_CONFIG_DIR', directory), patch.object(server, 'DUNGEON_MAP_PRESET_INDEX_PATH', str(Path(directory) / 'index.json')):
                client = server.app.test_client()
                saved = client.put('/api/dungeon-map-presets', json={'dungeon_interaction_test': source})
                self.assertEqual(saved.status_code, 200, saved.get_json())
                loaded = client.get('/api/dungeon-map-presets/dungeon_interaction_test')
                self.assertEqual(loaded.status_code, 200)
                self.assertEqual(loaded.json['data'], source)
                bad = copy.deepcopy(source)
                bad['components']['event'][0]['action']['presetKey'] = []
                self.assertEqual(client.put('/api/dungeon-map-presets', json={'dungeon_interaction_test': bad}).status_code, 400)
                self.assertEqual(client.get('/api/dungeon-map-presets/dungeon_interaction_test').json['data'], source)

    def test_component_validation_uses_shared_typescript_rules(self):
        source = self.source()
        payload = {'dungeon_interaction_test': source}
        event = next(row for row in source['components']['event'] if row['trigger'] == 'interact')
        action = {'type': 'actor-move-step', 'direction': 'north-east', 'targetEntityId': '$dungeon-player'}
        event['action'] = action
        source['components']['variable-trigger'][0]['action'] = action
        self.assertEqual(validate_dungeon_map_preset_payload(payload), [])
        action['direction'] = 'invalid'
        self.assertTrue(validate_dungeon_map_preset_payload(payload))
        action['direction'] = 'north'
        lamp = next(c for c in source['components']['visual-objects'] if c['entityId'] == 'room-agent-lamp')
        lamp['objects'][0]['material'] = {'mode': 'bad'}
        self.assertTrue(validate_dungeon_map_preset_payload(payload))
        with patch('interaction_schema.shutil.which', return_value=None):
            self.assertTrue(validate_dungeon_map_preset_payload({'dungeon_interaction_test': self.source()}))

    def test_shared_variable_declarations_and_action_types(self):
        source = self.source()
        payload = {'dungeon_interaction_test': source}
        declaration = source['components']['shared-variable'][0]
        self.assertEqual(validate_dungeon_map_preset_payload(payload), [])
        for change in ({'initialValue': False}, {'initialValue': 2**53}, {'entityId': 'counter-plate'}, {'scope': 'room'}):
            invalid = copy.deepcopy(source)
            invalid['components']['shared-variable'][0].update(change)
            self.assertTrue(validate_dungeon_map_preset_payload({'dungeon_interaction_test': invalid}), change)
        for change in ({'threshold': False}, {'operator': 'changed'}, {'entityId': 'counter-plate'}):
            invalid = copy.deepcopy(source)
            invalid['components']['variable-trigger'][0].update(change)
            self.assertTrue(validate_dungeon_map_preset_payload({'dungeon_interaction_test': invalid}), change)
        action = next(row['action'] for row in source['components']['event'] if row['action']['type'] == 'shared-variable')
        action['variableOperation'] = 'toggle'
        self.assertTrue(validate_dungeon_map_preset_payload(payload))
        self.assertEqual(declaration['initialValue'], 0)

    def test_service_actions_accept_objects_and_reject_invalid_commands(self):
        source = self.source()
        action = next(row['action'] for row in source['components']['event'] if row['action']['type'] == 'service')
        self.assertEqual(validate_dungeon_map_preset_payload({'dungeon_interaction_test': source}), [])
        for invalid in ({'commandId': 'dungeon:obstacle-control'}, {'parameters': []}, {'successMessage': False}):
            original = dict(action)
            action.update(invalid)
            self.assertTrue(validate_dungeon_map_preset_payload({'dungeon_interaction_test': source}), invalid)
            action.update(original)

    def test_authoring_drafts_and_legacy_are_retained_but_malformed_types_rejected(self):
        source = self.source()
        source['components']['event'][0]['action'] = {'type': 'dialogue', 'presetKey': '', 'entryNodeId': ''}
        self.assertEqual(validate_dungeon_map_preset_payload({'dungeon_interaction_test': source}), [])
        for patch_data in [{'priority': True}, {'priority': None}, {'priority': 1.5}, {'version': True}, {'trigger': 'unknown'}, {'action': []}, {'targetRule': 'far-away'}]:
            bad = copy.deepcopy(source); bad['components']['event'][0].update(patch_data)
            self.assertTrue(validate_dungeon_map_preset_payload({'dungeon_interaction_test': bad}))
        source['components']['event'][0] = {'id': 'legacy', 'entityId': 'guide', 'type': 'event', 'version': 1, 'trigger': 'custom', 'actionId': 'old-action', 'payload': {'retain': True}}
        self.assertEqual(validate_dungeon_map_preset_payload({'dungeon_interaction_test': source}), [])

    def test_visual_rotations_validate_group_members_and_action_references(self):
        key = 'dungeon_interaction_room'
        path = Path(__file__).resolve().parents[1] / f'config/dungeonMapPresets/{key}.json'
        source = json.loads(path.read_text(encoding='utf-8'))
        self.assertEqual(validate_dungeon_map_preset_payload({key: source}), [])
        bad = copy.deepcopy(source)
        bad['components']['visual-state'][0]['rotationGroups'][0]['stateIds'] = ['blue', 'blue']
        self.assertTrue(validate_dungeon_map_preset_payload({key: bad}))
        bad = copy.deepcopy(source)
        event = next(row for row in bad['components']['event'] if row['id'] == 'room-lamp-next:interact')
        event['action']['groupId'] = 'missing'
        self.assertTrue(validate_dungeon_map_preset_payload({key: bad}))

if __name__ == '__main__':
    unittest.main()
