"""Control the wall clock and inspect which DES horizons the worker requests."""

from queue import Queue
from unittest import TestCase
from unittest.mock import Mock, patch
from uuid import uuid4

from worker import run_worker


class PacingTest(TestCase):
    def test_pause_step_and_speed_use_independent_clocks(self):
        clock = [0.0]
        env = Mock(now=0.0)
        env.run.side_effect = lambda until: setattr(env, "now", until)
        env.peek.side_effect = lambda: env.now + 0.25
        env.step.side_effect = lambda: setattr(env, "now", env.peek())
        model_module = Mock()
        model_module.Model.return_value.env = env
        model_module.Model.return_value.metrics.return_value = {}
        script = iter(
            [
                ("PAUSE", {}),
                ("STEP", {}),
                ("SPEED", {"speed": 4}),
                ("RESUME", {}),
                ("PAUSE", {}),
                ("SPEED", {"speed": 2}),
                ("RESUME", {}),
                ("PAUSE", {}),
                ("STOP", {}),
            ]
        )

        def get_command(timeout):
            clock[0] += 1.0
            action, payload = next(script)
            return {"commandId": str(uuid4()), "type": action, "payload": payload}

        results = Queue()
        with (
            patch.dict("sys.modules", {"des": model_module}),
            patch("worker.time.monotonic", side_effect=lambda: clock[0]),
        ):
            run_worker({}, 42, 60, Mock(get=get_command), results)

        results.get_nowait()  # Initial RUNNING state
        times = [results.get_nowait()[1] for _ in range(9)]
        self.assertEqual(times, [1, 1.25, 1.25, 1.25, 5.25, 5.25, 5.25, 7.25, 7.25])
        env.step.assert_called_once_with()
        self.assertEqual(env.run.call_count, 3)

    def test_scheduled_recovery_and_last_sample_at_horizon(self):
        from queue import Empty

        from fixture import weather_example

        frames = Queue()
        clock = iter([0, 3])
        with patch("worker.time.monotonic", side_effect=lambda: next(clock)):
            run_worker(
                weather_example().topology.model_dump(),
                42,
                3,
                Mock(get=Mock(side_effect=Empty)),
                frames,
                {"start": 1, "end": 3},
            )
        history = list(frames.queue)
        self.assertEqual(
            [(t, p["parameters"]["enabled"]) for _, t, p in history if p.get("scheduled")],
            [(1, True), (3, False)],
        )
        self.assertEqual([t for _, t, p in history if p.get("sample")], [0, 1, 2, 3])
        self.assertEqual(history[-1][2]["status"], "COMPLETED")
        self.assertFalse(history[-1][2]["metrics"]["spike"])
