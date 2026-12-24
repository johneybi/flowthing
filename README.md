# Flowthing

기기의 기능 명세를 검증하고, 등록된 UI 토큰과 컴포넌트로 제어 화면을 조립하는 React 디자인 시스템입니다. Assembly Lab에서 명세와 조립 결과를 함께 편집하고, 가상 기기 데모에서 명령 접수와 실제 관측값의 차이를 체험할 수 있습니다.

[홈페이지](https://johneybi.github.io/flowthing/) · [System](https://johneybi.github.io/flowthing/?page=system) · [Story](https://johneybi.github.io/flowthing/?page=story) · [Assembly Lab](https://johneybi.github.io/flowthing/?page=lab) · [가상 기기 체험](https://johneybi.github.io/flowthing/?app=demo)

![Flowthing 홈페이지에서 실제 컴포넌트와 조립 체험으로 이동하는 화면](docs/images/home.png)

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
  → Component Registry
  → UI Blueprint
  → Source Contract Validation
  → React Renderer
```

기능은 Binary·Linear·State·Action·Info 패턴으로 분류합니다. Blueprint를 별도로 보관한 원본 명세의 범위·선택지·바인딩·읽기/쓰기 권한과 대조하며, 센서 정보가 있으면 읽기 전용으로 처리합니다.

수치 표현은 `presentation.intent`에 선언합니다. `magnitude`는 HorizontalSlider로 채워진 정도를 표현하고, `numeric-value`는 LinearSlider로 목표값을 표현합니다. 표현 의도는 명령 권한이나 수치 범위를 바꾸지 않습니다.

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

명세 프리뷰 명령은 입력을 검증한 뒤 로컬 조립 화면을 엽니다.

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

## 이전 계보와 기여

Flowthing은 팀 작업으로 시작한 IotDesignsystem의 제품 UI, 디자인 토큰과 컴포넌트를 기반으로 발전했습니다. 기존 코드·팀 디자인 기여와 원래 개발 이력은 이전 저장소에서 확인할 수 있습니다. [IotDesignsystem 원본 저장소](https://github.com/johneybi/IotDesignsystem)

이 저장소는 그 기반 위에 포트폴리오 홈페이지·System·Story·Assembly Lab과 조립 검증·명령·HA 연결 런타임을 통합한 후속 작업본입니다. 통합과 회귀 검증에는 AI 코딩 도구를 활용했습니다. 세부 개인 기여율과 검증되지 않은 사용자 연구·성과 수치는 기재하지 않았습니다.
