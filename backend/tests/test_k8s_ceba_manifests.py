"""
Black-box acceptance tests for CEBA AI k3s & Apache APISIX v2 TLS manifests (R1).

Verifies:
  - `k8s/00-namespace-secrets.yaml`: `Namespace` (`ceba-ai` with restricted PSS
    labels), `Secret` (`ceba-ai-secrets` placeholder templates only, zero real
    secrets), and `Secret` (`ceba-ai-webhook-tls` `kubernetes.io/tls` placeholder).
  - `k8s/01-workloads.yaml`: `ceba-whatsapp-gateway`, `ceba-inbound-worker`,
    `rabbitmq`, and `framesense-v2` with Kubernetes `restricted` PSS, required
    writable mounts (`static`, `/tmp`, `/var/lib/rabbitmq`, `/var/log/rabbitmq`,
    `/app/weights`), ClusterIP-only services (no LoadBalancer/NodePort, and no
    unbacked Service for `ceba-inbound-worker`), and `NetworkPolicy`
    `ceba-internal-isolation` + strict internal ingress rules.
  - `k8s/02-apisix-route.yaml`: `apisix.apache.org/v2` `ApisixTls` and
    `ApisixRoute` exposing ONLY `GET` and `POST` `/whatsapp/webhook` to
    `ceba-whatsapp-gateway:8000` with `limit-req` (`rate=30`, `burst=60`) and
    `client-control` (`max_body_size=262144`), and zero routes to internal
    workloads (`ceba-inbound-worker`, `rabbitmq`, `framesense-v2`).
"""

from __future__ import annotations

from pathlib import Path
import re
from typing import Any, Dict, List

import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]
K8S_DIR = REPO_ROOT / "k8s"
NS_SECRETS_PATH = K8S_DIR / "00-namespace-secrets.yaml"
WORKLOADS_PATH = K8S_DIR / "01-workloads.yaml"
APISIX_ROUTE_PATH = K8S_DIR / "02-apisix-route.yaml"

REQUIRED_SECRET_KEYS = frozenset(
    {
        "WHATSAPP_VERIFY_TOKEN",
        "WHATSAPP_APP_SECRET",
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "RABBITMQ_DEFAULT_USER",
        "RABBITMQ_DEFAULT_PASS",
        "RABBITMQ_URL",
        "POSTGRES_RW_DSN",
        "POSTGRES_RO_DSN",
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "CEBA_KITCHEN_SIGNING_SECRET",
        "MQTT_BROKER_URL",
        "MQTT_USERNAME",
        "MQTT_PASSWORD",
    }
)

_REAL_CREDENTIAL_PATTERNS = (
    re.compile(r"EAA[A-Za-z0-9]{20,}"),  # Meta Graph token
    re.compile(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),  # JWT
    re.compile(r"sk_(?:live|test)_[A-Za-z0-9]{10,}"),  # Stripe
    re.compile(r"sbp_[A-Za-z0-9]{10,}"),  # Supabase token
    re.compile(r"AIza[A-Za-z0-9_-]{20,}"),  # Google API key
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),  # GitHub PAT
    re.compile(r"-----BEGIN (?:RSA |EC )?PRIVATE KEY-----"),  # Real PEM private key
)


def _load_yaml_docs(path: Path) -> List[Dict[str, Any]]:
    assert path.exists(), f"Missing manifest file: {path}"
    raw_text = path.read_text(encoding="utf-8")
    docs = [doc for doc in yaml.safe_load_all(raw_text) if doc is not None]
    assert docs, f"Expected at least one YAML document in {path}"
    for doc in docs:
        assert isinstance(doc, dict), f"Every YAML document in {path} must be a mapping"
    return docs


def _find_doc(
    docs: List[Dict[str, Any]], *, kind: str, name: str | None = None
) -> Dict[str, Any]:
    for doc in docs:
        if doc.get("kind") != kind:
            continue
        if name is None or doc.get("metadata", {}).get("name") == name:
            return doc
    raise AssertionError(f"Missing Kubernetes resource kind={kind!r}, name={name!r}")


