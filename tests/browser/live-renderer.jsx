import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import ProductScope from '../../src/design-system/product/ProductScope.jsx';
import '../../src/design-system/foundations/primitives.css';
import AssembledPreview from '../../src/product/assembly/AssembledPreview.jsx';
import { generateBlueprint } from '../../src/product/assembly/generateBlueprint.js';

const spec = { device: 'Renderer simulation', capabilities: [
  { id: 'value', type: 'range', label: '목표값', min: 0, max: 100, step: 5, presentation: { intent: 'numeric-value' } },
  { id: 'extent', type: 'range', label: '정도', min: 0, max: 100, step: 5, presentation: { intent: 'magnitude' } },
] };
const blueprint = generateBlueprint(spec);
export default function Fixture() {
  const [values, setValues] = useState({ value: 40, extent: 40 });
  const [disabled, setDisabled] = useState(false);
  const [commands, setCommands] = useState([]);
  return <ProductScope>
    <p>모의 연결 · 렌더러 검증</p>
    <button onClick={() => setValues({ value: 10, extent: 10 })}>외부 변경</button>
    <button onClick={() => setDisabled(true)}>연결 끊기</button>
    <output data-testid="commands">{JSON.stringify(commands)}</output>
    <AssembledPreview blueprint={blueprint} trustedSpec={spec} values={values} live disabled={disabled}
      onChange={(key, value) => setCommands(previous => [...previous, { key, value }])} />
  </ProductScope>;
}
createRoot(document.getElementById('root')).render(<Fixture />);
