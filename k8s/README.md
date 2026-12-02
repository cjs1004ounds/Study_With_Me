# 쿠버네티스 배포

Kustomize로 공통 리소스(`base`)와 환경별 설정(`overlays`)을 나눴습니다.

```
k8s/
├── base/                 # 모든 환경 공통
│   ├── api.yaml          # API Deployment, Service (initContainer로 DB 마이그레이션)
│   ├── worker.yaml       # Celery 워커
│   ├── web.yaml          # nginx 정적 파일 서버
│   ├── ingress.yaml      # /api → api, / → web
│   ├── hpa.yaml          # api, worker 오토스케일링
│   └── pdb.yaml
└── overlays/
    ├── local/            # kind, minikube, k3d (DB, Redis, MinIO까지 클러스터 안에)
    └── prod/             # 운영 (RDS, ElastiCache, S3 사용)
```

## 구성

```
                 Ingress (ingress-nginx)
                 ├── /api  → Service api  → Deployment api (HPA 2~6)
                 └── /     → Service web  → Deployment web (nginx)

Deployment worker (HPA 1~4) ── Redis 큐에서 생성 작업을 꺼내 처리
api, worker ── PostgreSQL, S3
```

설정값은 `app-config`(ConfigMap)와 `app-secrets`(Secret) 두 곳에서 환경 변수로 들어갑니다.
Kustomize가 이름 뒤에 내용 해시를 붙이기 때문에, 값을 바꾸면 파드가 자동으로 다시 뜹니다.

## 로컬 클러스터에서 실행하기

kind 기준입니다. minikube, k3d도 이미지를 넣는 명령만 다르고 나머지는 같습니다.

1. 클러스터와 ingress-nginx를 준비합니다.

   ```bash
   kind create cluster --name study --config - <<'EOF'
   kind: Cluster
   apiVersion: kind.x-k8s.io/v1alpha4
   nodes:
     - role: control-plane
       kubeadmConfigPatches:
         - |
           kind: InitConfiguration
           nodeRegistration:
             kubeletExtraArgs:
               node-labels: "ingress-ready=true"
       extraPortMappings:
         - containerPort: 80
           hostPort: 80
   EOF
   kubectl apply -f https://kind.sigs.k8s.io/examples/ingress/deploy-ingress-nginx.yaml
   kubectl -n ingress-nginx wait --for=condition=ready pod -l app.kubernetes.io/component=controller --timeout=120s
   ```

   HPA가 동작하려면 metrics-server도 필요합니다. 없어도 나머지는 정상적으로 뜹니다.

2. 이미지를 빌드해서 클러스터에 넣습니다.

   ```bash
   make k8s-images
   kind load docker-image study-with-me-api:dev study-with-me-web:dev --name study
   ```

3. 배포합니다.

   ```bash
   make k8s-local
   kubectl -n study-with-me get pods -w
   ```

4. http://study.localhost 에 접속합니다. 영상 파일은 http://minio.localhost 에서 받아 옵니다.
   (`*.localhost` 주소는 대부분의 브라우저가 자동으로 내 컴퓨터로 연결합니다)

정리할 때는 `kubectl delete -k k8s/overlays/local` 또는 `kind delete cluster --name study`.

## 운영 배포 (EKS 기준)

미리 준비할 것:

| 항목 | 예시 |
| --- | --- |
| 클러스터 | EKS, ingress-nginx, cert-manager, metrics-server |
| DB | RDS for PostgreSQL 16 |
| 큐 | ElastiCache for Redis |
| 저장소 | S3 버킷 + CloudFront (`S3_PUBLIC_URL`) |
| 이미지 | `ghcr.io/cjs1004ounds/study-with-me-api`, `study-with-me-web` |

1. `overlays/prod/kustomization.yaml`에서 도메인, Redis 주소, 이미지 태그를 바꿉니다.
2. 비밀값 파일을 만듭니다. 이 파일은 깃에 올라가지 않습니다.

   ```bash
   cp k8s/overlays/prod/secrets.env.example k8s/overlays/prod/secrets.env
   ```

3. 적용 전에 결과를 확인하고 배포합니다.

   ```bash
   kubectl kustomize k8s/overlays/prod | less
   kubectl apply -k k8s/overlays/prod
   ```

4. 새 버전 배포는 이미지 태그만 바꿔서 다시 적용하면 됩니다.

   ```bash
   cd k8s/overlays/prod
   kustomize edit set image \
     study-with-me-api=ghcr.io/cjs1004ounds/study-with-me-api:0.2.0 \
     study-with-me-web=ghcr.io/cjs1004ounds/study-with-me-web:0.2.0
   kubectl apply -k .
   ```

### S3 권한

액세스 키 대신 IRSA(서비스 계정에 IAM 역할 연결)를 쓰는 것을 권장합니다.
그럴 때는 `secrets.env`의 `S3_ACCESS_KEY`, `S3_SECRET_KEY`를 비워 두고,
api와 worker 파드에 IAM 역할이 연결된 ServiceAccount를 지정하면 됩니다.

### 비밀값 관리

`secretGenerator`는 시작하기 쉬운 방법입니다. 팀으로 운영한다면
External Secrets Operator로 AWS Secrets Manager 값을 가져오거나 Sealed Secrets를 쓰는 편이 안전합니다.

## 오토스케일링

| 대상 | 기준 | 범위 |
| --- | --- | --- |
| api | CPU 70% | 2~6 |
| worker | CPU 75% | 1~4, 줄어들 때는 10분 기다림 |

워커는 대기 중인 작업 수로 늘리는 편이 더 정확합니다. KEDA를 설치했다면 `hpa.yaml`의 worker 부분 대신 아래처럼 쓸 수 있습니다.

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: worker
spec:
  scaleTargetRef:
    name: worker
  minReplicaCount: 1
  maxReplicaCount: 4
  triggers:
    - type: redis
      metadata:
        address: redis:6379
        listName: celery
        listLength: "2"
```

ComfyUI로 실제 영상을 만들 때는 GPU 노드 그룹을 따로 두고, 워커에 `nodeSelector`와 `tolerations`를 추가하면 됩니다.

## 확인 명령

```bash
kubectl -n study-with-me get pods,svc,ingress,hpa
kubectl -n study-with-me logs deploy/api -c migrate   # 마이그레이션 로그
kubectl -n study-with-me logs deploy/worker -f
kubectl -n study-with-me rollout status deploy/api
```
