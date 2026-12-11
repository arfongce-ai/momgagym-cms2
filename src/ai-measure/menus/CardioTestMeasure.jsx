// ai-measure/menus/CardioTestMeasure.jsx
// ════════════════════════════════════════════════════════════════════════
//  [11번 심폐지구력 2026-11-12] 유산소 장비 + 심박 밴드 자동 기록 → 참고 VO2max.
//  흐름: 장비·테스트 선택 → 장비/밴드 블루투스 연결 → 시작 → (목표 도달 시 자동 종료)
//        → 1분 회복 심박 → 결과 확인(트레이너 확인값·메모) → 회원 측정 이력에 저장.
//  · 1초 단위 원본(심박·와트·케이던스·거리)을 그대로 저장한다(core/cardioTest.js).
//  · 장비 연결이 안 되면 트레이너가 장비 화면 숫자(시간·거리·평균 와트)를 넣어 저장한다.
//  · 15번 초시계와 같은 심박 밴드 연결 코드(core/heartRateBle.js)를 쓴다.
//  · 화면을 나가면 장비·밴드 연결을 모두 끊는다.
// ════════════════════════════════════════════════════════════════════════
import { resolveBodyMetrics } from '../../services/bodyMetrics';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { aiStore } from '../../demoData';
import {
  ageFromBirthDate,
  connectHeartRateBand,
  heartRateZone,
  HEART_RATE_ZONE_LABELS,
  isHeartRateBleSupported,
  shortBandId,
} from '../core/heartRateBle';
import { connectFitnessMachine } from '../core/fitnessMachineBle';
import {
  CARDIO_GLOSSARY,
  CARDIO_MACHINES,
  RECOVERY_SEC,
  STEP_DEFAULTS,
  STEP_STAGE_SEC,
  STEP_STOP_PCT,
  buildCardioRecord,
  computeCardioResult,
  createRecorder,
  formatClock,
  formatPace,
  getProtocol,
  curvedComparison,
  lastDistance,
  normalizeSex,
  parseDistanceM,
  pastCardioRecords,
  personalMaxHr,
  cardioContext,
  protocolsForMachine,
  rpeLabel, rpeDue, rpeCheckpoints, RPE_MIN, RPE_MAX, bruceStageAt,
  recordTick,
  windowAvg,
  QUEENS_METRONOME_BPM,
} from '../core/cardioTest';
import { vo2maxRating } from '../core/norms';
import CardioReportSheet from '../../components/report/CardioReportSheet';
import { saveVideoToPhone } from '../core/recordSink';
import { inputSignature } from '../core/resave';
import { useResave, ResaveBar } from './useResave.jsx';

// [2026-11-25] 18번(초시계·타이머)의 메트로놈을 스텝테스트에 그대로 연결한다(박자는 성별로 자동: 여 88·남 96).
const Metronome = lazy(() => import('./TimerTool.jsx').then((m) => ({ default: m.Metronome })));

// [2026-11-25] 스텝테스트 카메라(올라서기 사이클 자동 카운트·스켈레톤·인식률·영상 녹화) — 카메라를 켤 때만 불러온다.
const StepCameraStage = lazy(() => import('./StepCameraStage.jsx'));

const FRESH_MS = 5000; // 이 시간 안에 온 값만 '현재 값'으로 쓴다
const FIELD_TAB_LABELS = { field_cooper15: ['쿠퍼 1.5마일', '2.4km'], field_cooper12: ['쿠퍼 12분', '12분'], field_rockport: ['록포트 1마일', '걷기'], field_bruce: ['브루스', '트레드밀'], field_step: ['스텝테스트', '3분'], field_6mwt: ['6분 걷기', '6MWT'] };
const MACHINE_ORDER = ['rower', 'bike', 'ski', 'treadmill', 'climber', 'field'];

function machineError(err) {
  if (err?.name === 'NotFoundError') return '';
  if (err?.message === 'timeout') return '연결 시간이 지났습니다. 장비 화면을 켜고(페달·노를 한 번 움직이면 켜짐) 가까이에서 다시 눌러 주세요.';
  if (err?.message === 'unsupported-machine') {
    return `연결은 됐지만 표준 운동 신호가 없습니다(${err.deviceName || '장비'}: ${(err.services || []).join(', ') || '신호 없음'}). 이 문구를 캡처해 보내 주시면 다음 버전에 추가합니다. 지금은 장비 화면 숫자를 결과에 직접 입력해 저장할 수 있습니다.`;
  }
  if (err?.name === 'SecurityError' || err?.name === 'NotAllowedError') return '블루투스 권한이 꺼져 있습니다. 브라우저·기기 설정에서 허용해 주세요.';
  return '장비에 연결하지 못했습니다. 장비 화면을 켠 뒤 다시 눌러 주세요. 다른 폰·앱이 이미 연결돼 있으면 먼저 끊어야 합니다.';
}

function Tile({ label, value, unit, big = false, tone = '' }) {
  return (
    <div className={`rounded-xl border-2 px-2 py-2 text-center ${tone || 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'}`}>
      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`font-mono font-black tabular-nums leading-tight text-slate-900 dark:text-slate-100 ${big ? 'text-4xl' : 'text-2xl'}`}>
        {value}
        {unit && <span className="ml-0.5 text-[10px] font-bold">{unit}</span>}
      </p>
    </div>
  );
}

// 최근 구간 심박(빨강)·와트(주황) 선 그래프. 같은 칸에 각자 비율로 그린다.
function LiveChart({ rec, windowSec = 300, version }) {
  void version; // 1초마다 다시 그리기 위한 값
  const n = rec.t.length;
  if (n < 2) return <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800" />;
  const from = Math.max(0, n - windowSec);
  const line = (arr, color) => {
    const v = arr.slice(from);
    const nums = v.filter((x) => x != null);
    if (nums.length < 2) return null;
    const lo = Math.min(...nums); const hi = Math.max(...nums);
    const span = hi - lo || 1;
    const pts = v.map((x, i) => (x == null ? null : `${(i / Math.max(v.length - 1, 1)) * 300},${90 - ((x - lo) / span) * 80}`)).filter(Boolean).join(' ');
    return <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />;
  };
  return (
    <svg viewBox="0 0 300 96" className="h-24 w-full rounded-xl bg-slate-100 dark:bg-slate-800" preserveAspectRatio="none" aria-label="심박·와트 그래프">
      {line(rec.w, '#f59e0b')}
      {line(rec.hr, '#ef4444')}
    </svg>
  );
}

// 테스트 설명(무엇을 보나 · 하는 방법 · 결과 보는 법 · 주의)
function ProtocolInfo({ info, compact = false }) {
  if (!info) return null;
  return (
    <div className={`space-y-1 rounded-lg bg-slate-50 dark:bg-slate-800/70 p-2 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200 ${compact ? '' : 'mt-1'}`} data-testid="cardio-protocol-info">
      <p><b>무엇을 보나</b> {info.what}</p>
      {!compact && (
        <div>
          <b>하는 방법</b>
          <ol className="ml-4 list-decimal">
            {info.how.map((h) => <li key={h}>{h}</li>)}
          </ol>
        </div>
      )}
      <p><b>결과 보는 법</b> {info.read}</p>
      {info.care && <p className="font-bold text-red-600 dark:text-red-400">주의 {info.care}</p>}
    </div>
  );
}

