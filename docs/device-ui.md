# 기기 화면 생성과 지원 범위

## 입력과 출력

`compileDeviceSpec(input)`은 저장소의 [Matter 예제](../examples/matter) 또는 [DeviceSpec](../examples/device-specs/air-purifier.json)을 받아 검증한 명세, 화면 구성, 구역별 기능, 초기값, 연결 정보를 돌려줍니다. 임의의 제조사 파일이나 Matter 통신 패킷을 해석하는 기능은 없습니다. 두 입력 구조를 섞거나 엔드포인트·클러스터 식별자가 중복되면 오류를 반환합니다.

`npm run render:spec -- examples/matter/matter-2.json --export-only`로 파일을 생성한 뒤 출력된 React 진입점을 이 저장소의 Vite 앱에서 가져와 사용할 수 있습니다. 실행별 폴더를 저장소 안에 그대로 두세요. 또는 앱에서 직접 명세 객체를 전달합니다.

```jsx
import DeviceView from './src/product/assembly/DeviceView.jsx';
import input from './examples/matter/matter-2.json';

export default function Light() {
  return <DeviceView spec={input} />;
}
```

`DeviceView`는 로컬 시뮬레이션입니다. 브라우저 미리보기에서 초기화하면 진행 중인 명령과 이동을 취소하고 처음 전달한 데이터로 돌아갑니다. Home Assistant는 별도의 연결과 권한 확인을 거칩니다.

### 앱에 연결할 때

이미 연결된 앱에서 [LiveDeviceView](../src/product/assembly/LiveDeviceView.jsx)를 사용하려면 호스트가 [liveRuntime](../src/product/runtime/liveRuntime.js)의 최신 스냅숏과 명령 전달 함수를 넘깁니다. 새로 내보낸 `DeviceView.jsx` 파일도 `LiveDeviceView`를 이름 있는 내보내기로 제공합니다. 기본 컴포넌트는 계속 모의 실행을 사용합니다.

```jsx
import { LiveDeviceView } from './DeviceView.jsx';

export function ConnectedPanel({ runtime, snapshot, deviceId }) {
  return <LiveDeviceView snapshot={snapshot} deviceId={deviceId}
    dispatch={request => runtime.dispatch(request)} />;
}
```

연결과 인증, 스냅숏 구독은 호스트에서 관리합니다. 화면은 선택한 기기의 검증된 기능과 실제 관측값만 사용합니다. 연결된 기기의 명세가 바뀌면 호스트는 `revision`을 갱신해야 합니다. 변경 요청의 접수와 관측 결과를 따로 표시하며 실행 명령의 접수만으로 물리적인 동작을 확정하지 않습니다.

전원을 껐다 켠 직후에는 이전 운전 상태를 현재로 표시하지 않습니다. 공급자가 같은 기기 시계의 밀리초 단위 관측 시각을 제공한다면 `device.observedAt`에 기능 ID별로 넣을 수 있습니다. 값이 그대로여도 전원 전환 후 해당 항목을 다시 관측했다는 근거로 사용합니다. 시각을 알 수 없고 값도 같으면 ‘마지막 측정’ 또는 ‘확인 필요’로 남습니다. 스냅숏 수신 시각을 각 필드의 관측 시각으로 복사하지 마세요.

## 어떤 화면이 만들어지는가

