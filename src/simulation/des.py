"""Causal model for the first live slice. No network or wall-clock I/O."""

from collections import Counter, defaultdict, deque
from math import ceil
from random import Random

import simpy

from policies import CircuitBreaker, KeyCache, TokenBucket

TOTALS = (
    "generated",
    "admitted",
    "completed",
    "rateLimited",
    "queueRejected",
    "timedOut",
    "componentFailed",
    "linkFailed",
    "circuitOpen",
    "abusiveGenerated",
)


class Model:
    def __init__(self, topology, seed, packets=None, fetch_weather=None):
        self.env = simpy.Environment()
        self.fetch_weather = fetch_weather
        self.weather_results = {}
        self.observations = []
        self.last_weather_packet = None
        self.packets = packets
        self.packet_count = 0
        self.packet_by_process = {}
        self.nodes = {node["id"]: node for node in topology["nodes"]}
        self.targets = defaultdict(list)
        self.last_transfer = defaultdict(dict)
        self.links = {}
        self.link_counts = {}
        # Separate random streams keep generated demand independent of network choices.
        self.route_rng = Random(seed + 200000)
        self.loss_rng = Random(seed + 300000)
        for i, edge in enumerate(topology["edges"]):
            pair = (edge["source"], edge["target"])
            self.links[pair] = edge
            self.link_counts[pair] = {"id": edge.get("id", str(i)), "attempts": 0, "failed": 0, "timeouts": 0}
            self.targets[edge["source"]].append(edge["target"])
        self.caches = {}
        self.pools = {}
        self.routing = Counter()
        self.counts = Counter()
        self.recent = deque()
        self.spike = False
        self.limited = False
        self.bucket = TokenBucket()
        self.abusive = False
        self.abuse_start = self.env.event()
        self.down = set()
        self.degraded = set()
        self.bypassed = set()
        self.breakers = {}
        self.active = defaultdict(set)
        self.draining = defaultdict(list)
        for i, node in enumerate(self.nodes.values()):
            if node["kind"] == "cache":
                self.caches[node["id"]] = KeyCache(
                    node.get("cacheCapacity", 8), node.get("cachePolicy", "LRU")
                )
            if node["kind"] == "generator":
                self.env.process(self.generate(node, Random(seed + i)))
                self.env.process(self.generate_abuse(node, Random(seed + i + 100000)))
            else:
                count = node.get("replicas", 1) if node["kind"] == "service" else 1
                self.pools[node["id"]] = [
                    simpy.PriorityResource(self.env, capacity=node["capacity"]) for _ in range(count)
                ]

    def generate(self, node, rng):
        keys = node.get("requestKeys", ["weather"])
        sequence = 0
        while True:
            if node.get("pattern") == "PERIODIC":
                if sequence:
                    yield self.env.timeout(node["intervalSeconds"])
            else:
                rate = node["requestsPerSecond"] * (4 if self.spike else 1)
                yield self.env.timeout(rng.expovariate(rate))
            self.counts["generated"] += 1
            self.env.process(self.request(node["id"], keys[sequence % len(keys)]))
            sequence += 1

    def generate_abuse(self, node, rng):
        while True:
            if node.get("pattern") == "PERIODIC":
                return
            if not self.abusive:
                yield self.abuse_start
            yield self.env.timeout(rng.expovariate(node["requestsPerSecond"] * 2))
            if self.abusive:
                self.counts["abusiveGenerated"] += 1
                self.counts["generated"] += 1
                self.env.process(self.request(node["id"], "abuse", abusive=True))

    def intervene(self, data):
        name = data.get("crisis") or data.get("defense")
        enabled = data["enabled"]
        target = data.get("nodeId")
        node = self.nodes.get(target, {})
        if name == "TRAFFIC_SPIKE":
            self.spike = enabled
        elif name == "ABUSIVE_TRAFFIC":
            if enabled and not self.abusive:
                self.abuse_start.succeed()
                self.abuse_start = self.env.event()
            self.abusive = enabled
        elif name == "RATE_LIMIT":
            if enabled and not self.limited:
                self.bucket.reset(self.env.now)
            self.limited = enabled
        elif name == "COMPONENT_FAILURE" and target in self.pools:
            if enabled and target not in self.down:
                self.down.add(target)
                for process in tuple(self.active[target]):
                    process.interrupt(target)
            elif not enabled:
                self.down.discard(target)
        elif name == "DEPENDENCY_DEGRADATION" and node.get("kind") in ("database", "external"):
            (self.degraded.add if enabled else self.degraded.discard)(target)
        elif name == "CACHING" and target in self.caches:
            (self.bypassed.discard if enabled else self.bypassed.add)(target)
        elif name == "CIRCUIT_BREAKER" and node.get("kind") in ("external", "database"):
            if enabled:
                self.breakers.setdefault(target, CircuitBreaker())
            else:
                self.breakers.pop(target, None)
        elif name == "SCALING" and node.get("kind") == "service":
            pool = self.pools[target]
            self.collect_drained(target)
            if enabled and len(pool) + len(self.draining[target]) < 16:
                pool.append(simpy.PriorityResource(self.env, capacity=node["capacity"]))
            elif not enabled and len(pool) > 1:
                self.draining[target].append(pool.pop())
            else:
                return False
        else:
            return False
        return True

    def collect_drained(self, target):
        for resource in self.draining[target][:]:
            if not resource.count and not resource.queue:
                self.draining[target].remove(resource)
                self.counts.pop(("assigned", resource), None)

    def next_route(self, source, key):
        options = self.targets[source]
        policy = self.nodes[source].get("balancePolicy")
        if policy == "WEIGHTED":
            weights = [self.links[source, t].get("weight", 1) for t in options]
            return self.route_rng.choices(options, weights=weights)[0]
        if policy == "BY_KEY":
            routes = {self.links[source, t].get("routeKey"): t for t in options}
            return routes.get(key, routes[None])
        if policy == "LEAST_CONNECTIONS":
            return min(options, key=lambda target: sum(r.count + len(r.queue) for r in self.pools[target]))
        index = self.routing[source] % len(options)
        self.routing[source] += 1
        return options[index]

    def request(self, source, key, abusive=False):
        self.packet_count += 1
        number = self.packet_count
        started = self.env.now
        payload = {"key": key, "priority": self.nodes[source].get("requestPriority", 1)}
        process = self.env.active_process
        self.packet_by_process[process] = number
        if self.packets:
            self.packets.start(number, payload, source, started)
        try:
            if (abusive and self.fetch_weather) or (self.limited and not self.bucket.admit(started)):
                outcome = "rateLimited"
            else:
                self.counts["admitted"] += 1
                outcome = yield from self.transfer(
                    source, self.next_route(source, key), started + 3, payload["key"], payload["priority"]
                )
            if self.packets:
                self.packets.finish(number, outcome, self.env.now)
        finally:
            self.packet_by_process.pop(process, None)
            self.weather_results.pop(process, None)
        self.counts[outcome] += 1
        if outcome == "completed":
            self.recent.append((self.env.now, (self.env.now - started) * 1000))
            self.prune()

    def transfer(self, source, target, deadline, key, priority, balance=None):
        self.last_transfer[source][target] = self.env.now
        link = self.links[source, target]
        stats = self.link_counts[source, target]
        stats["attempts"] += 1
        delay = link.get("latencyMs", 0) / 1000
        loss = link.get("failurePct", 0)
        if delay:
            yield self.env.timeout(min(delay, max(0, deadline - self.env.now)))
        result = "delivered"
        if self.env.now >= deadline:
            stats["timeouts"] += 1
            result = "timedOut"
        elif loss and self.loss_rng.random() * 100 < loss:
            stats["failed"] += 1
            result = "linkFailed"
        if self.packets:
            self.packets.hop(
                self.packet_by_process[self.env.active_process], source, target, self.env.now, result
            )
        if result != "delivered":
            return result
        return (yield from self.visit(target, deadline, key, priority, balance))

    def visit(self, node_id, deadline, key, priority=1, balance=None):
        breaker = self.breakers.get(node_id)
        generation = breaker.admit(self.env.now) if breaker else None
        if breaker and generation is None:
            return "circuitOpen"
        process = self.env.active_process
        self.active[node_id].add(process)
        result = "componentFailed"
        try:
            if node_id in self.down:
                result = "componentFailed"
            else:
                result = yield from self.serve(node_id, deadline, key, priority, balance)
        except simpy.Interrupt as exc:
            if exc.cause != node_id:
                raise
            result = "componentFailed"
        finally:
            self.active[node_id].discard(process)
            if breaker and generation is not None:
                # An ancestor outage may also cancel the half-open probe.
                breaker.record(generation, self.env.now, result != "completed")
        return result

    def record_weather(self, result):
        process = self.env.active_process
        number = self.packet_by_process[process]
        results = self.weather_results.setdefault(process, [])
        results.append(result)
        self.last_weather_packet = number
        if self.packets:
            self.packets.weather(number, results)

    def consult(self, node, deadline):
        future = self.fetch_weather(node["city"])
        if future is None:
            result = {"error": "limited"}
        else:
            while not future.done() and self.env.now < deadline:
                yield self.env.timeout(min(0.02, deadline - self.env.now))
            result = future.result() if future.done() else {"error": "timeout"}
        self.record_weather({"nodeId": node["id"], "city": node["city"], **result})
        if "error" in result:
            return {"timeout": "timedOut", "limited": "rateLimited"}.get(result["error"], "componentFailed")
        self.observations.append(result)
        return "completed" if self.env.now < deadline else "timedOut"

    def serve(self, node_id, deadline, key, priority, balance):
        node = self.nodes[node_id]
        pool = self.pools[node_id]
        if (balance or node.get("balancePolicy")) == "LEAST_CONNECTIONS":
            resource = min(pool, key=lambda r: r.count + len(r.queue))
        else:
            resource = pool[self.routing[("replica", node_id)] % len(pool)]
        self.routing[("replica", node_id)] += 1
        self.counts[("assigned", resource)] += 1
        self.counts[("visits", node_id)] += 1
        if resource.count == resource.capacity and len(resource.queue) >= node["queueLimit"]:
            return "queueRejected"
        with resource.request(priority=priority if node.get("queuePolicy") == "PRIORITY" else 0) as ticket:
            if not ticket.triggered:
                yield ticket | self.env.timeout(max(0, deadline - self.env.now))
            if not ticket.triggered or self.env.now >= deadline:
                return "timedOut"
            if node.get("apiMode") == "OPEN_METEO" and node_id not in self.degraded:
                return (yield from self.consult(node, deadline))
            service = node["serviceMs"] / 1000 + (3 if node_id in self.degraded else 0)
            yield self.env.timeout(min(service, deadline - self.env.now))
            if self.env.now >= deadline:
                return "timedOut"
            cache = self.caches.get(node_id) if node_id not in self.bypassed else None
            process = self.env.active_process
            if cache and cache.lookup(key):
                for observation in cache.entries[key] or ():
                    self.record_weather({**observation, "cached": True, "cacheId": node_id})
                return "completed"
            if cache:
                offset = len(self.weather_results.get(process, ()))
            if node["kind"] == "gateway":
                return (
                    yield from self.transfer(
                        node_id,
                        self.next_route(node_id, key),
                        deadline,
                        key,
                        priority,
                        node.get("balancePolicy", "ROUND_ROBIN")
                        if node.get("balancePolicy") not in ("WEIGHTED", "BY_KEY")
                        else None,
                    )
                )
            for target in self.targets[node_id]:
                result = yield from self.transfer(node_id, target, deadline, key, priority)
                if result != "completed":
                    return result
            if cache:
                cache.store(key, self.weather_results.get(process, ())[offset:])
        return "completed"

    def prune(self):
        while self.recent and self.recent[0][0] <= self.env.now - 1:
            self.recent.popleft()

    def node_metrics(self, key, pool):
        resources = pool + self.draining[key]
        return {
            "active": sum(r.count for r in resources),
            "queued": sum(len(r.queue) for r in resources),
            "kind": self.nodes[key]["kind"],
            "down": key in self.down,
            "degraded": key in self.degraded,
            "cacheEnabled": key not in self.bypassed,
            "draining": len(self.draining[key]),
            "breaker": self.breakers[key].state if key in self.breakers else None,
            "replicaAssignments": [self.counts[("assigned", r)] for r in pool],
            "visits": self.counts[("visits", key)],
            **(
                {"hits": self.caches[key].hits, "misses": self.caches[key].misses}
                if key in self.caches
                else {}
            ),
        }

    def metrics(self):
        self.prune()
        latencies = sorted(ms for _, ms in self.recent)
        for target in self.draining:
            self.collect_drained(target)
        nodes = {key: self.node_metrics(key, pool) for key, pool in self.pools.items()}
        return {
            **{name: self.counts[name] for name in TOTALS},
            "packetCount": self.packet_count,
            "weatherPacket": self.last_weather_packet,
            "source": "SIMULATED",
            "throughput": len(latencies),
            "avgMs": sum(latencies) / len(latencies) if latencies else None,
            "p95Ms": latencies[ceil(0.95 * len(latencies)) - 1] if latencies else None,
            "queueLength": sum(node["queued"] for node in nodes.values()),
            "abusiveTraffic": self.abusive,
            "spike": self.spike,
            "rateLimit": self.limited,
            "links": {
                row["id"]: {k: v for k, v in row.items() if k != "id"} for row in self.link_counts.values()
            },
            "traffic": {
                source: [target for target, at in targets.items() if at > self.env.now - 1]
                for source, targets in self.last_transfer.items()
            },
            "nodes": nodes,
        }