const parseClock = (s) => {
  const m = /^(\d{1,3}):(\d{1,2})$/.exec(String(s || '').trim());
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// RPE(Borg 6~20) 기록 패널 — 언제 적을지 안내(운동 중 3분마다, 운동 끝 직후 피크 1회)
function RpePanel({ phase, protocolId, elapsed, workEndSec, log, onAdd }) {
  const due = phase === 'running' ? rpeDue(protocolId, elapsed, log) : null;
  const endDone = log.some((x) => x.kind === 'end');
  const needEnd = phase === 'recovery' && !endDone;
  const next = phase === 'running' ? rpeCheckpoints(protocolId).find((cp) => cp > elapsed) : null;
  const kind = phase === 'recovery' ? 'end' : 'during';
  const show = due != null || needEnd;
  const last = log.length ? log[log.length - 1] : null;
  return (
    <div className={`rounded-xl border-2 p-2 ${show ? 'border-red-400 bg-red-50 dark:bg-red-900/30' : 'border-slate-200 dark:border-slate-700'}`} data-testid="cardio-rpe-panel">
      <p className="text-xs font-black text-slate-800 dark:text-slate-100">
        {needEnd ? '지금! 운동 끝 직후 RPE(가장 힘들었던 정도)를 눌러 주세요'
          : due != null ? `RPE 기록 시간(${formatClock(due)} 지점) — 지금 힘든 정도를 눌러 주세요`
            : phase === 'recovery' ? 'RPE 기록 완료'
              : next != null ? `다음 RPE 기록: ${formatClock(next)} (운동 끝 직후에도 1번 기록)` : '운동 끝을 누른 직후 RPE를 1번 기록합니다'}
      </p>
      {(show || (phase === 'running' && rpeCheckpoints(protocolId).length > 0)) && (
        <div className="mt-1.5 grid grid-cols-5 gap-1">
          {Array.from({ length: RPE_MAX - RPE_MIN + 1 }, (_, i) => RPE_MIN + i).map((v) => (
            <button key={v} onClick={() => onAdd(v, kind)} className={`rounded-lg py-1.5 text-sm font-black ${last && last.value === v && last.kind === kind ? 'bg-red-500 text-white' : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'}`} data-testid={`cardio-rpe-${v}`}>{v}</button>
          ))}
        </div>
      )}
      <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
        {last ? `마지막 기록: ${last.value} (${rpeLabel(last.value)}) · ${formatClock(last.tSec)}` : '6 아주 편함 ~ 13 약간 힘듦 ~ 17 매우 힘듦 ~ 20 최대'} · 기록만 저장하고 VO2max 계산에는 쓰지 않습니다.
      </p>
    </div>
  );
}

export default function CardioTestMeasure({ onBack, member = null, onSave = null, onViewInReport = null, venue = null, onUpdate = null, initialMachineId = null, initialProtocolId = null, protocolStripFor = null }) {
  const supported = isHeartRateBleSupported();
  // [측정 조합 2026-12-07] 조합 패널에서 단계를 눌러 들어오면 그 장비·테스트가 미리 선택된 채 시작한다(장비와 테스트가 맞을 때만).
  const startOk = !!(initialMachineId && CARDIO_MACHINES[initialMachineId] && getProtocol(initialProtocolId)?.machines.includes(initialMachineId)
    && (venue === 'field' ? initialMachineId === 'field' : initialMachineId !== 'field'));
  const [machineId, setMachineId] = useState(startOk ? initialMachineId : (venue === 'field' ? 'field' : 'rower'));
  const [protocolId, setProtocolId] = useState(startOk ? initialProtocolId : (venue === 'field' ? (protocolsForMachine('field')[0]?.id || 'field_cooper15') : 'rower_2k'));
  const protocol = getProtocol(protocolId);
  const machineMeta = CARDIO_MACHINES[machineId];

  // 대상자 정보(회원에서 자동, 없으면 입력)
  const [subject, setSubject] = useState(() => ({
    age: member ? (ageFromBirthDate(member.birthDate) || Number(member.age) || '') : '',
    sex: member ? (normalizeSex(member.sex || member.gender) || '') : '',
    weightKg: resolveBodyMetrics(member).weight ? String(resolveBodyMetrics(member).weight) : '',
    statureCm: resolveBodyMetrics(member).height ? String(resolveBodyMetrics(member).height) : '',
  }));
  const [allSessions, setAllSessions] = useState([]);
  useEffect(() => {
    let alive = true;
    if (member?.id && !member.isVirtual) {
      aiStore.ensureSessions(member.id).then((list) => { if (alive) setAllSessions(Array.isArray(list) ? list : []); }).catch(() => {});
    }
    return () => { alive = false; };
  }, [member?.id, member?.isVirtual]);

  // 블루투스 연결
  const machineRef = useRef(null); // 연결 handle
  const machineLive = useRef({}); // 최신 장비 값 + at
  const bandRef = useRef(null);
  const bandLive = useRef({});
  const [machineInfo, setMachineInfo] = useState(null); // { name, protocol, machineKind, services, status }
  const [bandInfo, setBandInfo] = useState(null);
  const [connecting, setConnecting] = useState('');
  const [error, setError] = useState('');
  // [바이크 인식 수정 2026-11-12] 실제로 값이 오는 신호 종류(rower/bike/cross)와 안내 문구
  const [detectedKind, setDetectedKind] = useState(null);
  const [notice, setNotice] = useState('');
  const connectedAtRef = useRef(0);

  const connectMachine = async (showAll = false) => {
    if (connecting) return;
    setError(''); setConnecting('machine');
    try {
      machineRef.current?.disconnect();
      const handle = await connectFitnessMachine({
        showAll,
        onData: (d) => {
          machineLive.current = { ...machineLive.current, ...d, at: Date.now() };
          if (d.machineKind && (d.powerW != null || d.cadence != null || d.distanceM != null)) setDetectedKind(d.machineKind);
        },
        onStatus: (status) => setMachineInfo((m) => (m ? { ...m, status } : m)),
      });
      machineRef.current = handle;
      machineLive.current = {};
      setDetectedKind(null);
      connectedAtRef.current = Date.now();
      setMachineInfo({ name: handle.name, protocol: handle.protocol, machineKind: handle.machineKind, services: handle.services, characteristics: handle.characteristics || [], status: 'connected' });
    } catch (err) {
      setError(machineError(err));
    } finally { setConnecting(''); }
  };

  const connectBand = async () => {
    if (connecting) return;
    setError(''); setConnecting('band');
    try {
      bandRef.current?.disconnect();
      const handle = await connectHeartRateBand({
        onValue: ({ bpm }) => { bandLive.current = { bpm, at: Date.now() }; },
        onStatus: (status) => setBandInfo((b) => (b ? { ...b, status } : b)),
      });
      bandRef.current = handle;
      setBandInfo({ name: handle.name, battery: handle.battery, status: 'connected' });
    } catch (err) {
      if (err?.name !== 'NotFoundError') setError('심박 밴드에 연결하지 못했습니다. 밴드가 장비 콘솔에 먼저 연결돼 있으면 폰에서는 안 잡힐 수 있습니다 — 이때는 장비가 보내는 심박을 자동으로 씁니다.');
    } finally { setConnecting(''); }
  };

  useEffect(() => () => {
    machineRef.current?.disconnect();
    bandRef.current?.disconnect();
  }, []);

  // 현재 값(밴드 심박 우선, 없으면 장비가 보낸 심박)
  const readNow = useCallback(() => {
    const now = Date.now();
    const m = machineLive.current;
    const mFresh = m.at && now - m.at < FRESH_MS;
    const b = bandLive.current;
    const bFresh = b.at && now - b.at < FRESH_MS;
    return {
      hr: bFresh ? b.bpm : (mFresh && m.hrBpm ? m.hrBpm : null),
      hrFrom: bFresh ? 'band' : (mFresh && m.hrBpm ? 'machine' : 'none'),
      powerW: mFresh ? m.powerW ?? null : null,
      cadence: mFresh ? m.cadence ?? null : null,
      distanceM: mFresh ? m.distanceM ?? null : null,
      paceSec500: mFresh ? m.paceSec500 ?? null : null,
      speedKmh: mFresh ? m.speedKmh ?? null : null,
    };
  }, []);

  // 단계 테스트 계획
  const [stepPlan, setStepPlan] = useState(() => ({ ...STEP_DEFAULTS.rower }));

  // 진행 상태
  const [phase, setPhase] = useState('setup'); // setup | running | recovery | result
  const recRef = useRef(createRecorder());
  const runRef = useRef(null); // { startPerf, startedAt, workEndSec, hrSources:Set }
  const [tick, setTick] = useState(0);
  const [live, setLive] = useState(readNow());
  const wakeRef = useRef(null);

  const hrMaxNow = personalMaxHr({ age: subject.age, sessions: allSessions, context: cardioContext(machineId) }).value;

  // RPE(Borg 6~20) 기록 — 운동 중 3분마다 + 운동 끝 직후(피크). 저장 전용(추정식에 안 씀).
  const [rpeLog, setRpeLog] = useState([]);
  const addRpe = (value, kind) => {
    const run = runRef.current;
    if (!run) return;
    const tSec = Math.round((performance.now() - run.startPerf) / 1000);
    const next = [...(run.rpe || []).filter((x) => !(kind === 'end' && x.kind === 'end')), { tSec, value, kind }];
    run.rpe = next;
    setRpeLog(next);
  };

  const finishWork = useCallback((sec) => {
    const run = runRef.current;
    if (!run || run.workEndSec != null) return;
    run.workEndSec = sec;
    setPhase('recovery');
  }, []);

  const finishAll = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    if (run.workEndSec == null) run.workEndSec = (performance.now() - run.startPerf) / 1000;
    run.endedAt = new Date().toISOString();
    try { wakeRef.current?.release(); } catch { /* noop */ }
    wakeRef.current = null;
    setPhase('result');
  }, []);

  // 1초마다 기록 + 자동 종료 판단
  useEffect(() => {
    if (phase !== 'running' && phase !== 'recovery') return undefined;
    const timer = setInterval(() => {
      const run = runRef.current;
      if (!run) return;
      const sec = (performance.now() - run.startPerf) / 1000;
      const now = readNow();
      run.hrSources.add(now.hrFrom);
      recordTick(recRef.current, sec, now);
      setLive(now);
      setTick((t) => t + 1);
      const rec = recRef.current;
      if (phase === 'running') {
        const p = getProtocol(run.protocolId);
        const dist = lastDistance(rec);
        if (p?.target?.distanceM && dist != null && dist >= p.target.distanceM) finishWork(sec);
        else if (p?.target?.durationSec && sec >= p.target.durationSec) finishWork(sec);
        else if (p?.id === 'step' && run.hrMax && sec > 60) {
          const hr15 = windowAvg(rec, 'hr', sec - 15, sec + 1);
          if (hr15 != null && hr15 >= run.hrMax * (STEP_STOP_PCT / 100)) finishWork(sec);
        }
      } else if (run.workEndSec != null && sec >= run.workEndSec + RECOVERY_SEC) {
        finishAll();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, readNow, finishWork, finishAll]);

  // 준비 화면에서도 현재 값을 1초마다 보여 준다(연결 확인용)
  useEffect(() => {
    if (phase !== 'setup') return undefined;
    const timer = setInterval(() => setLive(readNow()), 1000);
    return () => clearInterval(timer);
  }, [phase, readNow]);

  const start = async () => {
    recRef.current = createRecorder();
    runRef.current = {
      protocolId, machineId, startPerf: performance.now(), startedAt: new Date().toISOString(),
      workEndSec: null, endedAt: null, hrSources: new Set(), hrMax: hrMaxNow, rpe: [],
    };
    setResultInputs({ time: '', distance: '', power: '', hrAfter: '', confirmed: '', reference: '', note: '' });
    setRpeLog([]);
    setSaveState({ state: 'idle', error: '' });
    setSavedRecord(null);
    resave.clear();
    setPhase('running');
    try { if (navigator.wakeLock?.request) wakeRef.current = await navigator.wakeLock.request('screen'); } catch { /* 지원 안 함 */ }
  };

  const reset = () => {
    runRef.current = null;
    recRef.current = createRecorder();
    resave.clear();
    setPhase('setup');
  };

  // 결과 화면 입력
  const [resultInputs, setResultInputs] = useState({ time: '', distance: '', power: '', hrAfter: '', confirmed: '', reference: '', note: '' });
  const [saveState, setSaveState] = useState({ state: 'idle', error: '' });
  const [savedRecord, setSavedRecord] = useState(null); // 저장 직후 A4 결과 리포트로 보여줄 기록
  const [reportMsg, setReportMsg] = useState('');

  const past = useMemo(() => pastCardioRecords(allSessions, machineId), [allSessions, machineId]);
  const manual = useMemo(() => {
    const m = {
      timeSec: parseClock(resultInputs.time),
      distanceM: parseDistanceM(resultInputs.distance),
      avgPowerW: Number(resultInputs.power) || null,
      hrAfter: Number(resultInputs.hrAfter) || null,
    };
    return m.timeSec || m.distanceM || m.avgPowerW || m.hrAfter ? m : null;
  }, [resultInputs.time, resultInputs.distance, resultInputs.power, resultInputs.hrAfter]);

  const computed = useMemo(() => {
    if (phase !== 'result' || !runRef.current) return null;
    return computeCardioResult({
      protocolId: runRef.current.protocolId,
      machineId: runRef.current.machineId,
      rec: recRef.current,
      workEndSec: runRef.current.workEndSec,
      subject: { age: Number(subject.age) || null, sex: subject.sex, weightKg: Number(subject.weightKg) || null, statureCm: Number(subject.statureCm) || null },
      past,
      allSessions,
      manual,
    });
  }, [phase, subject.age, subject.sex, subject.weightKg, subject.statureCm, past, allSessions, manual]);

  const hrSourceLabel = () => {
    const s = runRef.current?.hrSources || new Set();
    if (s.has('band') && s.has('machine')) return 'band+machine';
    if (s.has('band')) return 'band';
    if (s.has('machine')) return 'machine';
    return 'none';
  };

  const makeRecord = () => {
    const run = runRef.current;
    const record = buildCardioRecord({
      protocolId: run.protocolId,
      machineId: run.machineId,
      machine: machineInfo ? { ...machineInfo, detectedKind } : null,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
      rec: recRef.current,
      computed,
      hrSource: hrSourceLabel(),
      manual,
      trainerNote: resultInputs.note,
      confirmedVo2max: Number(resultInputs.confirmed) || null,
      referenceVo2max: Number(resultInputs.reference) || null,
      rpe: run.rpe,
      stepPlan: run.protocolId === 'step' ? stepPlan : null,
    });
    // [2026-11-25] 스텝테스트 카메라 요약(참고용 — 점수 계산에는 쓰이지 않는다).
    if (run.protocolId === 'field_step' && stepSummaryRef.current) {
      const sm = stepSummaryRef.current;
      record.stepCounter = {
        cycles: sm.cycles, expectedPerMin: sm.expectedPerMin ?? null,
        recognitionRatio: sm.recognition?.frames ? sm.recognition.ratio : null, recognitionFrames: sm.recognition?.frames ?? null,
        videoRecorded: stepVideo.state !== 'none',
      };
    }
    return record;
  };

  // [재저장 2026-12-02] 결과가 계산되면 곧바로 자동 저장되므로, 그 뒤에 적은 거리·시간·메모는 저장본에 없었다.
  //  저장 당시와 입력이 달라지면 '수정한 내용 저장' 버튼으로 같은 기록(세션)을 덮어쓴다.
  const sig = inputSignature(resultInputs, subject);
  const resave = useResave({ onUpdate, sig });
  const doResave = () => resave.run(makeRecord, (record) => setSavedRecord(record));

  const save = async () => {
    if (!computed || !onSave || !member || saveState.state === 'saving' || saveState.state === 'saved') return;
    setSaveState({ state: 'saving', error: '' });
    const record = makeRecord();
    try {
      const session = await onSave(record);
      setSavedRecord(record);
      resave.markSaved(session);
      setSaveState({ state: 'saved', error: '' });
    } catch (err) {
      setSaveState({ state: 'error', error: err?.message || '저장에 실패했습니다.' });
    }
  };

  // [자동 저장 2026-11-16] 결과가 계산되면 회원 기록에 한 번 자동 저장한다(버튼을 안 눌러 기록이 사라지던 문제).
  //  실패하면 saveState='error' 로 '다시 저장' 버튼이 나온다. 저장 뒤에 적는 메모·수동 입력은 반영되지 않는다.
  const autoSavedRef = useRef(false);
  useEffect(() => {
    if (phase !== 'result' || !computed || !onSave || !member) return;
    if (autoSavedRef.current) return;
    autoSavedRef.current = true;
    save();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, computed, onSave, member]);
  useEffect(() => { if (phase !== 'result') autoSavedRef.current = false; }, [phase]);

  // ── 화면 ──
  const run = runRef.current;
  const rec = recRef.current;
  const elapsed = run ? (performance.now() - run.startPerf) / 1000 : 0;
  const dist = lastDistance(rec);
  // 6분 걷기: 30m 코스 편도 횟수를 세면 끝난 뒤 거리 칸이 자동으로 채워진다(마지막 남은 구간은 m를 더해 고친다).
  const isWalk6 = protocolId === 'field_6mwt';
  const [laps, setLaps] = useState(0);
  useEffect(() => { if (phase === 'running') setLaps(0); }, [phase]);
  useEffect(() => {
    if (isWalk6 && phase === 'result' && laps > 0) setResultInputs((x) => (x.distance ? x : { ...x, distance: String(laps * 30) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  // 스텝테스트: 성별을 알면 메트로놈 박자를 맞춰 두고, 측정이 시작되면 자동으로 켜고 끝나면 끈다.
  const isStep = protocolId === 'field_step';
  const stepBpm = QUEENS_METRONOME_BPM[subject.sex] || null;
  const [metroCmd, setMetroCmd] = useState(null);
  const metroSeq = useRef(0);
  const sendMetro = useCallback((action, bpm) => { metroSeq.current += 1; setMetroCmd({ id: metroSeq.current, action, bpm }); }, []);
  useEffect(() => {
    if (!isStep) return;
    if (phase === 'setup' && stepBpm) sendMetro('setBpm', stepBpm);
    else if (phase === 'running') sendMetro('start', stepBpm || undefined);
    else sendMetro('stop');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStep, phase, stepBpm]);
  // 스텝테스트 카메라: 켜 두면 측정이 시작될 때 카메라가 열리고 사이클 수·인식률·영상이 같이 기록된다.
  const [stepCamOn, setStepCamOn] = useState(true);
  const [stepCamOpen, setStepCamOpen] = useState(false);
  const stepSummaryRef = useRef(null);
  const stepBlobRef = useRef(null);
  const stepBeatRef = useRef({ at: 0 });
  const [stepVideo, setStepVideo] = useState({ state: 'none', fileName: '' });
  useEffect(() => {
    if (isStep && phase === 'running' && stepCamOn) { stepSummaryRef.current = null; stepBlobRef.current = null; setStepVideo({ state: 'none', fileName: '' }); setStepCamOpen(true); }
    else if (phase !== 'running') setStepCamOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isStep]);
  const zone = live.hr && hrMaxNow ? heartRateZone(live.hr, hrMaxNow) : null;
  const memberLabel = member ? (member.isVirtual ? '미등록회원' : `${member.name || '회원'} 회원`) : '';
  const stage = protocolId === 'step' ? Math.floor(elapsed / STEP_STAGE_SEC) + 1 : 0;
  const stageTargetW = protocolId === 'step' ? stepPlan.startW + (stage - 1) * stepPlan.incW : null;
  const kindMismatch = machineInfo?.machineKind && machineId === 'bike' && machineInfo.machineKind !== 'bike';
  const isCurved = protocol?.basis === 'curved';
  const needsManual = computed && (isCurved
    ? (protocol.target?.durationSec ? !(computed.result.distanceM > 0) : !computed.result.manualTime)
    : (computed.result.powerCoveragePct < 50 || computed.result.distanceM == null));
  // [2026-11-17 커브드] 같은 회원·같은 테스트의 직전 기록과 비교(교재 표 대비 등급은 보여주지 않는다 — 연구용으로만 저장)
  const prevCurved = useMemo(() => {
    if (!isCurved) return null;
    const list = past.filter((d) => d.protocolId === protocolId).sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));
    return list[0] || null;
  }, [isCurved, past, protocolId]);
  // [전·후 비교 2026-11-23] 저장된 기록보다 '이른' 같은 테스트(같은 장비·프로토콜) 중 가장 최근 것 — 저장 직후 자기 자신이 뽑히지 않게 시각으로 거른다.
  const prevForSaved = useMemo(() => {
    if (!savedRecord) return prevCurved;
    const t = String(savedRecord.startedAt || '');
    return past
      .filter((d) => d.protocolId === savedRecord.protocolId && d.machineId === savedRecord.machineId
        && (!t || String(d.startedAt || '') < t))
      .sort((x, y) => String(y.startedAt || '').localeCompare(String(x.startedAt || '')))[0] || null;
  }, [savedRecord, past, prevCurved]);
  const curvedCmp = useMemo(() => (isCurved && computed && prevCurved
    ? curvedComparison({ protocolId, machineId, result: computed.result }, prevCurved)
    : null), [isCurved, computed, prevCurved, protocolId, machineId]);

  const pickMachine = (id) => {
    setMachineId(id);
    const first = protocolsForMachine(id)[0];
    setProtocolId(first?.id || 'free');
    if (STEP_DEFAULTS[id]) setStepPlan({ ...STEP_DEFAULTS[id] });
  };

  // 장비가 보내는 신호 종류로 장비 카드를 자동으로 맞춘다(준비 화면에서만).
  useEffect(() => {
    if (phase !== 'setup' || !detectedKind || venue === 'field') return; // 필드용에서는 장비 자동 전환 안 함
    if (detectedKind === 'bike' && machineId !== 'bike') {
      pickMachine('bike');
      setNotice('바이크 신호가 들어와서 장비를 "에어바이크"로 바꿨습니다.');
    } else if (detectedKind !== 'bike' && machineId === 'bike') {
      pickMachine('rower');
      setNotice('로잉 계열 신호가 들어와서 장비를 "로잉머신"으로 바꿨습니다. 스키라면 "스키에르고미터"를 눌러 주세요.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detectedKind, phase, venue]);

  const machineSilent = Boolean(machineInfo && machineInfo.status === 'connected'
    && Date.now() - connectedAtRef.current > 8000
    && (!machineLive.current.at || Date.now() - machineLive.current.at > FRESH_MS));

  const inputCls = 'mt-1 w-full rounded-lg border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1.5 text-sm text-slate-800 dark:text-slate-100';

  return (
    <div className="space-y-4" data-testid="cardio-test">
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="measure-back">← 메뉴</button>
        <h2 className="measure-title">심폐지구력 (VO2max)</h2>
        <span className="w-12" />
      </div>

      {!supported && (
        <p className="rounded-xl bg-amber-100 dark:bg-amber-900/40 p-3 text-xs font-bold text-amber-800 dark:text-amber-200">
          이 기기·브라우저는 블루투스 연결을 지원하지 않습니다. 안드로이드 폰·태블릿이나 PC 크롬에서 열어 주세요. 연결 없이도 결과 숫자를 직접 넣어 저장할 수 있습니다.
        </p>
      )}

      {isStep && (phase === 'setup' || phase === 'running') && (
        <div className="rounded-xl border-2 border-slate-300 dark:border-slate-600 p-2" data-testid="cardio-step-metronome">
          <p className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300">
            메트로놈 {stepBpm ? `${stepBpm}bpm (${subject.sex === 'male' ? '남 24회/분' : '여 22회/분'}) — 올-올-내-내 4박` : '— 성별을 고르면 박자가 자동으로 맞춰집니다'} · 18번 메트로놈과 같은 기능
          </p>
          <Suspense fallback={null}><Metronome compact command={metroCmd} onBeat={() => { stepBeatRef.current = { at: performance.now() }; }} /></Suspense>
          {phase === 'setup' && (
            <label className="mt-2 flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={stepCamOn} onChange={(e) => setStepCamOn(e.target.checked)} data-testid="cardio-step-cam" />
              카메라 촬영(옆모습 전신) — 사이클 자동 카운트·스켈레톤·인식률·영상(초시계·박자 포함) 저장
            </label>
          )}
        </div>
      )}

      {isStep && stepCamOn && (
        <Suspense fallback={null}>
          <StepCameraStage
            active={stepCamOpen && phase === 'running'}
            startPerf={run?.startPerf || performance.now()}
            durationSec={180}
            bpm={stepBpm}
            expectedPerMin={stepBpm ? stepBpm / 4 : null}
            beatRef={stepBeatRef} summaryRef={stepSummaryRef} blobRef={stepBlobRef}
            onBlob={(blob) => setStepVideo({ state: blob ? 'ready' : 'none', fileName: '' })}
            onClose={() => setStepCamOpen(false)}
          />
        </Suspense>
      )}

      {isStep && phase === 'result' && stepSummaryRef.current && (
        <div className="rounded-xl border-2 border-slate-300 dark:border-slate-600 p-2 text-xs font-bold" data-testid="cardio-step-camera-result">
          <p>카메라 사이클 {stepSummaryRef.current.cycles}회{stepBpm ? ` (기준 ${stepBpm / 4}회/분 × 3분 = ${(stepBpm / 4) * 3}회)` : ''} · 인식률 {stepSummaryRef.current.recognition?.frames ? `${Math.round(stepSummaryRef.current.recognition.ratio * 100)}%` : '--'}</p>
          <p className="mt-0.5 font-semibold text-slate-500">자동 카운트는 참고용입니다(문턱은 시작값). 인식률이 낮으면 값을 믿지 마세요. 스텝 점수는 박자를 맞춘 3분과 종료 후 맥박으로 계산되며 이 카운트는 점수에 쓰이지 않습니다.</p>
          {stepVideo.state !== 'none' && (
            <button type="button" data-testid="cardio-step-video-save"
              onClick={async () => { if (!stepBlobRef.current) return; const r = await saveVideoToPhone(stepBlobRef.current, { video: { id: venue === 'field' ? 'cardio_field' : 'cardio', test: 'cardio', sub: 'step' } }); if (r.saved) setStepVideo({ state: 'saved', fileName: r.fileName }); }}
              className="mt-1.5 w-full rounded-lg border-2 border-amber-400 bg-amber-50 py-2 text-xs font-black text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              {stepVideo.state === 'saved' ? `✓ 폰에 저장됨 (${stepVideo.fileName})` : '영상 폰에 저장 (초시계·박자·사이클·인식률 포함)'}
            </button>
          )}
        </div>
      )}

      {phase === 'setup' && (
        <div className="space-y-4">
          {protocolStripFor && protocolStripFor(machineId)}
          {!venue && (<div className="grid grid-cols-2 gap-2" data-testid="cardio-venue-tabs">
            {[['indoor', '실내용', '로잉·바이크·스키·트레드밀'], ['field', '필드용', '트랙·평지 달리기/걷기']].map(([v, label, sub]) => (
              <button key={v} onClick={() => { if (cardioContext(machineId) !== v) pickMachine(v === 'field' ? 'field' : 'rower'); }} className={`rounded-xl border-2 py-3 text-center ${cardioContext(machineId) === v ? 'border-amber-500 bg-amber-500/20 text-amber-800 dark:text-amber-200' : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'}`} data-testid={`cardio-venue-${v}`}>
                <span className="block text-base font-black">{label}</span>
                <span className="block text-[10px] font-normal opacity-70">{sub}</span>
              </button>
            ))}
          </div>)}

          {cardioContext(machineId) === 'indoor' && (
          <div>
            <p className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300">① 장비</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {MACHINE_ORDER.filter((id) => cardioContext(id) === 'indoor').map((id) => (
                <button key={id} onClick={() => pickMachine(id)} className={`rounded-xl border-2 py-2 text-xs font-bold ${machineId === id ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200' : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'}`}>
                  {CARDIO_MACHINES[id].label}
                  <span className="block text-[10px] font-normal opacity-70">{CARDIO_MACHINES[id].model || ' '}</span>
                </button>
              ))}
            </div>
          </div>
          )}

          <div>
            <p className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300">{cardioContext(machineId) === 'indoor' ? '② 테스트' : '테스트 선택'}</p>
            {cardioContext(machineId) === 'field' ? (
              <div className="space-y-2" data-testid="cardio-field-tabs">
                <div className="grid grid-cols-4 gap-2">
                  {protocolsForMachine(machineId).map((p) => {
                    const [name, sub] = FIELD_TAB_LABELS[p.id] || [p.label, ''];
                    return (
                      <button key={p.id} onClick={() => setProtocolId(p.id)} className={`rounded-xl border-2 px-1 py-2 text-xs font-bold ${protocolId === p.id ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200' : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'}`} data-testid={`cardio-field-tab-${p.id}`}>
                        {name}
                        <span className="block text-[10px] font-normal opacity-70">{sub || ' '}</span>
                      </button>
                    );
                  })}
                </div>
                {protocol && (
                  <div className="rounded-xl border-2 border-amber-500 bg-amber-500/10 px-3 py-2">
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{protocol.label}{protocol.estimate ? ' · 참고 추정' : ''}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{protocol.guide}</p>
                    {protocol.caution && <p className="text-[11px] font-bold text-red-600 dark:text-red-400">{protocol.caution}</p>}
                    <ProtocolInfo info={protocol.info} />
                  </div>
                )}
              </div>
            ) : (
            <div className="space-y-2">
              {protocolsForMachine(machineId).map((p) => (
                <button key={p.id} onClick={() => setProtocolId(p.id)} className={`w-full rounded-xl border-2 px-3 py-2 text-left ${protocolId === p.id ? 'border-amber-500 bg-amber-500/10' : 'border-slate-300 dark:border-slate-600'}`}>
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{p.label}{p.estimate ? ' · 참고 추정' : ''}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{p.guide}</p>
                  {protocolId === p.id ? <ProtocolInfo info={p.info} /> : p.caution && <p className="text-[11px] font-bold text-red-600 dark:text-red-400">{p.caution}</p>}
                </button>
              ))}
            </div>
            )}
            {protocolId === 'step' && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">시작 와트
                  <input inputMode="numeric" value={stepPlan.startW} onChange={(e) => setStepPlan((s) => ({ ...s, startW: Number(e.target.value.replace(/\D+/g, '')) || 0 }))} className={inputCls} />
                </label>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">단계마다 올릴 와트
                  <input inputMode="numeric" value={stepPlan.incW} onChange={(e) => setStepPlan((s) => ({ ...s, incW: Number(e.target.value.replace(/\D+/g, '')) || 0 }))} className={inputCls} />
                </label>
              </div>
            )}
          </div>

          <div>
            <p className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300">③ 대상자 {member ? `· ${memberLabel}` : '· 회원 미선택(저장 안 됨)'}</p>
            {member && <p className="mb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400" data-testid="cardio-save-where-setup">측정이 끝나면 자동 저장됩니다 · 저장 위치: 결과리포트 → {memberLabel} → AI 측정 이력 → 심폐지구력(VO2max)</p>}
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">나이
                <input inputMode="numeric" value={subject.age} onChange={(e) => setSubject((s) => ({ ...s, age: e.target.value.replace(/\D+/g, '').slice(0, 3) }))} className={inputCls} />
              </label>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">성별
                <select value={subject.sex} onChange={(e) => setSubject((s) => ({ ...s, sex: e.target.value }))} className={inputCls}>
                  <option value="">-</option><option value="male">남</option><option value="female">여</option>
                </select>
              </label>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">체중(kg)
                <input inputMode="decimal" value={subject.weightKg} onChange={(e) => setSubject((s) => ({ ...s, weightKg: e.target.value.replace(/[^\d.]/g, '').slice(0, 5) }))} className={inputCls} />
              </label>
            </div>
            {protocolId === 'field_6mwt' && (
              <label className="mt-2 block text-[11px] font-bold text-slate-500 dark:text-slate-400">키(cm) — 6분 걷기 예측거리 계산에 필요
                <input inputMode="decimal" value={subject.statureCm} onChange={(e) => setSubject((s) => ({ ...s, statureCm: e.target.value.replace(/[^\d.]/g, '').slice(0, 5) }))} className={inputCls} data-testid="cardio-stature-input" />
              </label>
            )}
            {protocolId === 'field_step' && subject.sex && <p className="mt-1 text-[11px] font-bold text-slate-700 dark:text-slate-200" data-testid="cardio-step-bpm">메트로놈 {QUEENS_METRONOME_BPM[subject.sex] || '-'}bpm · 41.3cm 단 · 3분</p>}
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              최대심박 {hrMaxNow || '-'}{hrMaxNow ? (personalMaxHr({ age: subject.age, sessions: allSessions, context: cardioContext(machineId) }).source === 'observed' ? ` (이 회원의 ${machineId === 'field' ? '필드' : '실내'} 실제 기록 기준)` : ' (208−0.7×나이)') : ' — 나이를 넣어 주세요'}
            </p>
          </div>

          <div>
            <p className="mb-1 text-xs font-bold text-slate-600 dark:text-slate-300">④ 연결</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => connectMachine(false)} disabled={!supported || !machineMeta.ble || connecting !== ''} className="rounded-xl border-2 border-dashed border-slate-400 dark:border-slate-500 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40">
                {connecting === 'machine' ? '장비 연결 중…' : machineInfo ? `장비: ${machineInfo.name}${machineInfo.status !== 'connected' ? ' (재연결 중)' : ''}` : machineMeta.ble ? '+ 장비 연결' : '이 장비는 연결 없음'}
              </button>
              <button onClick={connectBand} disabled={!supported || connecting !== ''} className="rounded-xl border-2 border-dashed border-slate-400 dark:border-slate-500 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40">
                {connecting === 'band' ? '밴드 연결 중…' : bandInfo ? `밴드 ${shortBandId(bandInfo.name)}${bandInfo.status !== 'connected' ? ' (재연결 중)' : ''}` : '+ 심박 밴드(선택)'}
              </button>
            </div>
            {machineMeta.ble && (
              <button onClick={() => connectMachine(true)} disabled={!supported || connecting !== ''} className="mt-1 text-[11px] font-bold text-slate-500 underline dark:text-slate-400">
                장비가 목록에 안 보이면: 모든 블루투스 기기 보기
              </button>
            )}
            {notice && <p className="mt-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">{notice}</p>}
            {machineSilent && (
              <p className="mt-1 text-[11px] font-bold text-amber-700 dark:text-amber-300" data-testid="cardio-machine-silent">
                장비는 연결됐지만 숫자가 안 들어옵니다. 페달·노를 몇 번 움직여 보세요. 계속 안 되면 이 문구를 캡처해 보내 주세요 — 신호 칸: {(machineInfo.characteristics || []).join(', ') || '없음'} / 서비스: {(machineInfo.services || []).join(', ') || '없음'}
              </p>
            )}
            {kindMismatch && <p className="mt-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">연결된 장비가 바이크 신호가 아닙니다({machineInfo.machineKind}). 장비를 다시 골랐는지 확인하세요.</p>}
            <div className="mt-2 grid grid-cols-4 gap-1">
              <Tile label="심박" value={live.hr || '--'} unit={live.hrFrom === 'machine' ? '장비' : ''} />
              <Tile label="와트" value={live.powerW ?? '--'} unit="W" />
              <Tile label={machineMeta.cadenceUnit || '케이던스'} value={live.cadence ?? '--'} />
              <Tile label="거리" value={live.distanceM ?? '--'} unit="m" />
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">숫자가 움직이면 연결 정상입니다. 장비는 연결 없이도 시작할 수 있고, 끝난 뒤 장비 화면 숫자를 직접 넣으면 됩니다.</p>
          </div>

          {error && <p className="text-xs font-bold text-red-600 dark:text-red-400">{error}</p>}

          <button onClick={start} className="w-full rounded-xl bg-amber-500 py-3 text-base font-black text-slate-950" data-testid="cardio-start">
            ▶ {protocol?.label || '테스트'} 시작
          </button>
        </div>
      )}

      {(phase === 'running' || phase === 'recovery') && run && (
        <div className="space-y-3 landscape:grid landscape:grid-cols-2 landscape:gap-3 landscape:space-y-0">
          <div className="space-y-3">
            <div className={`rounded-xl p-3 text-center ${phase === 'recovery' ? 'bg-sky-100 dark:bg-sky-900/40' : 'bg-amber-100 dark:bg-amber-900/30'}`}>
              {phase === 'recovery' ? (
                <>
                  <p className="text-sm font-black text-sky-800 dark:text-sky-200">회복 심박 측정 중 — 가만히 앉아 계세요</p>
                  <p className="font-mono text-4xl font-black text-sky-900 dark:text-sky-100">{formatClock(Math.max(0, run.workEndSec + RECOVERY_SEC - elapsed))}</p>
                </>
              ) : (
                <>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300" data-testid="cardio-run-title">{`${machineMeta.label} · ${protocol?.label || ''}`}</p>
                  <p className="font-mono text-5xl font-black text-slate-900 dark:text-slate-100">
                    {protocol?.target?.durationSec ? formatClock(Math.max(0, protocol.target.durationSec - elapsed)) : formatClock(elapsed)}
                  </p>
                  {protocol?.target?.distanceM && protocol.basis !== 'curved' && protocol.basis !== 'flat' && <p className="text-sm font-bold text-slate-700 dark:text-slate-200">남은 거리 {dist != null ? Math.max(0, protocol.target.distanceM - dist) : protocol.target.distanceM}m</p>}
                  {protocol?.basis === 'curved' && protocol.target?.distanceM && <p className="text-sm font-bold text-red-700 dark:text-red-300" data-testid="cardio-curved-hint">콘솔 DIS.가 2.40이 되면 "운동 끝"을 누르세요</p>}
                  {protocol?.basis === 'flat' && protocol.target?.distanceM && <p className="text-sm font-bold text-red-700 dark:text-red-300" data-testid="cardio-flat-hint">{protocol.target.distanceM}m 지점에 도착하면 "운동 끝"을 누르세요(400m 트랙 {protocolId === 'field_rockport' ? '4바퀴+9m' : '6바퀴+14m'})</p>}
                  {protocolId === 'field_bruce' && (() => { const b = bruceStageAt(elapsed); return <p className="text-sm font-bold text-slate-700 dark:text-slate-200" data-testid="cardio-bruce-stage">{b.stage}단계 · {b.mph}mph{b.nextInSec != null ? ` · 다음 단계까지 ${formatClock(b.nextInSec)}` : ' · 마지막 단계'} (경사도 함께 올리세요)</p>; })()}
                  {protocol?.basis === 'flat' && protocol.target?.durationSec && <p className="text-sm font-bold text-slate-700 dark:text-slate-200" data-testid="cardio-flat-hint">{protocolId === 'field_step' ? '3분이 되면 자동으로 끝납니다 · 서서 5초 쉰 뒤 15초 맥박을 세세요' : protocolId === 'field_6mwt' ? '6분이 되면 자동으로 끝납니다 · 걸은 총 거리(m)를 확인하세요(30m 코스)' : '12분이 되면 자동으로 끝납니다 · 간 거리(m)를 확인하세요(400m 트랙: 바퀴 수×400m)'}</p>}
                  {protocol?.basis === 'curved' && protocol.target?.durationSec && <p className="text-sm font-bold text-slate-700 dark:text-slate-200" data-testid="cardio-curved-hint">12분이 되면 자동으로 끝납니다 · 끝난 뒤 콘솔 DIS.를 확인하세요</p>}
                  {protocolId === 'step' && <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{stage}단계 · 목표 {stageTargetW}W · 다음 단계까지 {formatClock(STEP_STAGE_SEC - (elapsed % STEP_STAGE_SEC))}</p>}
                  {protocolId === 'bike_astrand' && (
                    <p className={`text-sm font-bold ${live.hr >= 125 && live.hr <= 170 ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400'}`}>
                      심박 {live.hr || '--'} {live.hr >= 125 && live.hr <= 170 ? '✓ 125~170 안' : '— 125~170이 되도록 와트 조절'}
                    </p>
                  )}
                </>
              )}
            </div>
            {phase === 'running' && machineMeta.ble && rec.t.length > 10 && live.powerW == null && live.distanceM == null && (
              <p className="rounded-lg bg-amber-100 dark:bg-amber-900/40 p-2 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                장비 숫자가 안 들어오고 있습니다(심박만 기록 중). 끝난 뒤 결과 화면에 장비 화면 숫자를 입력하면 저장됩니다.
              </p>
            )}
            {isWalk6 && phase === 'running' && (
              <div className="rounded-xl border-2 border-amber-400 p-2" data-testid="cardio-6mwt-laps">
                <p className="text-center text-xs font-bold text-slate-600 dark:text-slate-300">30m 끝에 닿을 때마다 +1 · 지금 {laps * 30}m</p>
                <div className="mt-1 grid grid-cols-3 gap-2">
                  <button type="button" onClick={() => setLaps((n) => Math.max(0, n - 1))} className="rounded-xl border-2 border-slate-300 py-4 text-sm font-black dark:border-slate-600">−1</button>
                  <button type="button" onClick={() => setLaps((n) => n + 1)} data-testid="cardio-6mwt-lap" className="col-span-2 rounded-xl bg-amber-500 py-4 text-xl font-black text-slate-950 active:scale-95">+1 편도 ({laps}회)</button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              <Tile big label="심박" value={live.hr || '--'} tone={zone ? 'border-red-400 bg-red-50 dark:bg-red-900/30' : ''} />
              <Tile big label="와트" value={live.powerW ?? '--'} />
              <Tile big label={machineMeta.cadenceUnit || '케이던스'} value={live.cadence ?? '--'} />
              <Tile label="거리" value={dist ?? '--'} unit="m" />
              {/* [바이크 페이스 2026-11-12] 바이크는 페이스 대신 속도(km/h)를 보낸다 → /1km 페이스로 바꿔 표시(콘솔과 같은 단위). */}
              {machineId === 'bike'
                ? <Tile label="페이스/1km" value={formatPace(live.speedKmh > 0 ? 3600 / live.speedKmh : null)} />
                : <Tile label="페이스/500m" value={formatPace(live.paceSec500)} />}
              <Tile label="강도" value={zone ? `${zone.pct}%` : '--'} unit={zone ? HEART_RATE_ZONE_LABELS[zone.zone] : ''} />
            </div>
            <RpePanel phase={phase} protocolId={protocolId} elapsed={elapsed} workEndSec={run.workEndSec} log={rpeLog} onAdd={addRpe} />
          </div>
          <div className="space-y-3">
            <LiveChart rec={rec} version={tick} />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">빨강 심박 · 주황 와트 · 1초마다 자동 기록 중 ({rec.t.length}초)</p>
            {phase === 'running' && protocol?.info && (
              <ol className="ml-4 list-decimal text-[11px] text-slate-600 dark:text-slate-300">
                {protocol.info.how.map((h) => <li key={h}>{h}</li>)}
              </ol>
            )}
            {phase === 'running' ? (
              <button onClick={() => finishWork(elapsed)} className="w-full rounded-xl bg-red-500 py-3 text-sm font-bold text-white">■ 운동 끝 (회복 심박 측정으로)</button>
            ) : (
              <button onClick={finishAll} className="w-full rounded-xl border-2 border-slate-300 dark:border-slate-600 py-3 text-sm font-bold text-slate-700 dark:text-slate-200">회복 측정 건너뛰고 결과 보기</button>
            )}
            <button onClick={reset} className="w-full text-xs font-bold text-slate-500 underline dark:text-slate-400">처음으로(이번 기록 버리기)</button>
          </div>
        </div>
      )}

      {phase === 'result' && computed && (
        <div className="space-y-3" data-testid="cardio-result">
          <div className="rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-3 space-y-2">
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">{protocol?.label} 결과 · {machineMeta.label}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              <Tile label="시간" value={formatClock(computed.result.durationSec)} />
              <Tile label="거리" value={computed.result.distanceM ?? '-'} unit="m" />
              <Tile label="평균 와트" value={computed.result.avgPowerW ?? '-'} unit="W" />
              <Tile label="평균 심박" value={computed.result.avgHr ?? '-'} />
              <Tile label="최고 심박" value={computed.result.peakHr ?? '-'} />
              <Tile label="1분 회복" value={computed.recovery.drop60 ?? '-'} unit="bpm" />
            </div>
            {Number.isFinite(computed.recovery.drop60) && computed.recovery.drop60 < 0 && (
              <p className="rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-200" data-testid="cardio-recovery-warn">1분 뒤 심박이 운동 직후보다 높게 나왔습니다. 밴드 접촉이나 회복 중 움직임을 확인하고, 회복 1분 동안은 가만히 쉬어 다시 측정해 주세요.</p>
            )}
            {isCurved && (
              <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2" data-testid="cardio-curved-result">
                <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                  {protocol.target?.distanceM ? `2.4km 기록 ${formatClock(computed.result.durationSec)}` : `12분 거리 ${computed.result.distanceM ?? '-'}m`}
                  <span className="ml-1 text-[11px] font-bold text-slate-500">커브드 기준</span>
                </p>
                {curvedCmp ? (
                  <p className={`text-[12px] font-bold ${curvedCmp.direction === 'improved' ? 'text-emerald-700 dark:text-emerald-300' : curvedCmp.direction === 'worsened' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-300'}`} data-testid="cardio-curved-compare">
                    {curvedCmp.previousDate ? `${curvedCmp.previousDate} ` : '직전 '}기록 {curvedCmp.kind === 'time' ? formatClock(curvedCmp.previous) : `${curvedCmp.previous}m`} 대비{' '}
                    {curvedCmp.direction === 'same' ? '같습니다.' : curvedCmp.kind === 'time'
                      ? `${formatClock(Math.abs(curvedCmp.diff))} ${curvedCmp.diff < 0 ? '빨라졌습니다.' : '느려졌습니다.'}`
                      : `${Math.abs(curvedCmp.diff)}m ${curvedCmp.diff > 0 ? '늘었습니다.' : '줄었습니다.'}`}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">이 회원의 첫 커브드 기록입니다. 다음 측정부터 변화를 비교합니다.</p>
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400">커브드는 평지보다 힘들어 일반 달리기 표와 비교하지 않습니다. 같은 회원의 같은 테스트끼리 변화로 봅니다.</p>
              </div>
            )}
            {protocol?.basis === 'flat' && (
              <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2 space-y-0.5" data-testid="cardio-flat-result">
                <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                  {protocolId === 'field_cooper12' ? `12분 거리 ${computed.result.manualDistance ? computed.result.distanceM : '-'}m` : protocolId === 'field_6mwt' ? `6분 걷기 거리 ${computed.result.manualDistance ? computed.result.distanceM : '-'}m` : protocolId === 'field_step' ? '퀸스칼리지 스텝 3분' : `${protocolId === 'field_rockport' ? '1마일 걷기' : protocolId === 'field_bruce' ? '브루스 총 시간' : '1.5마일'} 기록 ${formatClock(computed.result.durationSec)}`}
                  {protocolId === 'field_6mwt' && computed.walk6 && (
                    <span className="ml-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300" data-testid="cardio-6mwt-result">
                      {computed.walk6.pctPredicted != null ? `예측거리 ${computed.walk6.predictedM}m 대비 ${computed.walk6.pctPredicted}% (Enright & Sherrill 1998)` : computed.walk6.reason}
                    </span>
                  )}
                  {(protocolId === 'field_rockport' || protocolId === 'field_step') && <span className="ml-1 text-[11px] font-bold text-slate-500">종료 직후 심박 {computed.estimates.vo2max?.hrAfter ?? '-'}</span>}
                </p>
                {computed.fieldRank && (
                  <p className="text-[12px] font-bold text-slate-800 dark:text-slate-100" data-testid="cardio-flat-rank">
                    같은 나이·성별({computed.fieldRank.group.replace('male-', '남 ').replace('female-', '여 ').replace(/^(남|여) /, '$1 ')}세) 백분위 {computed.fieldRank.band || `약 ${computed.fieldRank.percentile}`} <span className="font-normal text-slate-500">(교재 표 8.2, Cooper Institute)</span>
                  </p>
                )}
                {protocolId === 'field_cooper15' && computed.fieldRank == null && <p className="text-[11px] text-slate-500">20~69세 남·여가 아니면 백분위는 표시하지 않습니다.</p>}
                {computed.estimates.vo2max?.altValue != null && <p className="text-[11px] text-slate-500">교재 '다른 방법' 식 값 {computed.estimates.vo2max.altValue}(비교용, 저장만)</p>}
              </div>
            )}
            {computed.estimates.vo2max && (
              <div className="rounded-lg bg-amber-50 dark:bg-amber-900/30 p-2">
                <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                  VO2max 참고 추정: {computed.estimates.vo2max.value ?? '계산 안 됨'}{computed.estimates.vo2max.value ? ' mL/kg/min' : ''}
                  {computed.estimates.vo2max.calibratedValue ? ` → 보정 ${computed.estimates.vo2max.calibratedValue}` : ''}
                  {computed.estimates.vo2max.grade ? ` · 신뢰 ${computed.estimates.vo2max.grade}` : ''}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{computed.estimates.vo2max.reason}</p>
                {computed.estimates.vo2max.accuracy && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300" data-testid="cardio-accuracy">
                    {computed.estimates.vo2max.accuracy.range68 && `오차 범위: 약 68% 확률로 ${computed.estimates.vo2max.accuracy.range68[0]}~${computed.estimates.vo2max.accuracy.range68[1]}(±${computed.estimates.vo2max.accuracy.seeHigh})`}
                    {computed.estimates.vo2max.accuracy.r2 != null && ` · 설명력 r²=${computed.estimates.vo2max.accuracy.r2}%`}
                  </p>
                )}
                {(() => {
                  const r = vo2maxRating(computed.estimates.vo2max.calibratedValue ?? computed.estimates.vo2max.value, subject.age, normalizeSex(subject.sex));
                  return r
                    ? <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100" data-testid="cardio-norm-rating">같은 나이({r.band}세)·성별 기준 참고 등급: {r.label} <span className="font-normal text-slate-500">(Cooper Institute 표)</span></p>
                    : <p className="text-[11px] text-slate-500" data-testid="cardio-norm-missing">회원관리에 생년월일·성별이 없거나 20~79세 밖이라 등급은 표시하지 않습니다.</p>;
                })()}
              </div>
            )}
            {computed.estimates.maxPower && (
              <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2">
                <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                  추정 최대 파워: {computed.estimates.maxPower.value ?? '계산 안 됨'}{computed.estimates.maxPower.value ? 'W' : ''}
                  {computed.estimates.maxPower.grade ? ` · 신뢰 ${computed.estimates.maxPower.grade} (점 ${computed.estimates.maxPower.points}개 · ${computed.estimates.maxPower.sessionsUsed}회차)` : ''}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{computed.estimates.maxPower.reason}</p>
              </div>
            )}
            {computed.stages && computed.stages.length > 0 && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {computed.stages.map((s) => `${s.stage}단계 ${s.avgPowerW ?? '-'}W/${s.avgHr ?? '-'}bpm${s.complete ? '' : '(미완)'}`).join(' · ')}
              </p>
            )}
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              최대심박 {computed.hrMax.value ?? '-'}({computed.hrMax.source === 'observed' ? '실제 기록' : computed.hrMax.source === 'age' ? '208−0.7×나이' : '없음'}) · 심박 출처 {hrSourceLabel()} · 와트 기록률 {computed.result.powerCoveragePct}% · 심박 기록률 {computed.result.hrCoveragePct}%
            </p>
            <LiveChart rec={rec} windowSec={CARDIO_SERIES_MAX_SEC_FOR_VIEW} version={rec.t.length} />
            <ProtocolInfo info={protocol?.info} compact />
            <details className="text-[11px] text-slate-600 dark:text-slate-300">
              <summary className="cursor-pointer font-bold">용어 설명</summary>
              <dl className="mt-1 space-y-1">
                {CARDIO_GLOSSARY.map(([term, desc]) => (
                  <div key={term}><dt className="inline font-bold">{term}</dt> <dd className="inline">— {desc}</dd></div>
                ))}
              </dl>
            </details>
          </div>

          <div className="rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-3 space-y-2">
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              장비 화면 숫자 {needsManual ? '(장비 기록이 부족합니다 — 입력해 주세요)' : '(장비 값과 다르면 고쳐 넣으세요)'}
            </p>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">시간(분:초)
                <input value={resultInputs.time} onChange={(e) => setResultInputs((s) => ({ ...s, time: e.target.value }))} placeholder="7:30" className={inputCls} />
              </label>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{protocol?.basis === 'curved' ? '콘솔 DIS.(km 또는 m)' : '거리(m)'}
                <input inputMode="decimal" value={resultInputs.distance} onChange={(e) => setResultInputs((s) => ({ ...s, distance: e.target.value.replace(/[^\d.,]/g, '').slice(0, 7) }))} placeholder={protocol?.basis === 'curved' ? '2.43 또는 2430' : protocolId === 'field_cooper12' ? '예: 2400' : protocolId === 'field_6mwt' ? '예: 480' : ''} className={inputCls} data-testid="cardio-distance-input" />
              </label>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">평균 와트
                <input inputMode="numeric" value={resultInputs.power} onChange={(e) => setResultInputs((s) => ({ ...s, power: e.target.value.replace(/\D+/g, '') }))} className={inputCls} />
              </label>
            </div>
            {protocol?.needsHrAfter && (
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">{protocolId === 'field_step' ? '종료 5초 뒤 15초 맥박×4(bpm)' : '종료 직후 심박(15초 맥박×4, bpm)'} — 밴드가 있으면 비워 둬도 자동 사용
                <input inputMode="numeric" value={resultInputs.hrAfter} onChange={(e) => setResultInputs((s) => ({ ...s, hrAfter: e.target.value.replace(/\D+/g, '').slice(0, 3) }))} placeholder="예: 128" className={inputCls} data-testid="cardio-hrafter-input" />
              </label>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">트레이너 확인 VO2max(선택)
                <input inputMode="decimal" value={resultInputs.confirmed} onChange={(e) => setResultInputs((s) => ({ ...s, confirmed: e.target.value.replace(/[^\d.]/g, '') }))} className={inputCls} />
              </label>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">다른 곳 실측 VO2max(있을 때만)
                <input inputMode="decimal" value={resultInputs.reference} onChange={(e) => setResultInputs((s) => ({ ...s, reference: e.target.value.replace(/[^\d.]/g, '') }))} className={inputCls} />
              </label>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">실측값(병원·연구실 호흡가스 검사)을 넣어 두면 다음 측정부터 이 회원의 추정값을 그 비율로 보정합니다.</p>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">메모
              <input value={resultInputs.note} onChange={(e) => setResultInputs((s) => ({ ...s, note: e.target.value.slice(0, 300) }))} placeholder="컨디션, 특이사항" className={inputCls} />
            </label>
          </div>

          {!member && <p className="text-[11px] text-slate-500 dark:text-slate-400">회원을 고르지 않아 저장하지 않습니다. 측정 화면에서 회원을 먼저 고른 뒤 다시 측정해 주세요.</p>}
          {saveState.state === 'saving' && member && (
            <p className="text-xs font-bold text-amber-700 dark:text-amber-300">저장 중… 저장 위치: 결과리포트 → {memberLabel} → AI 측정 이력 → 심폐지구력(VO2max)</p>
          )}
          {saveState.state === 'saved' && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">✓ {memberLabel} 측정 이력에 저장했습니다(1초 단위 원본 포함).</p>
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                저장 위치: 결과리포트 → {memberLabel} 선택 → AI 측정 이력 → 심폐지구력(VO2max)
              </p>
              {onViewInReport && !member?.isVirtual && (
                <button type="button" onClick={onViewInReport} data-testid="cardio-view-report"
                  className="w-full rounded-xl border-2 border-amber-400 bg-amber-50 py-2.5 text-sm font-black text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                  결과리포트에서 저장된 기록 보기 →
                </button>
              )}
            </div>
          )}
          {saveState.state === 'saved' && <ResaveBar resave={resave} onResave={doResave} testId="cardio-resave" />}
          {saveState.error && <p className="text-xs font-bold text-red-600 dark:text-red-400">{saveState.error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={reset} disabled={saveState.state === 'saving'} className="rounded-xl border-2 border-slate-300 dark:border-slate-600 py-3 text-sm font-bold text-slate-700 dark:text-slate-200 disabled:opacity-50">
              {saveState.state === 'saved' || !member ? '새 측정' : '버리고 새 측정'}
            </button>
            {member && onSave && saveState.state !== 'saved' ? (
              <button onClick={save} disabled={saveState.state === 'saving'} className="rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950 disabled:opacity-40" data-testid="cardio-save">
                {saveState.state === 'saving' ? '저장 중…' : saveState.state === 'error' ? '다시 저장' : `${memberLabel} 기록에 저장`}
              </button>
            ) : <span />}
          </div>
          {saveState.state === 'saved' && savedRecord && (
            <div className="pt-2">
              <CardioReportSheet report={savedRecord} member={member} previous={prevForSaved} onMessage={setReportMsg} />
              {reportMsg && <p className="mt-2 text-center text-[11px] font-bold text-slate-500">{reportMsg}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const CARDIO_SERIES_MAX_SEC_FOR_VIEW = 3600;
