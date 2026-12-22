"""
Merkle Tree Implementation for BeeYield Blockchain
Provides RFC 6962 domain-separated SHA-256 Merkle proofs (0x00 leaf / 0x01 node)
to prevent second-preimage attacks and verify honey traceability integrity.
"""
from __future__ import annotations

import hashlib
from typing import Optional

LEAF_PREFIX = b"\x00"
NODE_PREFIX = b"\x01"


def hash_leaf(data: str) -> str:
    """RFC 6962 domain-separated leaf hash: SHA-256(0x00 || UTF-8(data))."""
    return hashlib.sha256(LEAF_PREFIX + data.encode("utf-8")).hexdigest()


def hash_node(left_hash: str, right_hash: str) -> str:
    """RFC 6962 domain-separated internal node hash: SHA-256(0x01 || left || right)."""
    return hashlib.sha256(
        NODE_PREFIX + bytes.fromhex(left_hash) + bytes.fromhex(right_hash)
    ).hexdigest()


class MerkleNode:
    """A node in the domain-separated SHA-256 Merkle Tree."""

    def __init__(self, left=None, right=None, data: Optional[str] = None):
        self.left = left
        self.right = right

        if data is not None:
            self.hash = hash_leaf(data)
        else:
            left_hash = left.hash if left else hash_leaf("")
            right_hash = right.hash if right else left_hash
            self.hash = hash_node(left_hash, right_hash)


class MerkleTree:
    """
    Domain-separated SHA-256 Merkle Tree for verifying batch data integrity.
    """

    def __init__(self, data_items: list[str]):
        self.data_items = data_items
        self.root = self._build_tree(data_items)

    def _build_tree(self, items: list[str]) -> Optional[MerkleNode]:
        if not items:
            return None

        nodes = [MerkleNode(data=item) for item in items]

        while len(nodes) > 1:
            next_level = []
            for i in range(0, len(nodes), 2):
                left = nodes[i]
                right = nodes[i + 1] if i + 1 < len(nodes) else nodes[i]
                next_level.append(MerkleNode(left=left, right=right))
            nodes = next_level

        return nodes[0] if nodes else None

    def get_root_hash(self) -> str:
        """Get the root hash of the Merkle Tree."""
        return self.root.hash if self.root else ""

    def get_proof(self, index: int) -> list[tuple[str, str]]:
        """
        Get the Merkle inclusion proof for a specific data item.
        Returns list of (sibling_hash, direction) tuples for verification.
        """
        if index < 0 or index >= len(self.data_items):
            return []

        proof: list[tuple[str, str]] = []
        nodes = [MerkleNode(data=item) for item in self.data_items]
        current_index = index

        while len(nodes) > 1:
            next_level = []
            for i in range(0, len(nodes), 2):
                left = nodes[i]
                right = nodes[i + 1] if i + 1 < len(nodes) else nodes[i]

                if i == current_index:
                    proof.append((right.hash, "right"))
                elif i + 1 == current_index:
                    proof.append((left.hash, "left"))

                next_level.append(MerkleNode(left=left, right=right))

            current_index //= 2
            nodes = next_level

        return proof

    @staticmethod
    def verify_proof(data: str, proof: list[tuple[str, str]], root_hash: str) -> bool:
        """Verify a domain-separated Merkle proof for a piece of data."""
        current_hash = hash_leaf(data)

        for sibling_hash, direction in proof:
            if direction == "left":
                current_hash = hash_node(sibling_hash, current_hash)
            else:
                current_hash = hash_node(current_hash, sibling_hash)

        return current_hash == root_hash.lower()
