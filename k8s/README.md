# 쿠버네티스 배포

Kustomize로 공통 리소스(`base`), 같이 쓰는 묶음(`components`), 환경별 설정(`overlays`)을 나눴습니다.

```
k8s/
├── base/                      # 모든 환경 공통: api, worker, web, Ingress, HPA, PDB
├── components/
│   ├── datastores/            # 클러스터 안의 PostgreSQL, Redis
│   ├── minio/                 # 클러스터 안의 S3 호환 저장소와 /storage 경로 (내 컴퓨터용)
│   └── network-policies/      # 파드끼리 필요한 연결만 허용
├── overlays/
│   ├── local/                 # 내 컴퓨터 (k3d)
│   ├── k3s/                   # EC2 한 대에 k3s (지금 쓰는 운영 구성)
│   └── prod/                  # 나중에 EKS + RDS + ElastiCache + S3로 옮길 때
└── cluster/                   # 클러스터에 한 번만 적용하는 설정 (인증서 발급, Traefik)
```

## 구성

```
인터넷 ─ Traefik (k3s 기본 포함)
          ├── /api/auth  → api   (1분에 10번 제한)
          ├── /api       → api   (IP당 초당 50번 제한)
          └── /          → web   (nginx 정적 파일)

api, worker ─ postgres, redis   (이 연결만 허용)
api, worker ─ AWS S3            (EC2에 붙인 IAM 역할로 접근)
브라우저    ─ AWS S3 public/    (생성 결과만 주소로 바로 받기)
```

- **Ingress 컨트롤러는 Traefik**을 씁니다. ingress-nginx는 2026년 3월에 지원이 끝났습니다.
- **NetworkPolicy**: 기본은 모든 들어오는 연결을 막아요. 위 그림의 길만 열어 두었고, DB와 Redis는 api와 worker만 접근할 수 있어요.
- **파일 저장소**: 운영은 AWS S3를 써요. 생성 결과(`public/`)만 버킷 정책으로 공개하고, 올린 원본(`private/`)은 API가 주인을 확인한 뒤 전달해요. 액세스 키는 만들지 않고 EC2의 IAM 역할을 써요.
- **HTTPS**: cert-manager가 Let's Encrypt 인증서를 자동으로 받고 갱신해요. http로 들어오면 https로 보내요.
- **도메인**: `overlays/k3s/site.env`의 `SITE_HOST` 한 줄만 바꾸면 접속 주소, 로그인 주소, 인증서에 모두 들어가요.

## EC2에 배포하기 (k3s)

AWS 콘솔에서 EC2, 보안 그룹, S3 버킷, IAM 역할을 만드는 방법은 [docs/aws-setup.md](../docs/aws-setup.md)에 있어요.
아래는 서버에 SSH로 접속한 뒤의 순서예요.

### 1. 스왑 메모리 추가 (메모리 2GB 서버)

t3.small은 메모리가 2GB라서 디스크 2GB를 예비 메모리(스왑)로 붙여 둬요. 메모리가 잠깐 모자랄 때 서버가 멈추지 않게 해 줘요.

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab   # 다시 켜도 유지
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf  # 꼭 필요할 때만 스왑 사용
sudo sysctl --system
free -h                  # Swap 줄에 2.0Gi가 보이면 성공
```

t3.medium 이상이면 건너뛰어도 돼요.

### 2. Ubuntu 26.04 AppArmor 임시 조치

Ubuntu 26.04의 최근 커널(7.0.0-1018-aws에서 확인)에서는 containerd 컨테이너의 AppArmor 라벨이 바뀌어서, 시작할 때 `gosu`로 권한을 낮추는 이미지(`postgres:16-alpine` 등)가 CPU만 쓰면서 멈춰요. Canonical에 버그([LP #2172531](https://bugs.launchpad.net/bugs/2172531))로 올라가 있어요.

고쳐진 커널이 나올 때까지 아래 설정으로 피해요.

```bash
echo 'kernel.apparmor_restrict_unprivileged_unconfined=0' | sudo tee /etc/sysctl.d/99-k3s-apparmor.conf
sudo sysctl --system
```

이 설정은 Ubuntu 26.04가 켜 두는 보안 강화 항목 하나(로그인한 일반 사용자가 AppArmor 프로필을 바꿔 권한 제한을 우회하는 것을 막음)를 꺼요. 관리자 계정만 쓰는 서버라 영향은 작지만, 커널이 고쳐지면 되돌려 주세요.

```bash
sudo rm /etc/sysctl.d/99-k3s-apparmor.conf && sudo sysctl -w kernel.apparmor_restrict_unprivileged_unconfined=1
```

이미 떠 있는 파드는 다시 시작해야 새 설정이 적용돼요.

### 3. k3s 설치

```bash
curl -sfL https://get.k3s.io | sh -