def _assert_placeholder_only(key: str, value: Any) -> None:
    text = str(value or "")
    assert text.strip(), f"Secret key {key} must not be empty"
    for pat in _REAL_CREDENTIAL_PATTERNS:
        assert not pat.search(text), f"Real credential pattern detected in secret key {key}"
    upper = text.upper()
    assert any(
        marker in upper for marker in ("REPLACE", "PLACEHOLDER", "CHANGEME", "<")
    ), f"Secret key {key} must use an explicit placeholder template, got {text!r}"


def _assert_restricted_pss(workload_name: str, pod_spec: Dict[str, Any]) -> None:
    assert pod_spec.get("automountServiceAccountToken") is False, (
        f"{workload_name} must set automountServiceAccountToken: false"
    )
    pod_sec = pod_spec.get("securityContext") or {}
    pod_non_root = pod_sec.get("runAsNonRoot") is True
    pod_seccomp = (pod_sec.get("seccompProfile") or {}).get("type") == "RuntimeDefault"

    containers = list(pod_spec.get("containers") or []) + list(
        pod_spec.get("initContainers") or []
    )
    assert containers, f"{workload_name} must define at least one container"

    for c in containers:
        cname = c.get("name", "<unnamed>")
        csec = c.get("securityContext") or {}
        assert pod_non_root or csec.get("runAsNonRoot") is True, (
            f"{workload_name}/{cname} must enforce runAsNonRoot: true"
        )
        assert csec.get("allowPrivilegeEscalation") is False, (
            f"{workload_name}/{cname} must set allowPrivilegeEscalation: false"
        )
        assert csec.get("readOnlyRootFilesystem") is True, (
            f"{workload_name}/{cname} must set readOnlyRootFilesystem: true"
        )
        caps = csec.get("capabilities") or {}
        dropped = caps.get("drop") or []
        assert "ALL" in dropped, (
            f"{workload_name}/{cname} must drop ALL capabilities"
        )
        assert not (caps.get("add") or []), (
            f"{workload_name}/{cname} must not add capabilities"
        )
        c_seccomp = (csec.get("seccompProfile") or {}).get("type") == "RuntimeDefault"
        assert pod_seccomp or c_seccomp, (
            f"{workload_name}/{cname} must use RuntimeDefault seccompProfile"
        )


def _mount_map(workload: Dict[str, Any]) -> Dict[str, str]:
    pod_spec = workload["spec"]["template"]["spec"]
    volumes_by_name: Dict[str, Dict[str, Any]] = {
        v["name"]: v for v in (pod_spec.get("volumes") or []) if "name" in v
    }
    for vct in workload["spec"].get("volumeClaimTemplates") or []:
        vname = vct.get("metadata", {}).get("name")
        if vname:
            volumes_by_name[vname] = {"persistentVolumeClaimTemplate": vct}

    mounts: Dict[str, str] = {}
    for c in pod_spec.get("containers") or []:
        for vm in c.get("volumeMounts") or []:
            vol_name = vm.get("name")
            mount_path = vm.get("mountPath")
            if vol_name and mount_path:
                assert vol_name in volumes_by_name, (
                    f"Mount {mount_path} references undefined volume {vol_name}"
                )
                assert vm.get("readOnly") is not True, (
                    f"Writable mount {mount_path} must not be readOnly"
                )
                mounts[mount_path] = vol_name
    return mounts


