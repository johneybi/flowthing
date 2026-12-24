export const labExamples = {
  sensor: {
    label: ['읽기 전용 센서', 'Read-only sensor'],
    hint: ['number와 sensor가 함께 있어도 센서 정보가 우선합니다. Info로 분류되어 읽기 전용 값만 표시됩니다.', 'Sensor evidence takes priority over number. The result is an Info readout without a writable control.'],
    spec: { device: 'Temperature Sensor', room: 'Living Room', capabilities: [{ id: 'temperature', label: 'Room temperature', type: 'number', kind: 'sensor', min: -20, max: 80, unit: '°C', value: 23.5 }] },
  },
  precision: {
    label: ['0.5 단위 온도', '0.5° increments'],
    hint: ['슬라이더를 선택하고 방향키로 0.5°C씩 조절해 보세요. Home/End는 최솟값·최댓값, PageUp/PageDown은 10단계씩 이동합니다.', 'Focus the slider and use arrow keys for 0.5°C steps. Home/End select the bounds; PageUp/PageDown move ten steps.'],
    spec: { device: 'Thermostat', room: 'Living Room', capabilities: [{ id: 'temperature', label: 'Target temperature', type: 'range', min: 16, max: 30, step: 0.5, defaultValue: 22.5, unit: '°C' }] },
  },
  invalid: {
    label: ['잘못된 범위', 'Invalid range'],
    hint: ['min이 max보다 커서 입력 단계에서 차단됩니다. JSON에서 min을 0으로 바꾸면 미리보기가 복구됩니다.', 'The input is blocked because min exceeds max. Change min to 0 in the JSON to restore the preview.'],
    spec: { device: 'Thermostat', room: 'Living Room', capabilities: [{ id: 'temperature', label: 'Target temperature', type: 'range', min: 30, max: 16, step: 0.5, unit: '°C' }] },
  },
};