# ubuntu 사용자로 kubectl을 쓸 수 있게 설정
mkdir -p ~/.kube
sudo cp /etc/rancher/k3s/k3s.yaml ~/.kube/config
sudo chown $USER ~/.kube/config
kubectl get nodes        # STATUS가 Ready면 성공
```

k3s에는 Traefik, metrics-server, 디스크 저장소가 기본으로 들어 있어요.

`overlays/k3s`는 메모리 2GB 서버 기준이라 api, worker, web을 한 개씩만 띄우고 자동 확장(HPA)은 꺼 둬요. 서버를 t3.medium 이상으로 올리면 `kustomization.yaml`의 HPA 삭제 패치를 지워서 다시 켤 수 있어요.

### 4. 클러스터 설정 (한 번만)

```bash
git clone https://github.com/cjs1004ounds/Study_With_Me.git
cd Study_With_Me

# 접속한 사람의 실제 IP를 Traefik이 알 수 있게 (요청 수 제한에 필요)
kubectl apply -f k8s/cluster/traefik-config.yaml

# 인증서 발급 도구 설치
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/latest/download/cert-manager.yaml
kubectl -n cert-manager rollout status deploy/cert-manager-webhook

# cert-issuer.yaml 의 email을 내 메일로 바꾼 뒤
kubectl apply -f k8s/cluster/cert-issuer.yaml
```

### 5. 설정값 채우기

```bash
cd k8s/overlays/k3s
cp app.env.example app.env
cp datastore.env.example datastore.env
openssl rand -hex 24     # 나온 값을 POSTGRES_PASSWORD에
nano datastore.env
nano app.env             # 카카오, 네이버 키
```

`app.env`, `datastore.env`는 깃에 올라가지 않아요. 서버에만 두세요.
도메인은 `site.env`에 이미 `lampling.study`로 들어 있어요.

### 6. 배포

도메인의 DNS A 레코드가 EC2 고정 IP를 가리키고 있어야 인증서가 발급돼요.

```bash
kubectl apply -k k8s/overlays/k3s
kubectl -n study-with-me get pods -w      # 모두 Running이 될 때까지
kubectl -n study-with-me get certificate  # READY가 True면 HTTPS 준비 끝
```

### 7. 새 버전 올리기

main에 머지하면 GitHub Actions가 이미지를 새로 올려요. 서버에서는 다시 시작만 하면 돼요.

```bash
cd ~/Study_With_Me && git pull
kubectl apply -k k8s/overlays/k3s
kubectl -n study-with-me rollout restart deploy/api deploy/worker deploy/web
```

## 내 컴퓨터에서 해 보기 (k3d)

[k3d](https://k3d.io)는 Docker 안에서 k3s를 띄워요. 운영과 같은 Traefik, NetworkPolicy로 확인할 수 있어요.

```bash
k3d cluster create study -p "8080:80@loadbalancer"
make k8s-images
k3d image import study-with-me-api:dev study-with-me-web:dev -c study
make k8s-local
kubectl -n study-with-me get pods -w
```

http://study.localhost:8080 으로 접속해요. 정리할 때는 `k3d cluster delete study`.

## 확인 명령

```bash
kubectl -n study-with-me get pods,svc,ingress,hpa
kubectl -n study-with-me logs deploy/api -c migrate   # DB 마이그레이션 로그
kubectl -n study-with-me logs deploy/worker -f
kubectl -n study-with-me get networkpolicy
```

## 백업

DB가 서버 디스크에 있으니 주기적으로 백업해 주세요. 파일은 S3에 있어서 서버 디스크와 따로 보관돼요.

```bash
kubectl -n study-with-me exec statefulset/postgres -- \
  sh -c 'pg_dump -U $POSTGRES_USER $POSTGRES_DB' | gzip > backup-$(date +%F).sql.gz
```

EC2 콘솔에서 EBS 볼륨 스냅샷을 정기적으로 찍어 두는 방법(Data Lifecycle Manager)도 있어요.

## 나중에 EKS로 옮길 때 (overlays/prod)

사용자가 많아지면 DB, Redis도 관리형 서비스(RDS, ElastiCache)로 옮기고 EKS로 갈 수 있어요.

- `overlays/prod`는 클러스터 안의 DB 묶음(`components/datastores`)을 쓰지 않고, 접속 주소를 `secrets.env`로 받아요.
- EKS에는 Traefik을 Helm으로 설치하거나, AWS Load Balancer Controller를 쓰고 Ingress의 `ingressClassName`을 바꿔요.
- 노드 수 자동 조절(Karpenter)이 필요해요. HPA는 파드 수만 늘려요.
- S3는 액세스 키 대신 IRSA(서비스 계정에 IAM 역할 연결)를 권장해요.
- 워커는 대기 중인 작업 수로 늘리는 편이 정확해요. KEDA의 Redis 스케일러를 쓰면 돼요.
