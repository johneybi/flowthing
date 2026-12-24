import AssembledPreview from '../../../product/assembly/AssembledPreview.jsx';
import ProductPreview from '../../components/ProductPreview.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { generateBlueprint } from '../../../product/assembly/generateBlueprint.js';
import { validateBlueprint } from '../../../product/assembly/validateBlueprint.js';
import { createInitialValues } from '../../../product/assembly/assemblyState.js';
import styles from './AssemblyDemo.module.css';
import { getSiteContent } from '../../../i18n/siteContent.js';
import { normalizeDeviceSpec } from '../../../product/assembly/validateDeviceSpec.js';
import { labExamples } from './labExamples.js';
import { createCommandRuntime } from '../../../product/assembly/commandRuntime.js';

const sampleDeviceSpec = {
  device: 'Curtain',
  room: 'Living Room',
  capabilities: [
    {
      id: 'openLevel',
      label: 'Openness',
      presentation: { intent: 'magnitude' },
      type: 'range',
      min: 0,
      max: 100,
      unit: '%',
    },
    {
      id: 'open',
      label: 'Open',
      type: 'action',
      command: { operation: 'setMaximum', targetCapability: 'openLevel' },
    },
    {
      id: 'pause',
      label: 'Pause',
      type: 'action',
      command: { operation: 'noop' },
    },
    {
      id: 'close',
      label: 'Close',
      type: 'action',
      command: { operation: 'setMinimum', targetCapability: 'openLevel' },
    },
  ],
};

const presets = {
  Curtain: sampleDeviceSpec,
  Lighting: {
    device: 'Lighting', room: 'Living Room', capabilities: [
      { id: 'power', label: 'Power', type: 'boolean', defaultValue: true },
      { id: 'brightness', label: 'Brightness', type: 'range', min: 0, max: 100, unit: '%', defaultValue: 72 },
      { id: 'mode', label: 'Mode', type: 'enum', options: ['Relax', 'Reading', 'Activity'], defaultValue: 'Reading' },
    ],
  },
  Climate: {
    device: 'Air Conditioner', room: 'Living Room', capabilities: [
      { id: 'power', label: 'Power', type: 'boolean', defaultValue: true },
      { id: 'temperature', label: 'Target temperature', type: 'range', min: 18, max: 30, unit: '°C', defaultValue: 24 },
      { id: 'mode', label: 'Mode', type: 'enum', options: ['Cooling', 'Dry', 'Auto'], defaultValue: 'Cooling' },
    ],
  },
};

const parseSpec = (input) => {
  let spec;
  try {
    spec = JSON.parse(input);
    normalizeDeviceSpec(spec);
  } catch (error) {
    return { blueprint: null, spec: null, error: error.message, failedStage: 'input' };
  }
  try {
    return { blueprint: generateBlueprint(spec), spec, error: null };
  } catch (error) {
    return { blueprint: null, spec, error: error.message, failedStage: 'assembly' };
  }
};

const initialSpecInput = () => {
  const params = new URLSearchParams(window.location.search);
  if (params.get('preview') === 'local') return '';
  const spec = params.get('spec');
  return spec ?? JSON.stringify(sampleDeviceSpec, null, 2);
};

