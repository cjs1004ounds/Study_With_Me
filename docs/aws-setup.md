# AWS 준비하기 (EC2 한 대 + k3s)

서버 한 대에 k3s를 설치해서 운영하는 구성을 기준으로 정리했어요.
서버에 접속한 뒤의 순서는 [k8s/README.md](../k8s/README.md)에 있어요.

## 0. 계정 보안 (끝남)

- 루트 계정 MFA, 작업용 IAM 사용자(MFA 포함), 예산 알림, 리전 서울
- 유료 요금제(Paid plan)로 업그레이드. 무료 요금제에서는 t3.small까지만 고를 수 있고, 크레딧이 떨어지면 서버가 멈춰요. 업그레이드해도 남은 크레딧은 그대로 쓰여요.

## 1. EC2 인스턴스 만들기

EC2 → 인스턴스 → **인스턴스 시작**

| 항목 | 값 | 이유 |
| --- | --- | --- |
| 이름 | `lampling` | |
| AMI | Ubuntu Server 26.04 LTS (64비트 x86) | 콘솔 기본값. k3s 정상 동작 |
| 인스턴스 유형 | `t3.small` (2 vCPU, 2GB) | 한 달 약 26달러. 스왑 2GB를 붙이고 앱을 한 개씩만 띄워요. 부족하면 `t3.medium`(4GB, 약 45달러)으로 올려요 |
| 키 페어 | **새 키 페어 생성** → 이름 `lampling`, ED25519, `.pem` | 서버 접속 열쇠. 다시 받을 수 없으니 잘 보관하세요 |
| 스토리지 | 30GiB, gp3 | 컨테이너 이미지와 DB가 저장돼요 |

**네트워크 설정 → 편집**

| 항목 | 값 |
| --- | --- |
| VPC | 기본 VPC |
| 서브넷 | 기본값 (아무거나) |
| 퍼블릭 IP 자동 할당 | 활성화 |
| 방화벽(보안 그룹) | **보안 그룹 생성**, 이름 `lampling-sg` |

**보안 그룹 인바운드 규칙**

| 유형 | 포트 | 소스 | 설명 |
| --- | --- | --- | --- |
| SSH | 22 | **내 IP** | 서버 접속. 절대 0.0.0.0/0으로 열지 않기 |
| HTTP | 80 | 0.0.0.0/0 | 인증서 발급, https로 넘기기 |
| HTTPS | 443 | 0.0.0.0/0 | 실제 서비스 |

쿠버네티스 API(6443), DB(5432), Redis(6379)는 **열지 않아요.** 모두 서버 안에서만 쓰여요.

**고급 세부 정보**

| 항목 | 값 | 이유 |
| --- | --- | --- |
| 크레딧 사양 | **무제한** (기본값) | T3는 표준이면 시작 크레딧이 없어서 처음부터 CPU가 기준치(약 20%)로 묶여요. 무제한은 하루 평균 사용률이 기준치 이하면 추가 요금이 없고, 넘는 만큼만 vCPU 시간당 0.05달러가 붙어요 |
| 메타데이터 버전 | V2만 (기본값) | 보안 |

**인스턴스 시작**을 누르면 끝이에요.

### VPC와 NAT 게이트웨이는?

서버 한 대 구성은 **기본 VPC로 충분해요.** 서버가 퍼블릭 서브넷에 있어서 NAT 게이트웨이(시간당 요금)가 필요 없어요.
DB가 같은 서버 안에 있고 보안 그룹으로 22, 80, 443만 열어 두니까 외부에서 DB에 바로 접근할 수 없어요.

## 2. 고정 IP 연결 (탄력적 IP)

서버를 껐다 켜면 IP가 바뀌어서 도메인 연결이 끊겨요. 고정 IP를 붙여 둬요.

1. EC2 → 네트워크 및 보안 → **탄력적 IP** → **탄력적 IP 주소 할당** → 할당
2. 만든 IP 선택 → 작업 → **탄력적 IP 주소 연결** → 인스턴스에서 `lampling` 선택 → 연결

공인 IPv4 주소는 사용하는 동안 시간당 요금이 나와요. 서버를 완전히 없앨 때는 탄력적 IP도 **릴리스**해야 요금이 멈춰요.

## 3. 서버 접속

