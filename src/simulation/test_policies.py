import unittest

from policies import TokenBucket


class TokenBucketTest(unittest.TestCase):
    def test_burst_then_refill_on_simulated_clock(self):
        bucket = TokenBucket()
        self.assertEqual(sum(bucket.admit(0) for _ in range(20)), 8)
        self.assertFalse(bucket.admit(0.1))
        self.assertTrue(bucket.admit(0.125))
        self.assertFalse(bucket.admit(0.125))
        self.assertEqual(sum(bucket.admit(60) for _ in range(12)), 8)

    def test_reactivating_defense_starts_with_one_burst(self):
        bucket = TokenBucket(rate=2, burst=1)
        self.assertTrue(bucket.admit(2))
        self.assertFalse(bucket.admit(2))
        bucket.reset(2)
        self.assertTrue(bucket.admit(2))
        self.assertFalse(bucket.admit(2))


class KeyCacheTest(unittest.TestCase):
    def test_same_keys_different_evictions(self):
        from policies import KeyCache

        for policy, expected in [
            ("LRU", [False, False, True, False, True]),
            ("FIFO", [False, False, True, False, False]),
        ]:
            with self.subTest(policy=policy):
                cache = KeyCache(2, policy)
                hits = []
                for key in ("A", "B", "A", "C", "A"):
                    hits.append(cache.lookup(key))
                    if not hits[-1]:
                        cache.store(key)
                    self.assertLessEqual(len(cache.entries), 2)
                self.assertEqual(hits, expected)
                self.assertEqual((cache.hits, cache.misses), (sum(expected), 5 - sum(expected)))
