# GitHub 작업 규칙

이 문서는 Flowthing의 이슈, 브랜치, 커밋, PR 작업 규칙입니다.

목표는 이슈 수나 커밋 수를 늘리는 것이 아닙니다. **문제와 디자인 판단 → 구현 → 화면과 동작 검증**을 한 작업 단위에서 추적할 수 있게 만드는 것입니다.

## 한 작업의 흐름

1. 이슈에 문제, 근거, 완료 조건을 적습니다. 화면 작업은 현재 화면과 참고한 완성 화면을 구분합니다. 간단한 수정은 진행 중인 관련 이슈에 포함할 수 있습니다. 기록을 만들기 위한 빈 이슈는 만들지 않습니다.
2. 완료 조건이 구체적이면 Project의 `Ready`로 옮기고, 작업을 시작할 때 `In progress`로 옮깁니다.
3. `main`에서 이슈 번호를 포함한 브랜치를 만듭니다. 자동 생성된 브랜치도 PR을 열기 전에 아래 규칙으로 이름을 맞춥니다.
4. 커밋마다 한 가지 설명 가능한 변경을 담습니다. 디자인 결정과 코드 변경이 함께 필요하면 PR 설명에서 연결합니다.
5. PR에 이슈, 설계 이유, 전후 화면 또는 동작 증거, 검증 결과, 남은 한계를 남깁니다. 혼자 작업해도 자신의 변경 사항을 다시 읽고 확인합니다.
6. CI가 통과하고 완료 조건을 확인한 뒤 squash merge합니다. 이슈는 실제로 끝났을 때만 닫고 Project를 `Done`으로 옮깁니다.

## 이름 규칙

| 대상 | 형식 | 예시 |
| --- | --- | --- |
| 브랜치 | `<type>/<issue-number>-<short-slug>` | `fix/42-disable-fan-when-off` |
| 커밋 제목 | `<type>(<scope>): <what changed>` | `fix(assembly): block fan changes while power is off` |
| PR 제목 | 커밋 제목과 같은 형식 | `feat(product): add purifier control layout` |

`type`은 `feat`, `fix`, `refactor`, `docs`, `test`, `chore` 중 하나를 씁니다. `scope`는 영향을 받은 영역을 소문자로 적습니다. 권장 scope는 `assembly`, `product`, `site`, `tokens`, `docs`, `ci`입니다. 제목은 영어로 72자 이하의 구체적인 변경을 적습니다. `update`, `final`, `fix stuff`처럼 판단 근거가 없는 제목은 쓰지 않습니다. 브랜치의 slug는 소문자 영문·숫자·하이픈만 씁니다.

커밋 본문은 **왜 이 변경이 필요한지**가 제목만으로 드러나지 않을 때 작성합니다. 실제 이슈 번호만 `Refs #42`로 연결합니다. PR의 `Closes #42`는 해당 PR로 이슈의 완료 조건을 모두 충족할 때만 사용합니다.

## 이슈에 남길 내용

- 사용자에게 보이는 문제와 재현 조건, 영향을 받는 기기·화면을 적습니다.
- 디자인 변경은 현재 화면, 비교한 완성 화면, 선택한 방향과 포기한 대안을 적습니다. 스크린샷은 해당 변경을 검토하는 데 필요한 경우에 첨부합니다.
- 완료 조건은 화면, 상태 변화, 키보드 조작, 좁은 화면 등 해당 작업에 필요한 관찰 가능한 결과로 적습니다.
- 실제로 수행하지 않은 사용자 연구, 접근성 인증, 기기 연동 결과를 주장하지 않습니다.

예: `Design: 공기청정기 전원 상태에 따라 제어를 조립한다`는 이슈라면, 전원을 끈 상태에서 팬 속도를 바꿀 수 없고 전원을 다시 켜면 허용 범위의 기존 설정이 보이는지를 완료 조건으로 둡니다. PM2.5 센서는 읽기 전용으로 계속 표시할지 명세와 함께 결정합니다.

## PR에서 확인할 내용

- 변경 전후의 화면 또는 동작 증거를 포함합니다. 시각 변화가 없다면 이유를 적습니다.
- UI 변경은 적용 가능한 경우 기본·꺼짐·오류 상태, 데스크톱·좁은 화면, 키보드 조작을 확인합니다.
- `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:browser` 중 실행한 항목과 결과를 적습니다. 자동 CI 결과도 확인합니다.
- 스크린샷이 증명하지 못하는 부분과 남은 한계를 적습니다. 제품 동작과 로컬 시뮬레이션을 구분합니다.

## GitHub Projects 운영

Project는 실제로 우선순위를 관리할 이슈가 있을 때 **하나만** 연결합니다. GitHub 웹 UI에서 아래 값을 설정하며, 설정이 끝나기 전에는 설정된 것처럼 표시하지 않습니다.

| 항목 | 값 | 사용 기준 |
| --- | --- | --- |
| `Status` | `Backlog`, `Ready`, `In progress`, `In review`, `Done` | 이슈의 실제 진행 상태 |
| `Area` | `Assembly`, `Product UI`, `Design system`, `Site`, `Docs / CI` | 주된 작업 영역 하나 |
| `Priority` | `High`, `Medium`, `Low` | 사용자 영향과 작업 순서 |
| Board view | `Status`별 그룹 | 현재 흐름 확인 |
| Table view | `Area`별 필터/정렬 | 영역별 이슈와 PR 확인 |

이슈를 Project의 기본 작업 단위로 쓰고 관련 PR을 연결합니다. 이슈가 닫히거나 PR이 병합되면 `Done`으로 이동하는 [내장 자동화](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-built-in-automations)를 켭니다. `Done`은 검증을 마친 작업만 뜻합니다. 목표 날짜나 진척률은 실제로 관리할 계획이 있을 때만 필드를 추가합니다.

## 병합 보호 설정

`main`에 PR을 요구하고 이 저장소의 `verify` CI 통과와 force push 차단을 설정합니다. 필수 승인 수는 **0명**으로 둡니다. 배포는 병합 뒤 `main`의 배포 워크플로가 맡습니다.
