"""Optional real Langfuse SDK test. The exporter is in memory and egress is denied."""
import os
import unittest
from unittest.mock import patch

from langfuse import Langfuse
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from a1.langfuse_metadata import create_observer


class OfflineExport(unittest.TestCase):
    def test_real_sdk_exports_only_adapter_metadata(self):
        exporter = InMemorySpanExporter()
        marker = 'synthetic-private-canary'
        config = {
            'GPTMAX_LANGFUSE_ENABLED': 'true',
            'GPTMAX_LANGFUSE_METADATA_ONLY_ACK': 'true',
            'LANGFUSE_PUBLIC_KEY': 'pk-lf-synthetic-offline',
            'LANGFUSE_SECRET_KEY': 'sk-lf-synthetic-offline',
            'LANGFUSE_BASE_URL': 'https://cloud.langfuse.com',
        }
        clients = []

        def actual_client(**kwargs):
            client = Langfuse(**kwargs, span_exporter=exporter)
            clients.append(client)
            return client

        with patch.dict(os.environ, {'OTEL_TRACES_SAMPLER': 'always_on',
                                     'OTEL_RESOURCE_ATTRIBUTES': 'service.name=' + marker}), \
                patch('langfuse.Langfuse', side_effect=actual_client), \
                patch('socket.getaddrinfo', side_effect=AssertionError('egress denied')) as dns, \
                patch('socket.socket.connect', side_effect=AssertionError('egress denied')) as connect:
            observer = create_observer(config)
            client = clients[0]
            try:
                provider = client._resources.tracer_provider
                standard = provider.get_tracer('other-instrumentation')
                spoofed = provider.get_tracer('langfuse-sdk',
                    attributes={'public_key': config['LANGFUSE_PUBLIC_KEY']})
                for tracer, name in [(standard, 'gen_ai.chat'), (standard, 'gptmax.lab.task_started'),
                                     (spoofed, 'gptmax.lab.task_started')]:
                    with tracer.start_as_current_span(name, attributes={'gen_ai.prompt': marker}):
                        pass
                self.assertTrue(observer.record('step_completed', state='success', duration_ms=1, step_count=1))
                self.assertTrue(observer.flush())
                spans = exporter.get_finished_spans()
                self.assertEqual([span.name for span in spans], ['gptmax.lab.step_completed'])
                self.assertEqual(spans[0].resource.attributes, {})
                self.assertNotIn(marker, repr(dict(spans[0].attributes)))
                with self.assertRaisesRegex(RuntimeError, 'observer_initialization_failed'):
                    create_observer(config)
            finally:
                client.shutdown()
            dns.assert_not_called()
            connect.assert_not_called()


if __name__ == '__main__':
    unittest.main(verbosity=2)