def test_namespace_and_secrets_manifest() -> None:
    docs = _load_yaml_docs(NS_SECRETS_PATH)

    ns = _find_doc(docs, kind="Namespace", name="ceba-ai")
    assert ns.get("apiVersion") == "v1"
    labels = ns["metadata"].get("labels") or {}
    assert labels.get("app.kubernetes.io/part-of") == "ceba-ai"
    assert labels.get("pod-security.kubernetes.io/enforce") == "restricted"
    assert labels.get("pod-security.kubernetes.io/warn") == "restricted"

    app_secret = _find_doc(docs, kind="Secret", name="ceba-ai-secrets")
    assert app_secret.get("apiVersion") == "v1"
    assert app_secret["metadata"].get("namespace") == "ceba-ai"
    assert app_secret.get("type") == "Opaque"
    string_data = app_secret.get("stringData") or {}
    missing_keys = REQUIRED_SECRET_KEYS - set(string_data.keys())
    assert not missing_keys, f"Missing keys in ceba-ai-secrets: {sorted(missing_keys)}"
    for key, val in string_data.items():
        _assert_placeholder_only(key, val)

    tls_secret = _find_doc(docs, kind="Secret", name="ceba-ai-webhook-tls")
    assert tls_secret.get("apiVersion") == "v1"
    assert tls_secret["metadata"].get("namespace") == "ceba-ai"
    assert tls_secret.get("type") == "kubernetes.io/tls"
    tls_data = tls_secret.get("stringData") or tls_secret.get("data") or {}
    assert {"tls.crt", "tls.key"} <= set(tls_data.keys())
    for key in ("tls.crt", "tls.key"):
        _assert_placeholder_only(key, tls_data[key])


