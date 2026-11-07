"""Run from the project directory: python -m unittest discover -s tests."""
import importlib.util
import tempfile
import unittest
import io
import json
import urllib.error
from unittest.mock import patch
from pathlib import Path

spec = importlib.util.spec_from_file_location('atlas', Path(__file__).resolve().parents[1] / 'server.py')
atlas = importlib.util.module_from_spec(spec)
spec.loader.exec_module(atlas)


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_dir = atlas.DATA_DIR
        atlas.DATA_DIR = Path(self.temp.name)
        self.catalog = {'schemaVersion': 1, 'seedVersion': 2,
                        'repositories': [{'id': 'demo/kept', 'description': 'Personale',
                                          'inspectionReport': 'Rapporto', 'notes': 'Note',
                                          'github': {'description': 'Remota'}}],
                        'settings': {'model': 'example', 'apiKey': 'must-not-save'},
                        'apiKey': 'must-not-save'}

    def tearDown(self):
        atlas.DATA_DIR = self.old_dir
        self.temp.cleanup()

    def test_roundtrip_preserves_version_and_user_content(self):
        atlas.write_catalog({'catalog': self.catalog, 'expectedRevision': ''})
        result = atlas.read_catalog()['catalog']
        self.assertEqual(result['seedVersion'], 2)
        self.assertEqual(result['repositories'],
                         [dict(self.catalog['repositories'][0], url='https://github.com/demo/kept')])
        self.assertNotIn('apiKey', result)
        self.assertNotIn('apiKey', result['settings'])

    def test_conflict_does_not_overwrite_and_revision_allows_recovery(self):
        first = atlas.write_catalog({'catalog': self.catalog, 'expectedRevision': ''})
        self.catalog['repositories'][0]['notes'] = 'Nuova nota'
        with self.assertRaises(atlas.CatalogConflict):
            atlas.write_catalog({'catalog': self.catalog, 'expectedRevision': ''})
        self.assertEqual(atlas.read_catalog()['catalog']['repositories'][0]['notes'], 'Note')
        atlas.write_catalog({'catalog': self.catalog, 'expectedRevision': first['revision']})
        self.assertEqual(len(list((atlas.DATA_DIR / 'storico').glob('*.json'))), 1)
        self.assertEqual(atlas.read_catalog()['catalog']['repositories'][0]['notes'], 'Nuova nota')

    def test_legacy_catalog_and_invalid_version(self):
        del self.catalog['seedVersion']
        self.assertEqual(atlas.validate_catalog(self.catalog)['seedVersion'], 0)
        for version in [-1, True, '2', 2.5]:
            self.catalog['seedVersion'] = version
            with self.assertRaises(ValueError):
                atlas.validate_catalog(self.catalog)

    def test_upstream_errors_do_not_echo_credentials(self):
        for status, reason, expected in [(401, 'invalid_api_key', 'AI_AUTH'),
                                         (429, 'insufficient_quota', 'AI_QUOTA'),
                                         (429, 'rate_limit_exceeded', 'AI_RATE')]:
            raw = json.dumps({'error': {'code': reason, 'message': 'PRIVATE_SECRET'}}).encode()
            error = urllib.error.HTTPError('https://example.invalid', status, 'PRIVATE_SECRET', {}, io.BytesIO(raw))
            payload = atlas.remote_error_payload(error, 'ai')
            self.assertEqual(payload['code'], expected)
            self.assertEqual(payload['remoteStatus'], status)
            self.assertNotIn('PRIVATE_SECRET', json.dumps(payload))

    def test_server_log_records_metadata_only(self):
        atlas.record_event('AI_AUTH', 'analyze', 'ai', 401)
        event = json.loads((atlas.DATA_DIR / 'diagnostica.jsonl').read_text().splitlines()[-1])
        self.assertEqual(set(event), {'at', 'level', 'code', 'operation', 'service', 'status'})
        self.assertEqual(event['code'], 'AI_AUTH')
        self.assertEqual(atlas.read_diagnostic_events()[-1]['code'], 'AI_AUTH')

    def test_ai_verification_only_reads_models(self):
        with patch.object(atlas, 'remote_json', return_value={'data': [{'id': 'example'}]}) as remote:
            result = atlas.verify_ai({'provider':'groq','apiKey':'PRIVATE_KEY','model':'example'})
            self.assertTrue(result['authenticated'])
            self.assertTrue(result['modelListed'])
            url, headers = remote.call_args.args
            self.assertTrue(url.endswith('/models'))
            self.assertEqual(headers['Authorization'], 'Bearer PRIVATE_KEY')
            self.assertNotIn('PRIVATE_KEY', json.dumps(result))
        with patch.object(atlas, 'remote_json') as remote:
            with self.assertRaises(ValueError):
                atlas.verify_ai({'provider':'groq','apiKey':''})
            remote.assert_not_called()

    def test_openrouter_verification_only_reads_current_key(self):
        with patch.object(atlas, 'remote_json', return_value={'data': {'label':'PRIVATE_LABEL','limit_remaining':0}}) as remote:
            result = atlas.verify_ai({'provider':'openrouter','apiKey':'PRIVATE_KEY'})
            self.assertTrue(result['authenticated'])
            self.assertTrue(result['quotaExhausted'])
            self.assertEqual(remote.call_args.args[0], 'https://openrouter.ai/api/v1/key')
            self.assertNotIn('PRIVATE', json.dumps(result))


if __name__ == '__main__':
    unittest.main()
