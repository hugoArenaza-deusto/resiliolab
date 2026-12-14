"""Bounded admission and cache policies used by the DES."""
from collections import OrderedDict


class TokenBucket:
    def __init__(self, rate=8, burst=8):
        self.rate = rate
        self.burst = burst
        self.reset(0)

    def reset(self, now):
        self.tokens = self.burst
        self.last_refill = now

    def admit(self, now):
        self.tokens = min(self.burst, self.tokens + (now - self.last_refill) * self.rate)
        self.last_refill = now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True


class KeyCache:
    def __init__(self, capacity, policy):
        self.capacity = capacity
        self.policy = policy
        self.entries = OrderedDict()
        self.hits = 0
        self.misses = 0

    def lookup(self, key):
        if key not in self.entries:
            self.misses += 1
            return False
        self.hits += 1
        if self.policy == "LRU":
            self.entries.move_to_end(key)
        return True

    def store(self, key, value=None):
        if key in self.entries:
            return
        if len(self.entries) == self.capacity:
            self.entries.popitem(last=False)
        self.entries[key] = value


class CircuitBreaker:
    """One half-open probe after a simulated cooldown, with bounded history."""

    def __init__(self, minimum=3, window=5, threshold=0.6, cooldown=2):
        from collections import deque
        self.history = deque(maxlen=window)
        self.minimum = minimum
        self.threshold = threshold
        self.cooldown = cooldown
        self.state = "CLOSED"
        self.opened = 0
        self.generation = 0

    def admit(self, now):
        if self.state == "OPEN" and now - self.opened >= self.cooldown:
            self.state = "HALF_OPEN"
            return self.generation
        return self.generation if self.state == "CLOSED" else None

    def record(self, generation, now, failed):
        if generation != self.generation:
            return
        self.history.append(failed)
        if self.state == "HALF_OPEN" and not failed:
            self.state = "CLOSED"
            self.history.clear()
            self.generation += 1
        elif self.state == "HALF_OPEN" or (len(self.history) >= self.minimum and
                sum(self.history) / len(self.history) >= self.threshold):
            self.state = "OPEN"
            self.opened = now
            self.generation += 1
