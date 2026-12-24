import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import AssembledPreview from '../../src/product/assembly/AssembledPreview.jsx';
import { generateBlueprint } from '../../src/product/assembly/generateBlueprint.js';

const spec = { capabilities: [{ id: 'fault', type: 'info', label: 'Faulty' }, { id: 'healthy', type: 'info', label: 'Healthy' }] };
export default function Harness() {
  const [recovered, setRecovered] = useState(false);
  return <><button onClick={() => setRecovered(true)}>Recover</button><AssembledPreview blueprint={generateBlueprint(spec)} trustedSpec={spec} values={{ fault: recovered ? 'Recovered reading' : { malformedTelemetry: true }, healthy: 'Healthy reading' }} /></>;
}
createRoot(document.getElementById('root')).render(<Harness />);
