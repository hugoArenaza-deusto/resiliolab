import unittest

from contracts import Scenario
from des import Model
from test_contracts import example


class CausalityTest(unittest.TestCase):
    def run_case(self, spike=False, limited=False):
        graph = Scenario.model_validate(example()).topology.model_dump()
        graph["nodes"][1]["serviceMs"] = 1
        graph["nodes"][-1]["serviceMs"] = 10
        model = Model(graph, 42)
        model.spike, model.limited = spike, limited
        model.env.run(until=45)
        return model.metrics()

    def test_spike_and_defense(self):
        normal, spike, protected = self.run_case(), self.run_case(True), self.run_case(True, True)
        self.assertGreater(spike["generated"], 3 * normal["generated"])
        self.assertGreater(spike["queueRejected"], normal["queueRejected"])
        self.assertEqual(spike["generated"], protected["generated"])
        self.assertGreater(protected["rateLimited"], 0)
        self.assertLess(protected["queueRejected"], spike["queueRejected"])
        self.assertEqual(protected["admitted"] + protected["rateLimited"], protected["generated"])
        self.assertGreater(spike["p95Ms"], normal["p95Ms"])


class PoliciesAndFailuresTest(unittest.TestCase):
    def model(self, *, cache=None, **service):
        nodes = [dict(id="s", kind="service", capacity=1, queueLimit=10, serviceMs=100, **service)]
        edges = []
        if cache:
            nodes.extend(
                [
                    {
                        "id": "c",
                        "kind": "cache",
                        "capacity": 1,
                        "queueLimit": 10,
                        "serviceMs": 1,
                        "cachePolicy": cache,
                        "cacheCapacity": 2,
                    },
                    {"id": "db", "kind": "database", "capacity": 1, "queueLimit": 10, "serviceMs": 10},
                ]
            )
            edges = [{"source": "s", "target": "c"}, {"source": "c", "target": "db"}]
        return Model({"nodes": nodes, "edges": edges}, 42)

    def test_priority_only_overtakes_waiters(self):
        for policy, expected in [
            ("FIFO", ["active", "normal", "urgent"]),
            ("PRIORITY", ["active", "urgent", "normal"]),
        ]:
            model = self.model(queuePolicy=policy)
            finished = []

            def request(label, priority):
                yield from model.visit("s", 2, label, priority)
                finished.append(label)

            for key, priority in [("active", 5), ("normal", 5), ("urgent", 0)]:
                model.env.process(request(key, priority))
            model.env.run()
            self.assertEqual(finished, expected)

    def test_least_connections_avoids_busy_replica(self):
        for policy, expected in [("ROUND_ROBIN", [1, 0]), ("LEAST_CONNECTIONS", [0, 1])]:
            model = self.model(replicas=2, balancePolicy=policy)
            first = model.pools["s"][0]
            with first.request():
                model.env.run(until=model.env.process(model.visit("s", 1, "k")))
            self.assertEqual(model.metrics()["nodes"]["s"]["replicaAssignments"], expected)

    def test_cache_hits_skip_database(self):
        for policy, expected_hits in [("LRU", 2), ("FIFO", 1)]:
            model = self.model(cache=policy)
            for key in ("a", "b", "a", "c", "a"):
                model.env.run(until=model.env.process(model.visit("s", 10, key)))
            nodes = model.metrics()["nodes"]
            self.assertEqual(nodes["c"]["hits"], expected_hits)
            self.assertEqual(nodes["db"]["visits"], 5 - expected_hits)
            model.intervene({"defense": "CACHING", "nodeId": "c", "enabled": False})
            model.env.run(until=model.env.process(model.visit("s", 10, "a")))
            self.assertEqual(model.metrics()["nodes"]["db"]["visits"], 6 - expected_hits)

    def test_recent_link_traffic_respects_cache_hits(self):
        model = self.model(cache="LRU")
        model.env.run(until=model.env.process(model.visit("s", 10, "weather")))
        self.assertEqual(model.metrics()["traffic"], {"s": ["c"], "c": ["db"]})
        model.env.run(until=2)
        model.env.run(until=model.env.process(model.visit("s", 10, "weather")))
        self.assertEqual(model.metrics()["traffic"], {"s": ["c"], "c": []})

    def test_outage_releases_nested_resources_and_waiters(self):
        model = self.model(cache="FIFO")
        requests = [model.env.process(model.visit("s", 3, "k")) for _ in range(3)]
        model.env.run(until=0.105)
        model.intervene({"crisis": "COMPONENT_FAILURE", "nodeId": "s", "enabled": True})
        model.env.run()
        self.assertEqual([r.value for r in requests], ["componentFailed"] * 3)
        for node in model.metrics()["nodes"].values():
            self.assertEqual((node["active"], node["queued"]), (0, 0))
        model.intervene({"crisis": "COMPONENT_FAILURE", "nodeId": "s", "enabled": False})
        self.assertEqual(model.env.run(until=model.env.process(model.visit("s", 10, "k"))), "completed")

    def test_draining_excludes_new_requests_and_completes_inflight(self):
        model = self.model(replicas=2)
        jobs = [model.env.process(model.visit("s", 2, "k")) for _ in range(2)]
        model.env.run(until=0.01)
        model.intervene({"defense": "SCALING", "nodeId": "s", "enabled": False})
        jobs.append(model.env.process(model.visit("s", 2, "k")))
        self.assertEqual(model.metrics()["nodes"]["s"]["draining"], 1)
        model.env.run()
        self.assertEqual([job.value for job in jobs], ["completed"] * 3)
        self.assertEqual(model.metrics()["nodes"]["s"]["draining"], 0)

    def test_breaker_opens_on_timeouts_and_probes_after_cooldown(self):
        model = self.model(cache="LRU")
        model.intervene({"defense": "CIRCUIT_BREAKER", "nodeId": "db", "enabled": True})
        model.intervene({"crisis": "DEPENDENCY_DEGRADATION", "nodeId": "db", "enabled": True})

        def visit():
            return model.env.run(until=model.env.process(model.visit("db", model.env.now + 1, "k")))

        self.assertEqual([visit() for _ in range(4)], ["timedOut"] * 3 + ["circuitOpen"])
        model.env.run(until=model.env.now + 2.1)
        model.intervene({"crisis": "DEPENDENCY_DEGRADATION", "nodeId": "db", "enabled": False})
        self.assertEqual(visit(), "completed")
        self.assertEqual(model.metrics()["nodes"]["db"]["breaker"], "CLOSED")

    def test_queued_timeout_cancels_ticket_before_next_admission(self):
        model = self.model()
        busy = model.env.process(model.visit("s", 1, "busy"))
        waiting = model.env.process(model.visit("s", 0.025, "waiting"))
        model.env.run(until=0.03)
        self.assertEqual(waiting.value, "timedOut")
        self.assertEqual(model.metrics()["nodes"]["s"]["queued"], 0)
        self.assertEqual(model.env.run(until=busy), "completed")
        self.assertEqual(model.env.run(until=model.env.process(model.visit("s", 2, "next"))), "completed")