| 명세의 근거 | 역할과 표현 |
| --- | --- |
| 조명과 LevelControl | 단일 조명은 세로 밝기 트랙, 여러 회로는 구역별 조절기. 색온도·색상·채도는 보고된 값과 범위 및 허용된 명령에 따라 표시 |
| MediaPlayback과 LevelControl | 음량과 재생 제어. 곡 목록이 없으면 이전·다음은 비활성화 |
| Thermostat | 현재 온도와 운전 모드별 목표를 분리. FanControl의 현재 풍량은 측정값으로 표시 |
| WindowCovering | 현재 개방률과 목표 위치, 이동 상태를 구분. 예제는 열림 100%, 닫힘 0%로 시뮬레이션 |
| TemperatureMeasurement, RelativeHumidityMeasurement, OccupancySensing | 읽기 전용 측정값 |
| Refrigerator의 TemperatureControl | 엔드포인트마다 현재와 목표를 한 구역에 배치 |
| LaundryWasherMode와 OperationalState | 코스, 허용 온도, 상태별 명령. 허용하지 않는 온도에서는 시작 보류 |
| 일반 OperationalState | 정지·작동 중·일시 정지·오류를 구분하고 지원 명령 중 현재 전이 가능한 동작을 표시 |
| IlluminanceMeasurement, PressureMeasurement, FlowMeasurement | 조도(lx), 압력(hPa), 유량(m³/h). 조도는 로그값을 환산해 화면에는 유효 숫자 네 자리까지 표시 |
| BooleanState, AirQuality | 감지 여부와 공기질을 읽기 전용으로 표시 |

모든 구역을 독립적으로 해석합니다. 구조가 불명확하면 확인 가능한 값과 제어만 보여 줍니다. `mapping.json`의 `controls`에서 역할, 단위, 권한 근거와 원본 경로를, `sources`에서 연결되지 않은 속성과 명령을 확인할 수 있습니다. 명세나 기기 이름 자체로 새 명령을 만들지 않습니다.

기존 DeviceSpec은 `role`, `groupId`, `groupLabel`로 이미 확인된 의미와 구역을 전달할 수도 있습니다. 측정값은 `value`, 초기값은 `defaultValue`입니다. 실제 값이 주어지면 그 값이 우선합니다. 같은 구역에 전원이 있으면 꺼진 동안에는 일반 조작을 잠급니다. `requiresPower: false`는 전원과 독립적으로 동작하는 기능에만 사용합니다. `requiresPower: true`인 조작은 전원을 확인하지 못할 때도 잠깁니다. `isOnline: false`는 기기 전체의 쓰기를 막습니다.

## 목표와 측정값을 연결하는 기준

같은 구역에서 측정 대상과 물리량이 일치하고, 단위·역할·라벨이 충돌하지 않는지 확인합니다. 관계를 확인하는 근거는 명시적인 `observationId`, 짝이 정의된 역할, 대상과 물리량이 일치하는 메타데이터, 한국어·영어의 제한된 목표 및 측정 표현입니다. 단위만 같거나 적합한 센서가 여러 개면 독립적으로 표시합니다. 같은 온도조절기의 냉방과 난방 목표는 한 측정값을 공유할 수 있습니다.

다음은 DeviceSpec에 출처가 확인된 연결 정보가 있는 경우입니다. 이 필드를 추가로 입력할 필요는 없습니다.

```json
{
  "device": "급수 장치",
  "capabilities": [
    { "id": "a", "type": "range", "label": "공급 목표 유량", "unit": "L/min", "min": 0, "max": 10, "step": 0.5, "value": 5, "observationId": "b" },
    { "id": "b", "type": "sensor", "label": "현재 공급 유량", "unit": "L/min", "value": 4.5 },
    { "id": "c", "type": "sensor", "label": "배출 유량", "unit": "L/min", "value": 2 }
  ]
}
```

목표 5와 현재 4.5가 한 묶음으로 표시됩니다. 배출 유량 2는 별도 측정값입니다. 제조사가 센서 ID 대신 측정 대상과 물리량의 식별자를 제공한다면 양쪽에 같은 `subject`와 `quantity`를 전달할 수 있습니다. 참조한 센서가 없거나 다른 구역에 있으면 자동으로 다른 센서를 대입하지 않습니다.

## 화면 구성과 판정 기록