내려받은 키 파일이 있는 폴더에서 (Windows는 PowerShell):

```bash
ssh -i lampling.pem ubuntu@<탄력적 IP>
```

Windows에서 `UNPROTECTED PRIVATE KEY FILE` 오류가 나면 키 파일 권한을 나만 읽게 바꿔요.

```powershell
icacls .\lampling.pem /inheritance:r
icacls .\lampling.pem /grant:r "$($env:USERNAME):R"
```

macOS, Linux는 `chmod 400 lampling.pem`.

접속되면 먼저 업데이트해요.

```bash
sudo apt update && sudo apt upgrade -y
```

## 4. 도메인 연결

Porkbun → Domain Management → `lampling.study`의 **DNS**에서 기본으로 들어 있는 기록 2개를 지우고

| 종류 | 이름 | 값 |
| --- | --- | --- |
| A | `@` (루트 도메인) | 탄력적 IP |

를 추가해요. 반영까지 몇 분에서 몇 시간 걸릴 수 있어요. `nslookup lampling.study`로 IP가 나오면 준비된 거예요.

## 5. 파일 저장소 (S3 버킷과 IAM 역할)

올린 이미지와 만든 영상은 S3에 저장해요. 액세스 키는 만들지 않고, EC2에 IAM 역할을 붙여서 서버만 버킷에 접근하게 해요.

### 5-1. 버킷 만들기

S3 → **버킷 만들기**

| 항목 | 값 |
| --- | --- |
| 리전 | 아시아 태평양(서울) |
| 버킷 이름 | `lampling-study-files` |
| 객체 소유권 | ACL 비활성화됨 (기본값) |
| 퍼블릭 액세스 차단 | **모든 퍼블릭 액세스 차단**을 끄고, 아래 4개 중 **위의 2개(ACL 관련)만 체크** |
| 버전 관리, 암호화 | 기본값 |

퍼블릭 액세스 차단에서 아래 2개(버킷 정책 관련)를 꺼야 다음 단계의 버킷 정책을 넣을 수 있어요. 경고 문구의 확인란에 체크해요.

버킷 이름은 전 세계에서 하나뿐이어야 해요. 다른 이름을 쓰면 `k8s/overlays/k3s/kustomization.yaml`의 `S3_BUCKET`과 아래 정책의 이름도 같이 바꿔요.

### 5-2. 생성 결과만 공개하기

버킷 → **권한** → **버킷 정책** → 편집에 붙여 넣어요. `public/` 아래 파일만 누구나 읽을 수 있고, 원본 이미지가 있는 `private/`은 공개되지 않아요.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadResults",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::lampling-study-files/public/*"
    }
  ]
}
```

### 5-3. 서버용 IAM 역할 만들기

IAM → 역할 → **역할 생성**

1. 신뢰할 수 있는 엔터티 유형 **AWS 서비스**, 사용 사례 **EC2** → 다음
2. 권한 정책은 고르지 않고 다음
3. 역할 이름 `lampling-ec2` → 역할 생성
4. 만든 역할 → **권한 추가 → 인라인 정책 생성** → JSON에 아래를 붙여 넣고, 정책 이름 `lampling-files`로 저장

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::lampling-study-files/*"
    },
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::lampling-study-files"
    }
  ]
}
```

### 5-4. 서버에 역할 붙이기

EC2 → 인스턴스 → `lampling` 선택 → 작업 → 보안 → **IAM 역할 수정** → `lampling-ec2` → IAM 역할 업데이트

서버를 다시 시작하지 않아도 바로 적용돼요.

### 5-5. 사이트에서 영상을 읽을 수 있게 하기 (CORS)

캐릭터만 움직이는 방식(`GENERATOR=stage`)은 화면이 영상의 색을 읽어서 투명하게 합칩니다. 브라우저는 다른 주소에 있는 영상의 색을 읽는 것을 기본으로 막기 때문에, 버킷에서 허락해 줘야 합니다.

**S3 > 버킷 > 권한 > CORS(Cross-origin 리소스 공유) > 편집**에 아래를 넣습니다. 주소는 실제 사이트 주소로 바꿉니다.

```json
[
  {
    "AllowedOrigins": ["https://lampling.study"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 86400
  }
]
```

