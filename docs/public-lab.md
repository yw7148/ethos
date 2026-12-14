# 공개 Ethos AI 서버 배포 인계

## 브라우저와 서버 간 계약

- DevHub의 `/lab/ethos`는 같은 출처의 `POST /api/lab/ethos/rewrite`에 `Content-Type: application/json`과 `{keyword,prompt}`만 보낸다. 기존 UI의 상대 API 경로는 DevHub 통합에서 이 절대 경로로 연결한다.
- DevHub 서버는 브라우저 Origin을 검증한다. 고정 HTTPS 목적지에만 서버가 새로 만든 `Authorization: Bearer <ETHOS_SERVICE_TOKEN>`과 `X-Ethos-Client: <소문자 hex 64자>`를 넣어 `POST /api/rewrite`로 전달한다. 식별자는 신뢰할 수 있는 요청 원천을 DevHub 전용 키로 HMAC-SHA256하여 만든다. 브라우저가 보낸 인증, 식별, 전달 헤더는 수용하지 않는다. 원래 접속 식별자와 HMAC 키를 Ethos에 전달하지 않는다.
- HTTPS는 운영 ingress에서 종료한다. ingress는 해당 POST만 Ethos의 HTTP 4174로 보낸다. `GET /healthz`는 내부 상태 확인 경로로만 사용한다. Pod와 Ollama의 포트를 외부에 공개하지 않는다. 양쪽 서버에서 리디렉션을 따라가지 않고, 프록시·ingress·APM에서 요청 본문·인증값·식별자·모델 응답 본문을 수집하지 않는다.
- 성공은 `200 {"keyword":"…","source":"qwen"}`이며 화면에는 **Ethos AI**로 표시한다. 실패는 비2xx와 안전한 오류다. DevHub는 오류 상태와 있으면 `Retry-After`를 유지하고 모든 응답에 `Cache-Control: no-store`를 적용한다. 브라우저는 실패 시 이름과 입력을 유지하고 재전송은 사용자에게 맡긴다.

## 이미지와 런타임

빌드 컨텍스트와 이미지의 애플리케이션 파일은 `app/lab-keywords.mjs`, `server/lab-inference.mjs`, `server/public-lab.mjs`, `scripts/serve-public-lab.mjs`로 제한한다. 런타임은 digest가 고정된 Node 24 distroless이고 UID/GID는 `65532`다. 이미지에는 앱 정적 파일, 로컬 실험실 실행 파일, MCP, SQLite, 테스트와 개발 도구가 들어가지 않는다.

| 항목 | Ethos 서버 계약 |
| --- | --- |
| 포트와 상태 | HTTP 4174, 내부 `GET /healthz`는 애플리케이션 기동 확인 |
| `ETHOS_SERVICE_TOKEN` | 필수. 32바이트 난수의 소문자 hex 64자, DevHub 서버와 Ethos 런타임에만 주입 |
| `ETHOS_OLLAMA_URL` | 필수. 같은 Pod의 정확한 `http://127.0.0.1:11434` |
| `ETHOS_OLLAMA_MODEL` | 선택. 지정한다면 `qwen3:4b-instruct-2507-q4_K_M`만 허용 |
| Ollama | 같은 Pod의 전용 sidecar. 루프백에만 bind하고 `OLLAMA_NO_CLOUD=1`, `OLLAMA_NUM_PARALLEL=1`을 설정. 사전에 지정 모델을 준비 |
| 제한 | 본문 2 KiB, 이름 24자, 요청 문구 180자. 프로세스당 60초에 전체 24회·식별자당 6회, 동시 추론 1개, 대기열 없음 |
| 시간 | 앱 헤더 5초, 요청 본문 3초, 모델 25초. DevHub 서버 요청에 30–32초를 할당하고 브라우저 종료를 upstream으로 전파 |
| 관측 | 실제 outbound 호출 시도마다 한 줄의 결과, 소요 시간, 수신한 upstream 상태와 단계별 시간만 기록. 모델 수신 증거가 필요하면 전용 Ollama의 본문 없는 접근 상태를 대조 |

잘못된 필수 환경변수가 있으면 HTTP 리스너를 열지 않는다. 제한 카운터와 추론 슬롯은 한 프로세스에 있으므로 초기 배포는 Ethos replica 1개와 전용 sidecar 1개로 구성한다. 전체 제한을 계속 지키려면 전환 중 두 Pod가 동시에 같은 트래픽을 받지 않게 한다. ingress에서도 별도 요청량·본문 제한을 유지한다. Ollama 준비 확인은 sidecar에서 수행하고, 앱이 켜진 뒤 사전에 준비한 합성 요청으로 실제 모델 통과를 확인한다.

## 확인·게시·복구

로컬 OCI 아카이브를 만들고 ARM64와 AMD64를 각각 확인할 수 있다. 운영 우선 대상은 `linux/arm64`다.

```sh
docker buildx build --platform linux/arm64 --provenance=false --sbom=false \
  --output type=oci,dest=/tmp/ethos-public-arm64.oci.tar .
docker buildx build --platform linux/amd64 --provenance=false --sbom=false \
  --output type=oci,dest=/tmp/ethos-public-amd64.oci.tar .
```

게시 승인이 내려오면 운영 담당자가 검토된 SHA의 깨끗한 체크아웃에서 개인 Docker Hub의 만료일이 있는 Read & Write 토큰을 인증 도구에 등록하고, SHA 태그를 한 번 게시한다. 게시 뒤 레지스트리에서 확인한 ARM64 manifest digest를 배포 이미지 참조에 사용한다. 로컬 이미지 ID 및 OCI 아카이브의 바깥쪽 인덱스 해시와 혼동하지 않는다. 토큰은 빌드 인자, 이미지 레이어, PR, 쉘 이력에 넣지 않는다. [Docker 인증](https://docs.docker.com/security/access-tokens/) [Docker 다중 플랫폼 빌드](https://docs.docker.com/build/building/multi-platform/)

```sh
docker buildx build --platform linux/arm64 --provenance=false --sbom=false \
  --tag "$ETHOS_REGISTRY_IMAGE:$ETHOS_RELEASE_SHA" --push .
docker buildx imagetools inspect "$ETHOS_REGISTRY_IMAGE:$ETHOS_RELEASE_SHA"
```

운영 트래픽을 연결하기 전에 기존 ingress·이전 이미지 digest 또는 비활성 상태로 복구할 수 있는 값을 보관한다. 내부 상태 검사와 합성 POST 두 건이 성공하고, 인증 누락은 비2xx이며, 각 성공 POST마다 Ollama 호출이 한 번인지 확인한 뒤 트래픽을 연결한다. 실패 시 새 경로를 비활성화하거나 직전 고정 digest로 되돌려 다시 검증한다. 요청을 직접 치환하거나 다른 모델로 대체하지 않는다.
