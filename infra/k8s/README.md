# Kubernetes (phase 6)

```
infra/k8s/
  helm/collab-workspace/   Helm chart (api + web)
  local/kind-config.yaml   kind cluster with ingress port mappings
  local/postgres-redis.yaml  throwaway Postgres + Redis for local clusters
```

The chart ships, for both `api` and `web`: Deployment (RollingUpdate, maxUnavailable 0 / maxSurge 1,
preStop sleep + grace period so WebSocket clients drain), Service, HPA (CPU), PodDisruptionBudget,
startup/liveness/readiness probes (api: `/health` and `/ready`), resource requests/limits, a hardened
securityContext (non-root, read-only root FS with a `/tmp` emptyDir, all capabilities dropped), soft
anti-affinity plus topology spread. Shared: ServiceAccount, Ingress (nginx, 3600s proxy timeouts for
WebSockets; `/auth /workspaces /collab /health` go to the api, everything else to web), optional
Secret (or reference `secrets.existingSecret`), and an optional prometheus-operator `ServiceMonitor`.

Because the web image is built with an empty `NEXT_PUBLIC_API_URL` (same origin), the Ingress is the
single entry point. If your web image was built with a different value, rebuild it for the cluster.

## Prerequisites

`docker`, `kind`, `kubectl`, `helm` (3.x).

## 1. Create a kind cluster

```bash
kind create cluster --config infra/k8s/local/kind-config.yaml
```

Ports 80/443 of the node are mapped to host 8080/8443.

## 2. Install ingress-nginx

```bash
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml
kubectl -n ingress-nginx wait --for=condition=ready pod -l app.kubernetes.io/component=controller --timeout=120s
```

## 3. (Optional) Install kube-prometheus-stack

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
helm install monitoring prometheus-community/kube-prometheus-stack -n monitoring --create-namespace \
  --set grafana.adminPassword=admin
```

The release name `monitoring` matters: the chart's default `serviceMonitor.labels` is `release: monitoring`,
which is what that Prometheus selects on. Grafana: `kubectl -n monitoring port-forward svc/monitoring-grafana 3001:80`.
Import `infra/observability/grafana/dashboards/collab-workspace.json` through the Grafana UI and pick the
Prometheus data source (the dashboard references a data source with uid `prometheus`; in kube-prometheus-stack
the default one has a different uid, so choose it on import or edit the uid).

## 4. Build and load images

Run from the repo root (build args as in `docker-compose.yml`, but with same-origin API URL):

```bash
docker build -f apps/api/Dockerfile -t collab-workspace-api:local .
docker build -f apps/web/Dockerfile -t collab-workspace-web:local --build-arg NEXT_PUBLIC_API_URL= .
kind load docker-image collab-workspace-api:local collab-workspace-web:local --name collab
```

## 5. Deploy

```bash
kubectl create namespace collab
kubectl -n collab apply -f infra/k8s/local/postgres-redis.yaml
helm upgrade --install collab infra/k8s/helm/collab-workspace -n collab \
  -f infra/k8s/helm/collab-workspace/values-local.yaml
kubectl -n collab rollout status deploy/collab-collab-workspace-api
```

Open http://localhost:8080 (API health: http://localhost:8080/health).

With metrics scraped by kube-prometheus-stack, add `--set serviceMonitor.enabled=true`.

## Production-style install

Create a Secret with `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` and reference it, set images and host:

```bash
kubectl -n collab create secret generic collab-secrets \
  --from-literal=DATABASE_URL=... --from-literal=REDIS_URL=... --from-literal=JWT_SECRET=...
helm upgrade --install collab infra/k8s/helm/collab-workspace -n collab \
  --set secrets.existingSecret=collab-secrets \
  --set api.image.repository=ghcr.io/OWNER/collab-api --set api.image.tag=1.0.0 \
  --set web.image.repository=ghcr.io/OWNER/collab-web --set web.image.tag=1.0.0 \
  --set ingress.host=collab.example.com --set ingress.tls.enabled=true --set ingress.tls.secretName=collab-tls \
  --set serviceMonitor.enabled=true
```

## Validate the chart

```bash
helm lint infra/k8s/helm/collab-workspace
helm template collab infra/k8s/helm/collab-workspace | kubeconform -strict -ignore-missing-schemas -
```

## Clean up

```bash
helm -n collab uninstall collab && kind delete cluster --name collab
```