읽기만 허락하는 설정이라 버킷 정책이나 퍼블릭 액세스 차단 설정은 건드리지 않습니다.

## 6. 비용 줄이기

- 크레딧 사양은 **작업 → 인스턴스 설정 → 크레딧 사양 변경**에서 재부팅 없이 바꿀 수 있어요. CPU를 계속 많이 쓰는 문제가 생기면 무제한에서는 추가 요금이 나오니 예산 알림을 꼭 켜 두세요.
- 서버 크기는 **중지 → 작업 → 인스턴스 설정 → 인스턴스 유형 변경 → 시작**으로 몇 분 만에 바꿀 수 있어요. 데이터는 그대로 남아요.

- 쓰지 않을 때 인스턴스를 **중지**하면 서버 요금은 멈춰요. 디스크(EBS)와 탄력적 IP 요금은 계속 나와요.
- 1년 이상 쓸 거라면 Savings Plans로 서버 요금을 줄일 수 있어요.
- 예산 알림 메일이 오면 Billing → 청구서에서 어떤 항목인지 꼭 확인하세요.

## 7. 메일 보내기 (이메일 가입 인증, AWS SES)

이메일로 가입할 때 6자리 인증 코드를 메일로 보내요. 키는 만들지 않고, 서버의 IAM 역할(`lampling-ec2`)에 메일 보내기 권한만 더해요.
설정을 마치기 전에는 `MAIL_BACKEND=disabled`라서 이메일 가입만 닫혀 있고, 카카오, 네이버 가입과 이메일 로그인은 그대로 돼요.

### 7-1. 도메인 인증

SES(리전 **서울 ap-northeast-2**) → **구성: 자격 증명** → **자격 증명 생성**

1. 자격 증명 유형 **도메인**, 도메인 `lampling.study`
2. **DKIM**: Easy DKIM, RSA 2048 그대로 → 생성
3. 화면에 나오는 CNAME 기록 3개를 Porkbun → `lampling.study` → **DNS**에 그대로 추가해요. (이름은 `xxxx._domainkey` 부분만 넣어요)
4. 몇 분에서 몇 시간 뒤 상태가 **확인됨**이 되면 끝이에요.

받는 사람 메일함에서 스팸으로 덜 가게, 같은 DNS 화면에 아래도 추가하면 좋아요.

| 종류 | 이름 | 값 |
| --- | --- | --- |
| TXT | `_dmarc` | `v=DMARC1; p=none;` |

### 7-2. 아무에게나 보낼 수 있게 요청 (샌드박스 해제)

처음 SES는 샌드박스라서, 인증한 주소에만 보낼 수 있어요. SES → **계정 대시보드** → **프로덕션 액세스 요청**

- 메일 유형: **트랜잭션**
- 웹 사이트 URL: `https://lampling.study`
- 사용 사례 설명(영어로): `We send one-time verification codes to users who sign up with email on lampling.study, a study companion web service. Only users who request a code receive a mail. We limit codes to 1 per minute and 5 per hour per address, and 300 per day in total.`

보통 하루 안에 답이 와요. 기다리는 동안 SES → 자격 증명에서 내 메일 주소를 하나 인증해 두면 그 주소로는 시험해 볼 수 있어요.

### 7-3. 서버 역할에 권한 더하기

IAM → 역할 → `lampling-ec2` → **권한 추가 → 인라인 정책 생성** → JSON에 아래를 붙여 넣고, 정책 이름 `lampling-mail`로 저장

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ses:SendEmail",
      "Resource": "*",
      "Condition": {
        "StringEquals": { "ses:FromAddress": "no-reply@lampling.study" }
      }
    }
  ]
}
```

### 7-4. 켜기

`k8s/overlays/k3s/kustomization.yaml`에서 `MAIL_BACKEND=disabled`를 `MAIL_BACKEND=ses`로 바꾸고 적용해요.

```bash
kubectl apply -k k8s/overlays/k3s
kubectl -n study-with-me rollout restart deploy/api
```

가입 화면에서 코드 받기를 눌러 메일이 오는지 확인해요. 안 오면 `kubectl -n study-with-me logs deploy/api --tail=50 | grep "mail failed"`로 이유를 봐요.

## 다음 단계

서버에 접속했다면 [k8s/README.md](../k8s/README.md)의 "EC2에 배포하기"를 따라가요.
