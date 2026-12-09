# BeeYield AI — CloudNativePG (`postgresql.cnpg.io/v1`) HA Cluster

Hardened 3-node PostgreSQL 16.4 cluster in namespace `beeyield-ai` featuring:

- **Zero-RPO High Availability:** 3 instances with quorum synchronous replication (`method: any`, `number: 1`, `dataDurability: required`) plus continuous parallel WAL archiving (`barmanObjectStore`, `30d` PITR retention).
- **Read/Write PgBouncer Split:** Dual HA `transaction`-mode Poolers:
  - `beeyield-pg-pooler-rw.beeyield-ai.svc:5432` — telemetry ingestion, comb photo writes, active-learning verification.
  - `beeyield-pg-pooler-ro.beeyield-ai.svc:5432` — `date_bin` timeline and analytics queries routed to streaming replicas.
- **Full Observability:** Prometheus `PodMonitor` specs for PostgreSQL (`:9187`) and PgBouncer (`:9127`), custom BeeYield AI SQL metrics (`beeyield-cnpg-custom-metrics`), and `PrometheusRule` alerts (`beeyield-pg-alerts`).
- **Production Hardening:** `pod-security.kubernetes.io/enforce: restricted`, `enableSuperuserAccess: false`, TLS + `scram-sha-256` `pg_hba`, dedicated WAL PVC, required pod anti-affinity across nodes, and `NetworkPolicy` isolation.

## Pre-Deployment Checklist

1. Replace the placeholder `Secret` values in `00-namespace-and-config.yaml` using SealedSecrets, SOPS, or ExternalSecrets before deploying to production.
2. Update `storageClass` (`local-path`) in `01-cnpg-cluster.yaml` to your production block storage class (e.g., Ceph RBD, Longhorn, EBS gp3, Cinder).
3. Update `endpointURL` and `destinationPath` under `backup.barmanObjectStore` (omit `endpointURL` when targeting AWS S3).
4. On 1–2 node dev clusters, change `podAntiAffinityType: required` to `preferred`.

## Apply & Verify

```bash
kubectl apply -k infra/k8s/beeyield-ai/cnpg/
# or:
kubectl apply -f infra/k8s/beeyield-ai/cnpg/

kubectl cnpg status beeyield-pg -n beeyield-ai
```

Verify:
- `Ready instances: 3`
- `Continuous Backup status: Working`
- At least 1 replica listed under `Synchronous standbys`

## FastAPI `asyncpg` & Alembic Connection Rules

- **Application RW/RO engines:** Always disable prepared-statement caching (`statement_cache_size=0`) when connecting through PgBouncer in `transaction` mode. See `backend/app/db/cnpg_engines.py` for the reusable `get_rw_engine()`, `get_ro_engine()`, and `get_migration_engine()` helpers.
- **Alembic migrations:** Always connect directly to `beeyield-pg-rw.beeyield-ai.svc:5432` (not the transaction pooler) so DDL advisory locks stay pinned to a single backend session.