def test_workloads_pss_mounts_and_internal_services() -> None:
    docs = _load_yaml_docs(WORKLOADS_PATH)

    for doc in docs:
        assert doc.get("metadata", {}).get("namespace") == "ceba-ai", (
            f"All workload resources must reside in namespace ceba-ai: {doc.get('metadata')}"
        )

    # 1. Workloads & restricted PSS + required writable mounts
    gateway = _find_doc(docs, kind="Deployment", name="ceba-whatsapp-gateway")
    worker = _find_doc(docs, kind="Deployment", name="ceba-inbound-worker")
    rabbitmq = _find_doc(docs, kind="StatefulSet", name="rabbitmq")
    framesense = _find_doc(docs, kind="Deployment", name="framesense-v2")

    for name, workload in (
        ("ceba-whatsapp-gateway", gateway),
        ("ceba-inbound-worker", worker),
        ("rabbitmq", rabbitmq),
        ("framesense-v2", framesense),
    ):
        _assert_restricted_pss(name, workload["spec"]["template"]["spec"])

    # Gateway specifics
    gw_mounts = _mount_map(gateway)
    assert "/app/backend/app/static" in gw_mounts
    assert "/tmp" in gw_mounts  # noqa: S108
    gw_c = gateway["spec"]["template"]["spec"]["containers"][0]
    assert gw_c.get("workingDir") == "/app"
    gw_env = {e["name"]: e for e in gw_c.get("env") or [] if "name" in e}
    assert gw_env.get("PYTHONPATH", {}).get("value") == "/app/backend"
    assert any(p.get("containerPort") == 8000 for p in gw_c.get("ports") or [])
    for probe_name in ("livenessProbe", "readinessProbe"):
        http_get = (gw_c.get(probe_name) or {}).get("httpGet") or {}
        assert http_get.get("path") == "/api/v1/health"
        assert http_get.get("port") == 8000

    # Inbound worker specifics
    wk_mounts = _mount_map(worker)
    assert "/tmp" in wk_mounts  # noqa: S108
    wk_c = worker["spec"]["template"]["spec"]["containers"][0]
    assert wk_c.get("workingDir") == "/app"
    wk_cmd = " ".join(str(x) for x in (wk_c.get("command") or []) + (wk_c.get("args") or []))
    assert "app.services.rabbitmq_consumer" in wk_cmd
    wk_env = {e["name"]: e for e in wk_c.get("env") or [] if "name" in e}
    assert wk_env.get("PYTHONPATH", {}).get("value") == "/app/backend"
    assert "framesense-v2" in str(wk_env.get("FRAMESENSE_SERVICE_URL", {}).get("value", ""))
    assert "8001" in str(wk_env.get("FRAMESENSE_SERVICE_URL", {}).get("value", ""))
    assert not (wk_c.get("ports") or []), "ceba-inbound-worker must not expose HTTP container ports"

    # RabbitMQ specifics
    rmq_pod_spec = rabbitmq["spec"]["template"]["spec"]
    rmq_pod_sec = rmq_pod_spec.get("securityContext") or {}
    rmq_c = rmq_pod_spec["containers"][0]
    rmq_c_sec = rmq_c.get("securityContext") or {}
    assert (rmq_pod_sec.get("runAsUser") == 999) or (rmq_c_sec.get("runAsUser") == 999)
    assert rmq_pod_sec.get("fsGroup") == 999
    rmq_mounts = _mount_map(rabbitmq)
    assert "/var/lib/rabbitmq" in rmq_mounts
    assert "/var/log/rabbitmq" in rmq_mounts
    assert "/tmp" in rmq_mounts  # noqa: S108
    rmq_ports = {p.get("containerPort") for p in rmq_c.get("ports") or []}
    assert {5672, 15672, 15692} <= rmq_ports

    # FrameSense-v2 specifics
    fs_mounts = _mount_map(framesense)
    assert "/app/weights" in fs_mounts
    assert "/tmp" in fs_mounts  # noqa: S108
    fs_c = framesense["spec"]["template"]["spec"]["containers"][0]
    assert any(p.get("containerPort") == 8001 for p in fs_c.get("ports") or [])
    for probe_name in ("livenessProbe", "readinessProbe"):
        http_get = (fs_c.get(probe_name) or {}).get("httpGet") or {}
        assert http_get.get("path") == "/health"
        assert http_get.get("port") == 8001

    # 2. Services: ClusterIP only, zero Service for ceba-inbound-worker
    services = [d for d in docs if d.get("kind") == "Service"]
    svc_by_name = {s["metadata"]["name"]: s for s in services}
    assert set(svc_by_name.keys()) == {"ceba-whatsapp-gateway", "rabbitmq", "framesense-v2"}
    assert "ceba-inbound-worker" not in svc_by_name

    for sname, svc in svc_by_name.items():
        svc_type = svc["spec"].get("type", "ClusterIP")
        assert svc_type == "ClusterIP", f"Service {sname} must be ClusterIP-only, got {svc_type!r}"
        ports = {p.get("port") for p in svc["spec"].get("ports") or []}
        assert 8080 not in ports, f"Service {sname} must not expose unbacked port 8080"

    assert {p["port"] for p in svc_by_name["ceba-whatsapp-gateway"]["spec"]["ports"]} == {8000}
    assert {5672, 15672, 15692} <= {p["port"] for p in svc_by_name["rabbitmq"]["spec"]["ports"]}
    assert {p["port"] for p in svc_by_name["framesense-v2"]["spec"]["ports"]} == {8001}