기기 본문이 좌우 여백을 결정합니다. 카드 밖의 조작과 수치는 카드의 외곽선에 맞추고, 카드 안쪽에서만 별도 패딩을 사용합니다. 전원과 미디어 재생은 표준 기호로, 운전 명령과 선택지는 명세의 이름으로 표시합니다. 측정값을 비교하는 화면에서는 측정 대상과 단위가 일치하고 값이 유효할 때만 구역 간 열 제목을 공유합니다.

`mapping.json`의 `screen.displayOrder`는 구역을 표시할 순서입니다. `screen.estimates`는 기본 화면에서 예상한 주 조작의 위치와 구역 경계이고, `screen.alternatives`에는 비교한 후보의 선택 또는 탈락 이유가 남습니다. 앱에서는 컨테이너 폭과 사용 가능한 높이에 따라 배치를 다시 계산합니다. 화면에서 순서가 달라져도 기능 ID와 명령 대상은 유지됩니다. [복합 기기 18종 검토](device-ui-layout-quality-review.md)에서 실제 화면으로 측정한 결과와 한계를 확인할 수 있습니다.

각 과업의 목적을 [용도 분류](../src/product/assembly/purpose.js)로 구별하고 [전체 배치](../src/product/assembly/planScreen.js)에서 구역별 밀도를 조정합니다. 실측과 목표가 한 공간에서 반복되면 현재값부터 비교할 수 있도록 구성합니다. 전원과 측정값 하나를 가진 여러 구역은 짧은 행으로 표시합니다. 설정을 고칠 때에는 오류를 입력 아래에 두고, 운전 중에는 가능한 조작을 설정 위에 둡니다. 같은 제한 사유는 해당 구역에서 한 번만 설명합니다.

`mapping.json`의 `screen.zones`에서 구역별 전원, 과업의 기능 ID, 용도와 선택 이유, 축소와 접기 여부를 확인할 수 있습니다. 높이는 기본 화면에서 배치를 고르는 추정치입니다. 실제 줄바꿈은 앱의 컨테이너 폭에 따릅니다. 이 정보로 명령을 실행하거나 권한을 추가할 수 없습니다.

구역마다 비교, 밝기, 재생, 위치, 운전, 측정, 설정 과업을 함께 구성할 수 있습니다. 긴 선택지는 목록으로, 좁은 공간의 여러 측정값은 열을 맞춘 행으로 표시합니다. 운전 중인 기기는 가능한 다음 행동을 앞에 둡니다. 수치가 바뀌어도 각 과업의 순서는 유지합니다.

[방별 난방](../examples/home/floor-heating.json)은 온도 조절 버튼에 변화량을 표시합니다. [스마트 플러그](../examples/home/smart-plug.json)의 예약 시간은 양쪽 버튼으로 10분 단위로 바꾸거나 가운데 값을 눌러 바로 선택합니다. 예약 값이 13개 이상이면 슬라이더로 표시합니다. 키보드 방향키로 한 단계씩 이동할 수 있고 스크린 리더에는 조절 간격을 따로 제공합니다.

독립적인 밝기와 음량은 각각 조작할 수 있습니다. 조절 단계가 적으면 선택 버튼을, 정밀한 수량을 한 단계씩 맞출 때는 증감 버튼을 사용합니다. 눈금이 촘촘한 슬라이더는 연필 표시가 있는 값을 눌러 숫자를 직접 입력할 수도 있습니다. 같은 운전에 귀속되는 시간이나 진행률은 운전 상태와 함께 표시합니다. 화면은 서로 다른 기능의 값을 합치거나 일괄 실행 명령을 만들지 않습니다. `mapping.json`의 `screen.zones[].candidates`에서 배치별 예상 높이와 선택 근거를, `tasks[].purposes`에서 용도와 조작 형태를 확인할 수 있습니다.

