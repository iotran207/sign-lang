import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from features import NUM_FEATURES, normalize_landmarks  # noqa: E402
from train import augment, mirror  # noqa: E402


def sample_features(n=5, seed=0):
    rng = np.random.default_rng(seed)
    return np.stack([normalize_landmarks(rng.uniform(0.3, 0.7, size=(21, 3))) for _ in range(n)])


def test_mirror_matches_left_hand_normalization():
    rng = np.random.default_rng(1)
    pts = rng.uniform(0.3, 0.7, size=(21, 3))
    right = normalize_landmarks(pts)
    left = normalize_landmarks(pts, is_left=True)
    assert np.allclose(mirror(right[None])[0], left)
    assert np.allclose(mirror(mirror(right[None])), right[None])


def test_augment_keeps_features_normalized():
    X = sample_features()
    y = np.array(list("ABCDE"))
    Xa, ya = augment(X, y, copies=3, rng=np.random.default_rng(0))
    # Bản gốc + lật gương, mỗi loại nhân (1 + 3) lần.
    assert Xa.shape == (len(X) * 2 * 4, NUM_FEATURES)
    assert list(ya[: len(X)]) == list(y)
    assert np.allclose(Xa[:, :3], 0.0)
    assert np.abs(Xa).max(axis=1) == pytest.approx(np.ones(len(Xa)))