def test_network_policies_enforce_ceba_internal_isolation() -> None:
    docs = _load_yaml_docs(WORKLOADS_PATH)
    netpols = [d for d in docs if d.get("kind") == "NetworkPolicy"]
    by_name = {np["metadata"]["name"]: np for np in netpols}

    assert "ceba-internal-isolation" in by_name
    iso = by_name["ceba-internal-isolation"]
    assert iso.get("apiVersion") == "networking.k8s.io/v1"
    assert "Ingress" in (iso["spec"].get("policyTypes") or [])

    # Never allow public/wildcard ipBlock ingress on any NetworkPolicy in ceba-ai
    for np_name, np_doc in by_name.items():
        for rule in np_doc["spec"].get("ingress") or []:
            for peer in rule.get("from") or []:
                assert "ipBlock" not in peer, (
                    f"NetworkPolicy {np_name} must not open CIDR ipBlock ingress"
                )

    # Default deny or explicit isolation must protect ceba-inbound-worker, rabbitmq, framesense-v2
    for np_name, np_doc in by_name.items():
        target = (np_doc["spec"].get("podSelector") or {}).get("matchLabels", {}).get(
            "app.kubernetes.io/name"
        )
        if target == "ceba-inbound-worker":
            assert not (np_doc["spec"].get("ingress") or []), (
                "ceba-inbound-worker must receive zero ingress"
            )
        elif target in {"rabbitmq", "framesense-v2"}:
            allowed_pods = {
                peer.get("podSelector", {}).get("matchLabels", {}).get("app.kubernetes.io/name")
                for rule in (np_doc["spec"].get("ingress") or [])
                for peer in (rule.get("from") or [])
            }
            assert allowed_pods <= {"ceba-whatsapp-gateway", "ceba-inbound-worker"}
            assert all(
                "namespaceSelector" not in peer
                for rule in (np_doc["spec"].get("ingress") or [])
                for peer in (rule.get("from") or [])
            ), f"{np_name} must keep {target} strictly intra-namespace"

    # Gateway ingress allows only APISIX on port 8000
    gw_policies = [
        np
        for np in netpols
        if (np["spec"].get("podSelector") or {}).get("matchLabels", {}).get(
            "app.kubernetes.io/name"
        )
        == "ceba-whatsapp-gateway"
    ]
    assert gw_policies, "Missing NetworkPolicy allowing APISIX -> ceba-whatsapp-gateway:8000"
    gw_ports = {
        p.get("port")
        for np in gw_policies
        for rule in (np["spec"].get("ingress") or [])
        for p in (rule.get("ports") or [])
    }
    assert gw_ports == {8000}


def test_apisix_tls_and_webhook_only_route() -> None:
    docs = _load_yaml_docs(APISIX_ROUTE_PATH)

    tls = _find_doc(docs, kind="ApisixTls", name="ceba-whatsapp-tls")
    assert tls.get("apiVersion") == "apisix.apache.org/v2"
    assert tls["metadata"].get("namespace") == "ceba-ai"
    assert "webhook.beeyield.com" in (tls["spec"].get("hosts") or [])
    assert tls["spec"].get("secret") == {
        "name": "ceba-ai-webhook-tls",
        "namespace": "ceba-ai",
    }

    route = _find_doc(docs, kind="ApisixRoute", name="ceba-whatsapp-webhook-route")
    assert route.get("apiVersion") == "apisix.apache.org/v2"
    assert route["metadata"].get("namespace") == "ceba-ai"

    http_rules = route["spec"].get("http") or []
    assert len(http_rules) == 1, "ApisixRoute must expose a single webhook rule only"
    rule = http_rules[0]
    match = rule.get("match") or {}
    assert match.get("paths") == ["/whatsapp/webhook"]
    assert set(match.get("methods") or []) == {"GET", "POST"}

    backends = rule.get("backends") or []
    assert len(backends) == 1
    assert backends[0].get("serviceName") == "ceba-whatsapp-gateway"
    assert backends[0].get("servicePort") == 8000

    plugins = {p["name"]: p for p in (rule.get("plugins") or []) if "name" in p}
    assert "limit-req" in plugins
    assert plugins["limit-req"].get("enable") is True
    assert plugins["limit-req"]["config"]["rate"] == 30
    assert plugins["limit-req"]["config"]["burst"] == 60

    assert "client-control" in plugins
    assert plugins["client-control"].get("enable") is True
    assert plugins["client-control"]["config"]["max_body_size"] == 262144

    raw_route_yaml = APISIX_ROUTE_PATH.read_text(encoding="utf-8")
    for forbidden_target in ("ceba-inbound-worker", "rabbitmq", "framesense-v2"):
        assert forbidden_target not in raw_route_yaml, (
            f"Internal service {forbidden_target} must never appear in APISIX route manifest"
        )
