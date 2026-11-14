import unittest
from types import SimpleNamespace
from a1.langfuse_metadata import create_observer, EnabledObserver, only_safe_spans


class FakeSpan:
    def __enter__(self):
        return self
    def __exit__(self, *args):
        return False


class FakeClient:
    def __init__(self):
        self.calls = []
        self.flushed = False
    def start_as_current_observation(self, **kw):
        self.calls.append(kw)
        return FakeSpan()
    def flush(self):
        self.flushed = True


ENV = {
    "GPTMAX_LANGFUSE_ENABLED": "true",
    "GPTMAX_LANGFUSE_METADATA_ONLY_ACK": "true",
    "LANGFUSE_PUBLIC_KEY": "synthetic",
    "LANGFUSE_SECRET_KEY": "synthetic",
    "LANGFUSE_BASE_URL": "https://cloud.langfuse.com",
}


class LangfuseMetadataTests(unittest.TestCase):
    def test_off_is_default(self):
        self.assertFalse(create_observer({}, client_factory=lambda **k: self.fail("called")).enabled)

    def test_explicit_gates(self):
        for change, match in [
            ({"GPTMAX_LANGFUSE_METADATA_ONLY_ACK": "false"}, "export_not_approved"),
            ({"LANGFUSE_BASE_URL": "https://unapproved.invalid"}, "unapproved_region"),
            ({"LANGFUSE_SECRET_KEY": ""}, "credentials_not_configured"),
        ]:
            with self.assertRaisesRegex(RuntimeError, match):
                create_observer({**ENV, **change}, client_factory=lambda **k: FakeClient())

    def test_export_filter_drops_llm_spans(self):
        prefix = "langfuse.observation.metadata."
        attributes = {"langfuse.observation.type": "span", prefix + "status": '"started"',
                      prefix + "error_code": '"NONE"', prefix + "duration_ms": "0", prefix + "step_count": "0"}
        span = SimpleNamespace(name="gptmax.lab.task_started", attributes=attributes,
                               instrumentation_scope=SimpleNamespace(name="langfuse-sdk"),
                               resource=SimpleNamespace(attributes={}))
        self.assertTrue(only_safe_spans(span))
        for name in ["openai.chat", "agents.run", "gptmax.lab.prompt", None]:
            self.assertFalse(only_safe_spans(SimpleNamespace(**{**vars(span), "name": name})))
        for change in [
            {"instrumentation_scope": SimpleNamespace(name="untrusted-instrumentation")},
            {"attributes": {**attributes, "gen_ai.prompt": "private"}},
            {"attributes": {**attributes, prefix + "status": "private"}},
            {"attributes": {**attributes, prefix + "duration_ms": "99999999"}},
            {"events": ["private"]},
            {"links": ["private"]},
            {"resource": SimpleNamespace(attributes={"service.name": "private"})},
        ]:
            self.assertFalse(only_safe_spans(SimpleNamespace(**{**vars(span), **change})))

    def test_minimal_payload(self):
        client = FakeClient()
        kwds = []
        def factory(**kw):
            kwds.append(kw)
            return client
        observer = create_observer(ENV, client_factory=factory)
        self.assertEqual(len(kwds), 1)
        self.assertIn("should_export_span", kwds[0])
        self.assertTrue(observer.record("step_completed", state="success",
                                        duration_ms=28, step_count=1))
        self.assertEqual(client.calls, [{
            "as_type": "span", "name": "gptmax.lab.step_completed",
            "metadata": {"status": "success", "duration_ms": 28,
                         "step_count": 1, "error_code": "NONE"}
        }])
        self.assertTrue(observer.flush())

    def test_rejects_dynamic_or_private_values(self):
        client = FakeClient()
        observer = EnabledObserver(client)
        for event, kw in [
            ("secret", {"state": "success"}),
            ("task_started", {"state": "some user name"}),
            ("task_started", {"state": "started", "error_code": "private error"}),
            ("task_started", {"state": "started", "duration_ms": True}),
            ("task_started", {"state": "started", "step_count": -1}),
        ]:
            with self.assertRaises(ValueError):
                observer.record(event, **kw)
        with self.assertRaises(TypeError):
            observer.record("task_started", state="started", prompt="private")
        self.assertEqual(client.calls, [])

    def test_export_failures_do_not_break_tasks(self):
        class Broken:
            def start_as_current_observation(self, **kw):
                raise RuntimeError("offline")
            def flush(self):
                raise RuntimeError("offline")
        self.assertFalse(EnabledObserver(Broken()).record("task_started", state="started"))
        self.assertFalse(EnabledObserver(Broken()).flush())

    def test_validated_configuration_is_bound_to_client(self):
        from unittest.mock import patch
        received = []
        def factory(**kw):
            received.append(kw)
            return FakeClient()
        with patch.dict("os.environ", {
            "LANGFUSE_PUBLIC_KEY": "different-public",
            "LANGFUSE_SECRET_KEY": "different-secret",
            "LANGFUSE_BASE_URL": "https://unapproved.invalid",
        }, clear=True):
            self.assertTrue(create_observer(ENV, client_factory=factory).enabled)
        self.assertEqual(received[0]["public_key"], ENV["LANGFUSE_PUBLIC_KEY"])
        self.assertEqual(received[0]["secret_key"], ENV["LANGFUSE_SECRET_KEY"])
        self.assertEqual(received[0]["base_url"], ENV["LANGFUSE_BASE_URL"])
        self.assertIs(received[0]["should_export_span"], only_safe_spans)

    def test_constructor_failure_has_fixed_public_error(self):
        import traceback
        def factory(**kw):
            raise RuntimeError("synthetic-private-constructor-detail")
        try:
            create_observer(ENV, client_factory=factory)
        except RuntimeError as error:
            self.assertEqual(str(error), "observer_initialization_failed")
            self.assertNotIn("synthetic-private-constructor-detail",
                             "".join(traceback.format_exception(error)))
        else:
            self.fail("constructor failure must fail closed")

