# BeeYield AI — CloudNativePG (`postgresql.cnpg.io/v1`) HA Cluster

Hardened 3-node PostgreSQL 16.4 cluster in namespace `beeyield-ai` featuring:

- **Zero-RPO High Availability:** 3 instances with quorum synchronous replication (`method: any`, `number: 1`, `dataDurability: required`) plus continuous parallel WAL archiving (`barmanObjectStore`, `30d` PITR retention).
- **Read/Write PgBouncer Split:** Dual HA `transaction`-mode Poolers:
  - `beeyield-pg-pooler-rw.beeyield-ai.svc:5432` — telemetry ingestion, comb photo writes, active-learning verification.
  - `beeyield-pg-pooler-ro.beeyield-ai.svc:5432` — `date_bin` timeline and analytics queries routed to streaming replicas.
- **Zero-Plaintext Secret Management:** Plaintext `Secret` objects are excluded from Git. Production syncs credentials via ExternalSecrets Operator (`00b-external-secrets.yaml`) or SealedSecrets / direct cluster bootstrap via `bootstrap-secrets.ps1`.
- **Full Observability:** Prometheus `PodMonitor` specs for PostgreSQL (`:9187`) and PgBouncer (`:9127`), custom BeeYield AI SQL metrics (`beeyield-cnpg-custom-metrics`), and `PrometheusRule` alerts (`beeyield-pg-alerts`).
- **Production Hardening:** `pod-security.kubernetes.io/enforce: restricted`, `enableSuperuserAccess: false`, TLS + `scram-sha-256` `pg_hba`, dedicated WAL PVC, required pod anti-affinity across nodes, and `NetworkPolicy` isolation.

## Deploy (Production Overlay)

Uses ExternalSecrets (`ClusterSecretStore: beeyield-secret-store`) and replicated block storage (`gp3` — edit `overlays/prod/cluster-prod-patch.yaml` to `ceph-rbd` or `longhorn` if not on AWS EKS):

```bash
kubectl apply -k infra/k8s/beeyield-ai/cnpg/overlays/prod/
kubectl cnpg status beeyield-pg -n beeyield-ai
```

## Deploy (Dev / Local Overlay — k3s, kind, minikube)

1. Bootstrap secrets out-of-band (never committed to Git):
```powershell
$env:S3_ACCESS_KEY_ID="minio-key"
$env:S3_ACCESS_SECRET_KEY="minio-secret"
.\infra\k8s\beeyield-ai\cnpg\bootstrap-secrets.ps1
# Or generate Git-safe SealedSecrets:
.\infra\k8s\beeyield-ai\cnpg\bootstrap-secrets.ps1 -SealOnly
```
2. Apply dev overlay (`1` instance, `local-path`, `preferred` anti-affinity):
```bash
kubectl apply -k infra/k8s/beeyield-ai/cnpg/overlays/dev/
kubectl cnpg status beeyield-pg -n beeyield-ai
```

## Verification Checklist

- `Ready instances: 3` (prod) / `1` (dev)
- `Continuous Backup status: Working`
- At least 1 replica listed under `Synchronous standbys` (prod)

## FastAPI `asyncpg` & Alembic Connection Rules

- **Application RW/RO engines:** Always disable prepared-statement caching (`statement_cache_size=0`) when connecting through PgBouncer in `transaction` mode. See `backend/app/db/cnpg_engines.py` for `get_rw_engine()`, `get_ro_engine()`, and `get_migration_engine()`.
- **Alembic migrations:** Always connect directly to `beeyield-pg-rw.beeyield-ai.svc:5432` (not the transaction pooler) so DDL advisory locks stay pinned to a single backend session.
