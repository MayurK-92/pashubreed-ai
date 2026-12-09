from clean import clusters


def test_transitive_groups_and_missing_hashes():
    # Endpoints differ in eight bits; the middle member connects both.
    groups = clusters([0, 15, 255, None, (1 << 64) - 1, None])
    assert groups[0] == groups[1] == groups[2]
    assert len({groups[0], *groups[3:]}) == 4
