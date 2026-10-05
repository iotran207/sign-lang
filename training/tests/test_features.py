import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from features import NUM_FEATURES, normalize_landmarks  # noqa: E402


def sample_hand(seed=0):
    rng = np.random.default_rng(seed)
    return rng.uniform(0.3, 0.7, size=(21, 3))


def test_output_shape_and_range():
    feats = normalize_landmarks(sample_hand())
    assert feats.shape == (NUM_FEATURES,)
    assert np.abs(feats).max() == pytest.approx(1.0)
    assert np.allclose(feats[:3], 0.0)


def test_invariant_to_translation_and_scale():
    pts = sample_hand()
    moved = pts * 0.5 + np.array([0.1, 0.2, 0.0])
    assert np.allclose(normalize_landmarks(pts), normalize_landmarks(moved))


def test_left_hand_is_mirror_of_right():
    pts = sample_hand()
    mirrored = pts.copy()
    mirrored[:, 0] = 1.0 - mirrored[:, 0]
    assert np.allclose(normalize_landmarks(pts), normalize_landmarks(mirrored, is_left=True))


def test_aspect_ratio_scales_x():
    pts = sample_hand()
    wide = normalize_landmarks(pts, aspect_ratio=2.0).reshape(21, 3)
    square = pts.copy()
    square[:, 0] *= 2.0
    assert np.allclose(wide, normalize_landmarks(square).reshape(21, 3))


def test_rejects_degenerate_hand():
    with pytest.raises(ValueError):
        normalize_landmarks(np.zeros((21, 3)))
    bad = sample_hand()
    bad[3, 1] = np.nan
    with pytest.raises(ValueError):
        normalize_landmarks(bad)