- `mapping.json`의 `version`은 화면 형식 버전입니다. `decisions[].tasks`에는 과업별 기능 ID가, `links`에는 측정값을 연결한 근거가 들어갑니다. 원본 경로는 `controls[].source`에서 ID로 찾습니다.
- `mapping.presentation`에서 초기 표시 방식과 연결된 기능 ID, 별도의 색상 조절기, 보조 설정의 접힘 여부를 확인할 수 있습니다. 이 정보는 조립 결과를 설명하며 조작 권한은 검증된 명세와 런타임에서 결정합니다. [기본형과 확장형 검토 결과](device-ui-design-review.md)에서 실제 배치와 남은 차이를 확인할 수 있습니다.
- 조명 편집 탭의 선택은 명령을 보내지 않습니다. 보고된 활성 모드와 사용자가 편집 중인 채널을 구분합니다. `MoveToHueAndSaturation`은 동일 엔드포인트의 확인된 두 값을 묶어 `adapter.executeCompound`로 한 번에 전달합니다. 결합 명령에 필요한 상대값이 없거나 어댑터가 단일 명령만 지원하면 차단합니다. 지원하지 않는 색 공간을 임의로 변환하지 않습니다.
- `separate`는 같은 단위를 사용하면서 짝을 확정하지 못한 값입니다. `unconfirmed`에는 연결을 확인하지 못한 명시적 참조가 들어갑니다. `sources`의 `unboundAttributes`와 `unboundCommands`에서 지원 범위 밖의 항목을 확인하세요.
- `candidates`는 주 기능 중심, 나란히 비교, 상태와 행동 중심 배치 중 적용 가능한 후보를 최대 세 개 기록합니다. 우선순위, 비교 편의, 예상 높이와 균형에 대한 감점 합계가 작을수록 우선합니다. 실제 화면 폭에 맞춘 줄바꿈과 열 수 조정은 렌더링 시 적용합니다. 점수는 브라우저에서 측정한 품질 지표가 아닙니다.
- 호출자가 같은 우선순위의 과업 중 하나를 먼저 보여 주려면 `compileDeviceSpec(input, undefined, { focusId: 'a' })`처럼 기존 기능 ID를 제시할 수 있습니다. 위치와 강조 순서에만 영향을 줍니다. 선택 결과를 저장하려면 반환된 `blueprint`를 보관하고 이후 `compileDeviceSpec(input, blueprint)`로 엽니다.

## 값과 권한

- 저장소 예제의 밝기·음량은 254, 온도·습도는 100을 기준으로 환산합니다. 색온도는 1,000,000을 mired 값으로 나눠 K로 표시합니다. 원본 수치는 연결 정보에 보존됩니다. `toSourceValue`는 호스트에서 역변환을 확인하는 함수입니다. 실제 전송이나 상대 명령의 인수를 자동 생성하지 않습니다.
- 온도조절기의 `setpointStep`과 모드별 온도 한계는 이 예제 형식에서 0.01°C 단위입니다. 50은 0.5°C입니다. 증감 명령이 있고 범위나 간격이 생략된 경우 미리보기에서 누락된 항목에만 16~30°C와 1°C 간격을 사용하고 안내합니다. 실제 기기 규격을 추정한 값으로 전송하지 않습니다.
- 제품 화면은 v3를 사용합니다. 이전 v1·v2 구성은 원본 명세에 맞는지 검증한 후 현재 규칙으로 다시 조립하므로 이전과 위치가 달라질 수 있습니다. 저장된 v3 구성은 단위·라벨·범위·대상·구역·조작 권한과 각 과업의 관계를 검증합니다. 항상 신뢰할 수 있는 경로에서 원본 명세를 전달하세요.
- 전달된 실제 수치가 설정 범위 밖에 있으면 원래 값과 경고를 표시하고 잘못된 조절기를 숨깁니다. 허용 목록에 없는 선택값은 사용자가 직접 바꿀 수 있습니다. 제공되지 않은 값은 정보 없음으로 표시합니다.
- 미지원 동작과 모의 전이는 물리 기기의 성공 응답을 뜻하지 않습니다. 로컬 부가기능의 지원 범위는 [명령 처리](../src/product/assembly/deviceCommands.js)에서 확인할 수 있습니다.
