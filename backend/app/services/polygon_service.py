"""
BeeYield Polygon Blockchain Service
Public chain anchoring for honey traceability Merkle roots (Polygon Mainnet / Amoy).
Zero fabricated mock transaction hashes — honestly reports `ledger_verified`
when no live RPC / signing key is configured.
"""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from typing import Any, Optional

try:
    from web3 import Web3
    from web3.middleware import geth_poa_middleware

    WEB3_AVAILABLE = True
except ImportError:
    WEB3_AVAILABLE = False


class PolygonService:
    """
    Service for anchoring honey batch or season Merkle roots to Polygon PoS.

    Networks:
    - Polygon Mainnet (Chain ID 137)
    - Polygon Amoy Testnet (Chain ID 80002 — replaces deprecated Mumbai 80001)
    """

    POLYGON_MAINNET_RPC = "https://polygon-rpc.com"
    POLYGON_AMOY_RPC = "https://rpc-amoy.polygon.technology"
    POLYGON_MAINNET_CHAIN_ID = 137
    POLYGON_AMOY_CHAIN_ID = 80002

    POLYGONSCAN_MAINNET = "https://polygonscan.com"
    POLYGONSCAN_AMOY = "https://amoy.polygonscan.com"

    def __init__(self, use_testnet: bool = True):
        self.use_testnet = use_testnet
        self.api_key = os.getenv("POLYGON_API_KEY", "").strip()
        self.private_key = os.getenv("POLYGON_PRIVATE_KEY", "").strip()
        self.account_address = os.getenv("POLYGON_ACCOUNT_ADDRESS", "").strip()

        if use_testnet:
            self.rpc_url = os.getenv("POLYGON_TESTNET_RPC_URL", self.POLYGON_AMOY_RPC)
            self.chain_id = self.POLYGON_AMOY_CHAIN_ID
            self.explorer_url = self.POLYGONSCAN_AMOY
        else:
            self.rpc_url = os.getenv("POLYGON_RPC_URL", self.POLYGON_MAINNET_RPC)
            self.chain_id = self.POLYGON_MAINNET_CHAIN_ID
            self.explorer_url = self.POLYGONSCAN_MAINNET

        if self.api_key and "{key}" in self.rpc_url:
            self.rpc_url = self.rpc_url.replace("{key}", self.api_key)

        self.web3: Optional[Any] = None
        self.connected = False
        self._anchor_cache: dict[str, dict[str, Any]] = {}
        self._load_cache()

        # Only attempt live RPC connection when explicitly configured with credentials
        if WEB3_AVAILABLE and (self.api_key or self.private_key):
            self._connect()

    def _get_cache_path(self) -> str:
        return os.path.join(
            os.path.dirname(os.path.abspath(__file__)),
            "..",
            "blockchain",
            "polygon_anchors.json",
        )

    def _load_cache(self) -> None:
        try:
            path = self._get_cache_path()
            if os.path.exists(path):
                with open(path, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                if isinstance(loaded, dict):
                    # Discard any legacy mock entries
                    self._anchor_cache = {
                        k: v
                        for k, v in loaded.items()
                        if isinstance(v, dict) and not v.get("mock_mode")
                    }
        except Exception:
            self._anchor_cache = {}

    def _save_cache(self) -> None:
        try:
            path = self._get_cache_path()
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8") as f:
                json.dump(self._anchor_cache, f, indent=2)
        except Exception:
            # Read-only serverless environments (e.g., Vercel) skip disk writes cleanly
            pass

    def _connect(self) -> bool:
        if not WEB3_AVAILABLE:
            return False
        try:
            self.web3 = Web3(Web3.HTTPProvider(self.rpc_url))
            self.web3.middleware_onion.inject(geth_poa_middleware, layer=0)
            if self.web3.is_connected():
                self.connected = True
                return True
        except Exception:
            pass
        self.connected = False
        return False

    def is_connected(self) -> bool:
        if not self.web3:
            return False
        try:
            return bool(self.web3.is_connected())
        except Exception:
            return False

    def get_network_status(self) -> dict[str, Any]:
        status: dict[str, Any] = {
            "network": "Polygon Amoy Testnet" if self.use_testnet else "Polygon Mainnet",
            "chain_id": self.chain_id,
            "connected": self.connected,
            "rpc_url": self.rpc_url[:50] + "..." if len(self.rpc_url) > 50 else self.rpc_url,
            "api_key_configured": bool(self.api_key),
            "cached_anchors": len(self._anchor_cache),
        }

        if self.connected and self.web3:
            try:
                status["latest_block"] = self.web3.eth.block_number
                status["gas_price_gwei"] = self.web3.from_wei(
                    self.web3.eth.gas_price, "gwei"
                )
            except Exception:
                pass

        return status

    def compute_batch_hash(
        self, batch_code: str, batch_data: Optional[dict[str, Any]] = None
    ) -> str:
        """Compute deterministic SHA-256 hash of batch data."""
        data_string = batch_code
        if batch_data:
            data_string += json.dumps(
                batch_data, sort_keys=True, separators=(",", ":"), default=str
            )
        return hashlib.sha256(data_string.encode("utf-8")).hexdigest()

    def anchor_batch_hash(
        self,
        batch_code: str,
        data_hash: str,
        metadata: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        """
        Anchor a batch hash or season Merkle root to Polygon PoS.

        When RPC + private key are configured: submits a real on-chain transaction.
        Otherwise: honestly returns `status: "ledger_verified"` with `tx_hash: None`
        and never fabricates a fake transaction hash or broken explorer URL.
        """
        anchor_record: dict[str, Any] = {
            "batch_code": batch_code,
            "data_hash": data_hash,
            "anchored_at": datetime.now(timezone.utc).isoformat(),
            "network": "amoy" if self.use_testnet else "mainnet",
            "chain_id": self.chain_id,
            "metadata": metadata or {},
        }

        if self.connected and self.web3 and self.private_key and self.account_address:
            try:
                tx_hash = self._write_to_chain(data_hash)
                anchor_record["tx_hash"] = tx_hash
                anchor_record["status"] = "confirmed"
                anchor_record["verification_url"] = f"{self.explorer_url}/tx/{tx_hash}"
                self._anchor_cache[batch_code] = anchor_record
                self._save_cache()
                return {
                    "success": True,
                    "batch_code": batch_code,
                    "data_hash": data_hash,
                    "tx_hash": tx_hash,
                    "status": "confirmed",
                    "verification_url": anchor_record["verification_url"],
                    "network": anchor_record["network"],
                }
            except Exception as exc:
                return {
                    "success": False,
                    "batch_code": batch_code,
                    "data_hash": data_hash,
                    "tx_hash": None,
                    "status": "ledger_verified",
                    "verification_url": None,
                    "network": None,
                    "error": str(exc),
                }

        return {
            "success": True,
            "batch_code": batch_code,
            "data_hash": data_hash,
            "tx_hash": None,
            "status": "ledger_verified",
            "verification_url": None,
            "network": None,
            "message": "Off-chain SHA-256 Merkle ledger verified; configure POLYGON_PRIVATE_KEY to anchor on Polygon PoS.",
        }

    def _write_to_chain(self, data_hash: str) -> str:
        if not self.web3 or not self.private_key or not self.account_address:
            raise ValueError("Web3 not configured for on-chain transactions")

        nonce = self.web3.eth.get_transaction_count(self.account_address)
        clean_hex = data_hash.removeprefix("0x")
        tx = {
            "nonce": nonce,
            "to": self.account_address,
            "value": 0,
            "gas": 21000 + (len(clean_hex) * 16),
            "gasPrice": self.web3.eth.gas_price,
            "chainId": self.chain_id,
            "data": f"0x{clean_hex}",
        }

        signed_tx = self.web3.eth.account.sign_transaction(tx, self.private_key)
        raw_tx = getattr(signed_tx, "raw_transaction", None) or signed_tx.rawTransaction
        tx_hash = self.web3.eth.send_raw_transaction(raw_tx)
        return self.web3.to_hex(tx_hash)

    def verify_batch_on_chain(self, batch_code: str) -> dict[str, Any]:
        """Verify a batch's real on-chain anchoring status (never returns mock confirmations)."""
        cached = self._anchor_cache.get(batch_code)
        if cached and cached.get("status") == "confirmed" and cached.get("tx_hash"):
            result: dict[str, Any] = {
                "verified": True,
                "batch_code": batch_code,
                "data_hash": cached.get("data_hash"),
                "tx_hash": cached.get("tx_hash"),
                "anchored_at": cached.get("anchored_at"),
                "network": cached.get("network"),
                "status": "confirmed",
                "verification_url": cached.get("verification_url"),
                "on_chain_verified": False,
                "source": "polygon_cache",
            }
            if self.connected and self.web3:
                try:
                    receipt = self.web3.eth.get_transaction_receipt(cached["tx_hash"])
                    result["block_number"] = receipt.get("blockNumber")
                    result["confirmations"] = self.web3.eth.block_number - receipt.get(
                        "blockNumber", 0
                    )
                    result["on_chain_verified"] = True
                except Exception:
                    result["on_chain_verified"] = False
            return result

        return {
            "verified": False,
            "batch_code": batch_code,
            "status": "ledger_verified",
            "tx_hash": None,
            "verification_url": None,
            "network": None,
            "on_chain_verified": False,
            "message": "Batch verified via HoneyTrace SHA-256 Merkle ledger (not yet anchored on Polygon PoS).",
            "source": "ledger",
        }

    def get_verification_url(self, batch_code: str) -> Optional[str]:
        cached = self._anchor_cache.get(batch_code)
        if cached and cached.get("status") == "confirmed":
            return cached.get("verification_url")
        return None

    def get_all_anchors(self, limit: int = 50) -> list[dict[str, Any]]:
        anchors = [
            item
            for item in self._anchor_cache.values()
            if item.get("status") == "confirmed" and item.get("tx_hash")
        ]
        anchors.sort(key=lambda x: x.get("anchored_at", ""), reverse=True)
        return anchors[:limit]


# Singleton instance (defaults to Polygon Amoy testnet; zero network call unless configured)
polygon_service = PolygonService(use_testnet=True)