const AssemblyDemo = ({ locale = 'ko' }) => {
  const t = getSiteContent(locale).assembly;
  const tr = (ko, en) => locale === 'ko' ? ko : en;
  const localPreview = new URLSearchParams(window.location.search).get('preview') === 'local';
  const [specInput, setSpecInput] = useState(initialSpecInput);
  const [previewPending, setPreviewPending] = useState(localPreview);
  const [previewError, setPreviewError] = useState(null);
  useEffect(() => {
    if (!localPreview) return;
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}__flowthing-preview-spec.json`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Preview spec is unavailable.');
        return response.json();
      })
      .then(spec => { setSpecInput(JSON.stringify(spec, null, 2)); setPreviewPending(false); })
      .catch(error => {
        if (controller.signal.aborted) return;
        setPreviewError(error.message);
        setPreviewPending(false);
      });
    return () => controller.abort();
  }, [localPreview]);
  const parsedSpec = useMemo(() => previewPending || previewError
    ? { blueprint: null, spec: null, error: previewError, failedStage: 'input' }
    : parseSpec(specInput), [specInput, previewPending, previewError]);
  const blueprint = parsedSpec.blueprint;
  const trustedSpec = parsedSpec.spec;
  const validation = useMemo(
    () => (blueprint ? validateBlueprint(blueprint, trustedSpec) : null),
    [blueprint, trustedSpec],
  );
  const [resetVersion, setResetVersion] = useState(0);
  const [activePreset, setActivePreset] = useState('Curtain');
  const selectPreset = (name) => {
    setActivePreset(name);
    setSpecInput(JSON.stringify(presets[name], null, 2));
    setResetVersion((version) => version + 1);
  };
  const resetSample = () => {
    setPreviewError(null);
    setSpecInput(JSON.stringify(presets[activePreset] ?? labExamples[activePreset].spec, null, 2));
    setResetVersion((version) => version + 1);
  };
  const selectExample = (name) => {
    setActivePreset(name);
    setSpecInput(JSON.stringify(labExamples[name].spec, null, 2));
    setResetVersion(version => version + 1);
  };
  const stages = [
    [tr('입력·명세 검증', 'Input validation'), parsedSpec.failedStage === 'input' ? 'blocked' : 'pass'],
    [tr('분류·매핑·Blueprint', 'Classify · map · blueprint'), parsedSpec.failedStage === 'input' ? 'idle' : blueprint ? 'pass' : 'blocked'],
    [tr('원본 명세와 대조', 'Validate against source'), !blueprint ? 'idle' : validation?.ok ? 'pass' : 'blocked'],
    [tr('미리보기', 'Preview'), validation?.ok ? 'ready' : 'idle'],
  ];
  const statusLabels = { blocked: tr('차단됨', 'Blocked'), idle: tr('진행 안 됨', 'Not run'), pass: tr('통과', 'Passed'), ready: tr('표시 가능', 'Ready') };

  return (
    <div className="doc-section">
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ASSEMBLY LAB / LIVE RULES</p>
          <h1 className="doc-title">{t.title}</h1>
          <p className="doc-intro">
            {t.intro}
          </p>
        </div>
        <button className={styles.resetButton} onClick={resetSample} disabled={previewPending}>
          {t.reset}
        </button>
      </div>

      <div className={styles.presets} aria-label={locale === 'ko' ? '기기 프리셋' : 'Device presets'}>
        <span>{locale === 'ko' ? '프리셋' : 'Preset'}</span>
        {Object.keys(presets).map(name => <button key={name} aria-pressed={activePreset === name} className={activePreset === name ? styles.activePreset : ''} onClick={() => selectPreset(name)}>{name}</button>)}
      </div>

      <div className={`${styles.presets} ${styles.experiments}`} aria-label={tr('검증 실험', 'Validation experiments')}>
        <span>{tr('검증 실험', 'Experiments')}</span>
        {Object.entries(labExamples).map(([name, example]) => <button key={name} aria-pressed={activePreset === name} className={activePreset === name ? styles.activePreset : ''} onClick={() => selectExample(name)}>{example.label[locale === 'ko' ? 0 : 1]}</button>)}
      </div>
      {labExamples[activePreset] && <p className={styles.experimentHint}>{labExamples[activePreset].hint[locale === 'ko' ? 0 : 1]}</p>}
      <p className={styles.scopeNote}>{tr('로컬 규칙 기반 실험입니다. 물리 기기로 명령을 전송하지 않습니다.', 'Local rule-based simulation. No commands are sent to physical devices.')}</p>
      <p className={styles.connectionLinks}>
        <a href={`${import.meta.env.BASE_URL}?app=demo`}>{tr('가상 기기 연결 체험', 'Try simulated devices')}</a>
        <a href={`${import.meta.env.BASE_URL}?app=home-assistant`}>{tr('Home Assistant 연결', 'Connect Home Assistant')}</a>
      </p>

      <ol className={styles.pipelineTrack} aria-label={locale === 'ko' ? '실시간 조립 과정' : 'Live assembly pipeline'}>
        {stages.map(([step, status], index) => <li key={step} className={status === 'blocked' ? styles.pipelineFail : status === 'idle' ? styles.pipelineIdle : styles.pipelinePass}><span>{String(index + 1).padStart(2, '0')}</span><strong>{step}</strong><small>{statusLabels[status]}</small></li>)}
      </ol>

      <div className={styles.workbench}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>{t.inputTitle}</h2>
            <span>{t.inputSubtitle}</span>
          </div>
          <textarea
            className={styles.textarea}
            value={specInput}
            disabled={previewPending}
            onChange={(event) => setSpecInput(event.target.value)}
            spellCheck={false}
            aria-label={t.inputTitle}
            aria-invalid={Boolean(parsedSpec.error)}
            aria-describedby={parsedSpec.error ? "spec-error" : undefined}
          />
          {parsedSpec.error && <div id="spec-error" role="alert" className={styles.error}>{t.parseError}: {parsedSpec.error}</div>}
        </section>
        <AssemblyOutput key={`${resetVersion}-${specInput}`} blueprint={blueprint} trustedSpec={trustedSpec} validation={validation} t={t} locale={locale} inputError={parsedSpec.error}/>
      </div>

      <section className={styles.details}>
        <div className={styles.traceHeader}><span>ASSEMBLY TRACE</span><strong>{locale === 'ko' ? '분류와 Blueprint가 실시간으로 갱신됩니다.' : 'Classification and blueprint update live.'}</strong></div>
        <div className={styles.detailGrid}>
          <section className={styles.panel}><div className={styles.panelHeader}><h2>{t.patternTitle}</h2><span>{t.patternSubtitle}</span></div>{blueprint ? <div className={styles.patternList}>{blueprint.capabilities.map(capability => <div className={styles.patternRow} key={capability.id || capability.name || capability.key}><span>{capability.label || capability.id || capability.name || capability.key}</span><strong>{capability.pattern}</strong></div>)}</div> : <div className={styles.empty}>{t.validJsonRequired}</div>}</section>
          <section className={styles.panel}><div className={styles.panelHeader}><h2>{t.blueprintTitle}</h2><span>{t.blueprintSubtitle}</span></div><pre className={styles.codeBlock}>{blueprint ? JSON.stringify(blueprint.sections, null, 2) : '[]'}</pre></section>
        </div>
      </section>
    </div>
  );
};

const AssemblyOutput = ({ blueprint, trustedSpec, validation, t, locale, inputError }) => {
  const tr = (ko, en) => locale === 'ko' ? ko : en;
  const [values, setValues] = useState(() => validation?.ok ? createInitialValues(blueprint, trustedSpec) : {});
  const [actionLog, setActionLog] = useState([]);
  const runtimeRef = useRef(null);
  useEffect(() => {
    if (!validation?.ok) return;
    const session = createCommandRuntime({ blueprint, trustedSpec });
    runtimeRef.current = session;
    return () => { session.dispose(); runtimeRef.current = null; };
  }, [blueprint, trustedSpec, validation]);
  const dispatch = async (command, label) => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    setActionLog(prev => [`${label} · ${t.actionPending}`, ...prev].slice(0, 4));
    const result = await runtime.dispatch(command);
    if (result.code === 'DISPOSED') return;
    if (result.status === 'succeeded') setValues(result.values);
    setActionLog(prev => [`${label} · ${result.status === 'succeeded' ? t.actionSucceeded : t.actionFailed}${result.code ? ` (${result.code})` : ''}`, ...prev].slice(0, 4));
  };
  const updateValue = (capabilityId, value) => { void dispatch({ type: 'set', capabilityId, value }, capabilityId); };
  const runAction = (capabilityId, label) => { void dispatch({ type: 'invoke', capabilityId }, label); };
  return (
    <div className={styles.outputGrid}>
      <section className={styles.previewPanel}>
        <div className={styles.panelHeader}>
          <h2>{t.previewTitle}</h2>
          <span>{blueprint?.device || 'Device'}</span>
        </div>
        {validation?.ok ? (
          <ProductPreview><AssembledPreview
            blueprint={blueprint}
            trustedSpec={trustedSpec}
            values={values}
            onChange={updateValue}
            onAction={runAction}
          /></ProductPreview>
        ) : (
          <div className={styles.empty}>{t.noPreview}</div>
        )}
      </section>

      <section className={`${styles.panel} ${styles.validationPanel}`}>
        <div className={styles.panelHeader}>
          <h2>{t.guardrailsTitle}<span className={validation?.ok ? styles.passDot : styles.failDot}/></h2>
          <span>{!validation ? tr('진행 안 됨', 'Not run') : validation.ok ? t.passed : t.blocked}</span>
        </div>
        {!validation && <p className={styles.empty}>{inputError ? tr('입력 또는 조립 오류로 Blueprint 검증을 실행하지 않았습니다. 입력 오류를 수정해 주세요.', 'Blueprint validation did not run because input or assembly failed. Correct the input error.') : t.noPreview}</p>}
        {validation && (
          <div className={styles.validation}>
            <div className={validation.ok ? styles.pass : styles.fail}>
              {validation.ok ? t.validationPass : t.validationFail}
            </div>
            {[...validation.errors, ...validation.warnings].map((item, index) => (
              <div className={styles.validationRow} key={`${item.message}-${index}`}>
                {item.nodeId && <code>{item.nodeId}</code>}
                <span>{item.message}</span>
              </div>
            ))}
            {actionLog.length > 0 && (
              <div className={styles.actionLog} aria-live="polite">
                {actionLog.map((item, index) => (
                  <span key={index}>{item}</span>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export default AssemblyDemo;
