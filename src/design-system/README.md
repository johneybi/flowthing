# Flowthing: shared foundations, two design systems

제품과 소개 사이트는 시각적 언어를 공유하지만, 서로의 컴포넌트와 의미 토큰을 소유하지 않습니다.

```text
src/
  design-system/
    foundations/primitives.css     공통 색상·서체: --ref-*
    product/
      tokens.css                  제품 의미·컴포넌트 토큰: --sys-*, --comp-*
      ProductScope.jsx            제품 토큰의 명시적인 DOM 경계
      components/                 atoms / molecules / organisms
      utils/                      수치 제어 공통 동작
    site/
      tokens.css                  사이트 의미·모션 토큰: --site-*
      components/                 SiteButton 등 사이트 전용 기본 UI
  product/
    assembly/                     명세 분류·검증·Blueprint 렌더러
    screens/                      Dashboard 및 기기 제어 화면
    examples/                     제품 컴포넌트로 구성한 작은 동작 예시
  site/
    SiteApp.jsx                   문서·포트폴리오 탐색과 화면 조합
    components/ProductPreview.jsx 제품 예시를 넣는 사이트 측 경계
    pages/                        Overview / Foundations / Guardrails / Assembly Demo
    styles/shell.css              사이트 레이아웃·내비게이션·문서 스타일
```

## 의존 방향

- 두 디자인 시스템은 foundations의 원시 값을 각각 자신의 의미 토큰으로 해석합니다.
- 제품 컴포넌트는 제품 토큰과 제품 내부 코드만 사용합니다. 사이트 import는 ESLint가 차단합니다.
- 사이트 기본 UI는 사이트 토큰만 사용합니다. 제품 import는 ESLint가 차단합니다.
- `src/site`는 두 시스템을 조합하는 호스트입니다. 제품 화면은 `ProductScope`, 삽입 예시는 `ProductPreview`로 감쌉니다.
- 제품 시스템은 사이트 없이도 사용할 수 있습니다. shared primitives를 한 번 import하고 `ProductScope` 안에 제품 컴포넌트를 렌더링합니다.

## 무엇을 어디에 추가하나요?

| 변경 | 소유 위치 |
| --- | --- |
| 두 화면에서 공유할 색상·서체 원시 값 | foundations |
| 전원 버튼, 밝기 슬라이더, 온도 다이얼의 외형·동작 | design-system/product |
| 기기 상태·명령·명세 조립 동작 | product |
| 사이트 CTA, 내비게이션, 문서 disclosure의 기본 규칙 | design-system/site |
| 히어로 구성, 콘텐츠, 스크롤 연출, 데모 배치 | site |

사이트에서 제품 버튼을 새로 그리지 않습니다. 제품 예시를 배치하는 컨테이너만 사이트가 소유하며,
내부 제어의 색·그림자·포커스·상태는 제품이 결정합니다. 범용적인 `button`, `h1`, `a` 전역
스타일로 제품을 덮지 않습니다. 새 기본 컴포넌트는 CSS Modules를 사용합니다.

## 토큰과 모션

- `--ref-*`: 양쪽이 공유하는 기반. 변경하면 양쪽에 영향을 줄 수 있습니다.
- `--sys-*`, `--comp-*`: 제품 전용이며 `.product-system`에만 선언합니다.
- `--site-*`: 사이트 전용이며 `.site-system`에만 선언합니다.
- 사이트 CTA/읽기 경험은 사이트 모션 토큰을 사용합니다. 기기 조작 피드백과 상태 전환은 제품이 소유합니다.
- 사이트의 reduced-motion 토큰은 별도로 관리합니다. 이번 단계에서는 모션의 소유권만 마련했으며, 전체 연출은 후속 디자인 작업입니다.

CSS custom property 경계는 Shadow DOM 격리가 아닙니다. 그래서 사이트의 포괄적인 태그 선택자나
제품 내부 클래스 override를 추가하면 안 됩니다. 공통 reset에는 레이아웃 중립 규칙만 둡니다.

## 현재 마이그레이션 범위

기존 제품 API와 토큰 이름을 보존해서 컴포넌트·기기 화면·테스트의 이동을 적용했습니다.
Foundations와 Atomic 문서는 제품 토큰을 전시하므로 ProductScope 안에서 렌더링합니다.
Assembly Demo의 입력/검증 패널은 사이트 소유이고, AssembledPreview는 제품 소유입니다.
히어로의 LightPreview도 제품 Button/Slider로 구성됩니다.

기존 제품의 일부 전역 클래스 CSS, 문서의 inline style 및 SiteApp 내부 Atomic 갤러리는
남아 있습니다. 각각 현재 소유 폴더에서 점진적으로 CSS Modules/독립 문서 페이지로 옮깁니다.
이번 변경은 구조 분리이며 전체 시각 리디자인이나 완전한 스타일 격리를 완료했다는 뜻은 아닙니다.

## 검증

`npm run build`, `npm test`, `npm run lint`.
제품 동작 회귀 테스트와 import 경계 검사를 유지합니다. 토큰 scope 변경 시
사이트 CTA와 제품 Button/Slider를 같은 화면에서 함께 확인합니다.
