# Flowthing

**Device specifications to interactive interfaces**

**기기 한 대의 JSON 명세를 에이전트에 전달하면 기기별 React 화면과 로컬 미리보기를 생성합니다.** 저장소의 [Matter 형식 예제 9종](examples/matter)과 [기존 DeviceSpec](examples/device-specs/air-purifier.json)을 받습니다. 공개 웹은 디자인 시스템과 조립 과정을 살펴보는 데모입니다.

## 명세로 화면 생성하기

명세 파일이나 JSON 본문을 에이전트에 전달하세요. 별도로 컴포넌트나 배치를 지정할 필요가 없습니다. 직접 실행하려면 Node.js 24 이상에서 다음 명령을 사용합니다.

```sh
npm ci
npm run render:spec -- examples/matter/matter-3.json
```

터미널의 `Preview` 주소를 열면 거실 온도조절기가 나옵니다. 냉방 목표는 24°C, 현재는 21.5°C, 난방 목표는 20°C입니다. 초기화하면 전달한 명세의 값으로 돌아갑니다. 실제 기기로 명령을 보내지 않습니다.

실행마다 Git에서 제외한 `artifacts/assembly/device-*/`에 앱에서 가져올 `DeviceView.jsx`, 원본에서 변환한 `device.normalized.json`, 화면 구성 `blueprint.json`, 기능 연결과 경고를 담은 `mapping.json`을 저장합니다. 이 React 컴포넌트는 저장소의 공용 렌더러를 사용합니다. 파일만 만들려면 명령 끝에 `--export-only`를 추가합니다. 입력과 결과 파일에는 비밀번호나 토큰을 넣지 마세요.

[시작 가이드](.agent/QUICKSTART.md) · [지원 범위와 값 변환](docs/device-ui.md)

[홈 IoT 명세 6종](examples/home)으로 가습기, 공기청정기, 로봇청소기, 방별 난방, 실링팬, 스마트 플러그 화면을 만들어 볼 수 있습니다. 예를 들어 `npm run render:spec -- examples/home/floor-heating.json`을 실행하면 거실과 안방의 온도를 따로 조절할 수 있습니다.

화면은 각 구역에서 무엇을 확인하고 조절할 수 있는지에 따라 달라집니다. 예를 들어 재생과 조명을 한 기기에서 제어할 수 있으면 두 조작을 분리합니다. 센서가 여러 개라면 같은 대상을 측정한다는 근거가 있을 때만 목표값 옆에 표시합니다. 지원하지 않는 속성과 선택 근거는 `mapping.json`에서 확인할 수 있습니다.

