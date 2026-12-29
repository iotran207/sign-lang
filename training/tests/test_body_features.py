import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from body_features import FRAME_DIM, HAND_DIM, NUM_BODY_FEATURES, POSE_DIM, T, assign_hands, clip_features, mirror_clip  # noqa: E402


def make_clip(n=20, wrist=(0.45, 0.3)):
    rng = np.random.default_rng(0)
    body = np.tile([[0.5, 0.2], [0.6, 0.4], [0.4, 0.4], [0.63, 0.6], [0.37, 0.6], [0.63, 0.8], [0.37, 0.8]], (n, 1, 1))
    body[4:-4, 6] = wrist
    hands = np.full((n, 2, 21, 2), np.nan)
    hands[:, 1] = body[:, 6][:, None] + np.vstack([[0, 0], rng.uniform(-0.05, 0.05, (20, 2))])
    return body, hands, np.arange(n) * 40.0


def test_shape_and_resting_hand_is_zero():
    f = clip_features(*make_clip()).reshape(T, FRAME_DIM)
    assert f.size == NUM_BODY_FEATURES
    assert np.all(f[:, POSE_DIM : POSE_DIM + HAND_DIM] == 0)
    assert np.any(f[:, POSE_DIM + HAND_DIM :] != 0)


def test_invariant_to_position_and_distance():
    body, hands, t = make_clip()
    np.testing.assert_allclose(clip_features(body, hands, t), clip_features(body * 0.6 + 0.1, hands * 0.6 + 0.1, t * 3), atol=1e-9)


def test_same_hand_different_place_differs():
    a, b = clip_features(*make_clip(wrist=(0.45, 0.2))), clip_features(*make_clip(wrist=(0.45, 0.5)))
    assert np.abs(a - b).max() > 0.5


def test_mirror_twice_is_identity():
    body, hands, t = make_clip()
    np.testing.assert_allclose(clip_features(*mirror_clip(*mirror_clip(body, hands)), t), clip_features(body, hands, t), atol=1e-9)


def test_hands_go_to_nearest_wrist():
    left, right = np.zeros((21, 2)) + 0.8, np.zeros((21, 2)) + 0.2
    wrists = np.array([[0.75, 0.8], [0.25, 0.2]])
    out = assign_hands(wrists, [right, left])
    assert out[0, 0, 0] == 0.8 and out[1, 0, 0] == 0.2
    out = assign_hands(wrists, [right])
    assert np.isnan(out[0]).all() and out[1, 0, 0] == 0.2


def test_rejects_clip_without_raised_hands():
    body, hands, t = make_clip(wrist=(0.37, 0.8))
    with pytest.raises(ValueError):
        clip_features(body, hands, t)