[홈페이지](https://johneybi.github.io/flowthing/) · [System](https://johneybi.github.io/flowthing/?page=system) · [Story](https://johneybi.github.io/flowthing/?page=story) · [Assembly Lab](https://johneybi.github.io/flowthing/?page=lab) · [가상 기기 체험](https://johneybi.github.io/flowthing/?app=demo)

![Flowthing 홈페이지. 실제 조명 슬라이더와 원형 온도 제어 컴포넌트를 사용한 Floating 화면](docs/images/home.png)

*공개 홈페이지 — 제품 컴포넌트의 시각 언어와 조립 경험으로 연결되는 시작 화면.*

**제 역할** — 팀 프로젝트의 디자인을 코드와 재사용 가능한 컴포넌트로 구현하고, 후속 작업에서 포트폴리오 사이트·조립 계약·명령 런타임을 통합했습니다. [초기 팀 프로젝트 이력](https://github.com/johneybi/IotDesignsystem)

## 설계 규칙이 실제 UI가 되는 순간

![Assembly Lab. 왼쪽 JSON 명세의 step 0.5를 오른쪽 온도 제어에 적용하고 22.5도에서 23도로 변경한 화면](docs/images/assembly-lab.png)

*공개 Assembly Lab 검수 — 온도 명세의 0.5°C 간격을 키보드 조작까지 유지하고, 등록된 컴포넌트와 허용된 조립 계약을 검증합니다.*

- **Design language** — 공통 기반 토큰, 조작 패턴과 모바일 기기 화면을 하나의 시스템으로 구성합니다.
- **Component contracts** — 입력 명세의 범위·권한·표현 의도를 분류해 UI Blueprint를 생성하고 검증합니다.
- **State and commands** — 명령 접수와 관측값 갱신을 구분하고, 읽기 전용 센서와 오프라인 상태를 처리합니다.

[조립 규칙 코드](src/product/assembly/validateBlueprint.js) · [명령 런타임](src/product/assembly/commandRuntime.js) · [관측 상태 런타임](src/product/runtime/liveRuntime.js)

## 체험하기

| 화면 | 확인할 수 있는 것 |
| --- | --- |
| 홈페이지 | 실제 컴포넌트로 구성한 Floating 화면과 기기별 제품 예시 |
| System | 기반 토큰, 조작 패턴, 조립 계약과 모바일 프레임의 제품 화면 |
| Story | 기기별 화면의 일관성을 위한 설계 판단과 구현 범위 |
| Assembly Lab | Curtain·Lighting·Climate 명세 편집, 0.5 단위 조절, 센서 읽기 전용 처리와 오류 차단 |
| 가상 기기 체험 | 커튼·조명 선택, 외부 상태 수신, 미확인 값, 오프라인, 명령 거절과 연결 복구 |

가상 기기 체험은 브라우저 메모리의 합성 데이터를 사용합니다. 명령을 접수하면 먼저 접수 상태를 표시하고, 별도의 상태 이벤트가 도착한 뒤 관측값을 바꿉니다. 연결이 복구돼도 이전 명령을 자동으로 재전송하지 않습니다.

## 조립 구조

```text
Device Spec
  → Capability Classifier
  → Endpoint & Capability Relations
  → Tasks & Layout Candidates
  → UI Blueprint v3
  → Source Contract Validation
  → DeviceView
```

기능은 Binary·Linear·State·Action·Info 패턴으로 분류합니다. Blueprint를 별도로 보관한 원본 명세의 범위·선택지·바인딩·읽기/쓰기 권한과 대조하며, 센서 정보가 있으면 읽기 전용으로 처리합니다.

공개 데모에서 수치 표현은 `presentation.intent`에 선언합니다. `magnitude`는 HorizontalSlider로 채워진 정도를 표현하고, `numeric-value`는 LinearSlider로 목표값을 표현합니다. 제품 화면은 확인된 역할과 조작 간격에 따라 증감 버튼, 슬라이더, 읽기 전용 값 등을 사용합니다. 표현 의도는 명령 권한이나 수치 범위를 바꾸지 않습니다.

Assembly Lab의 조작은 검증된 명령 런타임을 통과합니다. Home Assistant 연결 화면에서는 관측 상태 런타임을 사용해 요청한 값과 기기에서 받은 값을 구분합니다.

## 로컬 실행

Node.js 24 이상과 npm을 사용합니다.

```bash
npm ci
npm run dev -- --host 127.0.0.1
```

터미널에 표시되는 주소의 `/flowthing/`을 엽니다. 가상 연결은 `/flowthing/?app=demo`, 개인 Home Assistant 연결 화면은 `/flowthing/?app=home-assistant`에 있습니다.

```bash
npm run render:spec -- examples/device-specs/air-purifier.json
```

공기청정기 예제도 같은 경로로 생성할 수 있습니다.

## Home Assistant 연결

공식 `home-assistant-js-websocket` 클라이언트의 OAuth와 WebSocket을 사용합니다. 현재 변환 대상은 `cover`와 `light` 엔티티이며, 서버 주소 입력과 명시적인 로그인으로 연결을 시작합니다. OAuth 토큰은 세션 메모리에 유지합니다.

브라우저가 앱과 HA 서버 양쪽에 접근할 수 있어야 합니다. 공개 HTTPS 페이지에서 로컬 HTTP·WS 서버로 연결할 때는 브라우저 보안 정책이 적용되므로, 개인 HA 검증에는 로컬 앱 실행 경로를 사용할 수 있습니다. 기기별 서비스 매핑과 지원 범위는 연결부 문서에 기록했습니다. [HA 연결부 문서](src/product/connections/home-assistant/README.md)

## 기술과 검증

React 19, Vite 7, JavaScript·CSS Modules, Zod 계약과 TypeScript 타입 검사, Playwright를 사용합니다. 공통 기반·제품·사이트 토큰을 분리하고, 제품 코드는 사이트 계층에 의존하지 않도록 검사합니다.

```bash
npm test
npm run typecheck
npm run lint
npx playwright install chromium
npm run test:browser
npm run build
npm run test:static
```

단위·SSR 검사는 명세와 Blueprint, 명령 권한·수명주기, HA 변환과 관측 상태 런타임을 확인합니다. 브라우저 검사는 키보드·포인터 조작, 센서 차단, 오류 격리와 모의 연결을 확인합니다. 정적 빌드 검사는 `/flowthing/`의 홈페이지·System·Story·Lab·HA 진입·가상 연결을 데스크톱과 모바일에서 실행합니다.

GitHub Actions는 이 검사들을 통과한 `main`의 `dist`를 GitHub Pages에 배포합니다.

실제 HA 서버·물리 기기, LLM 호출과 사용자 성과 검증은 향후 과제입니다. 현재 공개 데모와 연결 검증에는 합성 데이터와 모의 클라이언트를 사용했습니다. 기존 CircularBrightnessControl의 Hook 경고와 Zod 주석·큰 청크 빌드 경고가 남아 있습니다.

## 제작 범위와 협업 계보

Flowthing은 팀 작업으로 시작한 IotDesignsystem의 제품 UI, 디자인 토큰과 컴포넌트를 기반으로 발전했습니다. 기존 코드·팀 디자인 기여와 원래 개발 이력은 이전 저장소에서 확인할 수 있습니다. [IotDesignsystem 원본 저장소](https://github.com/johneybi/IotDesignsystem)

후속 작업에서 포트폴리오 홈페이지·System·Story·Assembly Lab을 구성하고 조립 검증·명령·HA 연결 런타임을 통합하여 공개했습니다. 통합과 회귀 검증에는 AI 코딩 도구를 활용했습니다. 세부 개인 기여율과 검증되지 않은 사용자 연구·성과 수치는 기재하지 않았습니다.
