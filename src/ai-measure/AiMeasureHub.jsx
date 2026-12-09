// ai-measure/AiMeasureHub.jsx
// AI 측정 허브. 메뉴를 고르면 해당 모듈만 lazy 로드해 구동한다(필요 기능만).
import { useState, useEffect, useRef, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { isGaitStorable, isSprintStorable } from './core/saveGuards';
import { useNavigate } from 'react-router-dom';
import { MEASURE_MENUS, groupMeasureMenus } from './registry';
import { getRecognitionSnapshot, resetRecognition } from './core/recognitionStats';
// [측정 오류 줄이기 2026-11-16] 촬영 품질 신호등·저장 직전 품질 등급·촬영 기준 안내
import { getCaptureSummary, getCaptureSnapshots, resetCaptureQuality, setCaptureMenu, assessMeasureQuality, QUALITY_KO } from './core/captureQuality';
import CaptureReadinessBar from './CaptureReadinessBar.jsx';
import CaptureGuideStrip, { CAMERA_MEASURE_IDS, TIMING_MEASURE_IDS } from './CaptureGuideStrip.jsx';
import MeasureHowToPopup from './menus/MeasureHowToPopup';
import { store, aiStore, makeGuestId } from '../demoData';
import { buildResavePatch } from './core/resave';
import { todayYMD } from '../utils/dates';
import { useAuth } from '../contexts/AuthContext';
import { scopeMembersToTrainer, sortByName } from '../utils/memberList';
// [트레이너 본인 기록 2026-11-11] 트레이너도 본인을 측정 대상으로 고를 수 있게 한다.
import { withTrainerSelfSubjects } from '../utils/trainerSelf';
import { buildRomPostureIntegration, pickLinkedPostureReport } from './core/romPostureIntegration';
import { buildCrossMeasureIntegration, mergeIntegratedAssessment } from './core/crossMeasureContext';
import { sanitizeReportPayload } from './core/unifiedReport';
import { saveUnifiedReport } from '../services/unifiedReportStore';
import { useHardwareBack } from './core/useHardwareBack';
import { useLockPortrait } from './core/useLockPortrait';
import { consumePendingVoiceTarget, setPendingVoiceTarget } from '../voice/pendingVoiceTarget';
import { buildMemberTestRecommendations } from './core/memberTestRecommendation';
import { isBroadJumpReport } from './core/memberTestRecommendation';
import MemberTestRecommendationPanel from '../components/ai/MemberTestRecommendationPanel';
import MeasureProtocolPanel from '../components/ai/MeasureProtocolPanel';
import { loadMeasureEntries } from '../services/measureHistoryService';
import { normalizeIntake } from './core/memberIntake';
import { saveSafetyOverride, clearSafetyOverride } from './core/safetyOverride';
// [사람찾기 추가 2026-09-17] Report.jsx/MemberDetail.jsx와 동일한 검색형 회원 선택기.
// 회원 수가 많아지면 드롭다운 스크롤보다 이름/초성/전화 뒤4자리 검색이 훨씬 빠르다.
import MemberPicker from '../components/common/MemberPicker';
// [한발멀리뛰기 추가 2026-09-16] '제자리멀리뛰기' 탭의 세부종류 선택 제한에 사용.
import { BROAD_JUMP_SUBTYPES, VERTICAL_JUMP_SUBTYPES } from './core/jumpTypes';

export default function AiMeasureHub() {
  const { user } = useAuth();
  const navigate = useNavigate();
  // 트레이너 모드: 담당 회원만 / 모든 회원은 가나다 순으로 노출.
  const [members] = useState(() => withTrainerSelfSubjects(sortByName(scopeMembersToTrainer(store.getMembers(), user)), user, store.getTrainers()));
  const [memberId, setMemberId] = useState('');
  // [저장 확인 팝업 2026-11-13] 측정이 끝나 저장하려 할 때 '저장하시겠습니까?'를 먼저 묻는다.
  //  모든 측정 화면이 handleSave 한 곳으로 저장하므로 여기서 한 번만 걸면 1~15번 전부 적용된다.
  //  (네이티브 confirm 은 카메라 오버레이 위에서 화면을 멈추므로 화면 안 팝업을 쓴다.)
  const [savePrompt, setSavePrompt] = useState(false);
  const savePromptResolve = useRef(null);
  // [측정 품질 2026-11-16] 저장을 묻는 순간의 품질 등급(카메라 측정만). 낮으면 '다시 측정 권장'을 함께 띄운다.
  const [saveQuality, setSaveQuality] = useState(null);
  const currentQuality = () => (CAMERA_MEASURE_IDS.has(active?.id)
    ? assessMeasureQuality({
      recognition: getRecognitionSnapshot(),
      capture: getCaptureSummary(),
      timing: TIMING_MEASURE_IDS.has(active?.id),
    })
    : null);
  const askSaveConfirm = () => new Promise((resolve) => {
    savePromptResolve.current?.(false);
    savePromptResolve.current = resolve;
    // 품질 계산이 어떤 이유로든 실패해도 '저장하시겠습니까?' 창은 반드시 띄운다(예외가 나면 창이 안 떠 저장이 멈췄다).
    let q = null;
    try { q = currentQuality(); } catch (e) { q = null; }
    setSaveQuality(q);
    setSavePrompt(true);
  });
  const answerSavePrompt = (yes) => {
    setSavePrompt(false);
    const resolve = savePromptResolve.current;
    savePromptResolve.current = null;
    resolve?.(yes);
  };
  const [heightOverrides, setHeightOverrides] = useState({});
  const [active, setActive] = useState(null); // 선택된 메뉴 객체
  // [측정 조합 2026-12-07] 조합 패널에서 단계를 눌러 들어온 경우의 초기 선택(점프 세부 종류·다리)과 안내 문구
  const [protocolStart, setProtocolStart] = useState(null);
  const [protocolEntries, setProtocolEntries] = useState([]);
  const [protocolEntriesLoading, setProtocolEntriesLoading] = useState(false);
  // 회원 미선택 시 입력하는 '미등록회원(게스트)' 신체정보. 측정 데이터만 저장되며,
  // 측정 묶음마다 고유 guest id 로 개인별 분리 저장된다(회원 등록은 하지 않음).
  const [virtual, setVirtual] = useState({ sex: '', birthDate: '', height: '', weight: '' });
  // 현재 미등록회원 측정 묶음의 고유 id. 측정 진입 시 발급되어 그 한 사람의
  // 여러 면/여러 항목이 같은 id 로 묶인다. 새 미등록회원은 새 id 를 받는다.
  const [guestId, setGuestId] = useState(null);
  // [2607-2] 미등록회원 신체정보 접기/펴기 — 기본은 접힘(홈 화면 간소화).
  // 입력값이 있으면 접힌 상태에서도 헤더에 요약이 남아 상태를 알 수 있다.
  const [guestOpen, setGuestOpen] = useState(false);
  const [testRecommendation, setTestRecommendation] = useState(null);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [recommendationError, setRecommendationError] = useState('');
  // 사유 입력 해제를 저장하면 올려서 추천을 다시 계산한다(members 는 최초 1회 스냅샷이라 따로 신호가 필요).
  const [overrideTick, setOverrideTick] = useState(0);

  const baseMember = members.find(m => m.id === memberId);
  // 회원의 최근 신체기록에서 키·몸무게를 자동 연동
  const realMember = baseMember ? (() => {
    const records = store.getBodyRecords(baseMember.id) || [];
    const byRecent = [...records].sort((a, b) =>
      String(b.recordedAt).localeCompare(String(a.recordedAt)));
    const latestHeight = byRecent.find(r => r.height)?.height ?? null;
    const latestWeight = byRecent.find(r => r.weight != null)?.weight ?? null;
    return {
      ...baseMember,
      height: heightOverrides[baseMember.id] || baseMember.height || latestHeight || null,
      // 점프 파워(Sayers) 계산에 쓰는 체중 자동 연동 (신체정보 → 측정)
      weight: baseMember.weight ?? latestWeight ?? null,
    };
  })() : null;

  // 미등록회원(게스트) 객체: 신체정보 입력이 하나라도 있으면 구성.
  // id 는 측정 묶음별 고유 guest id(guestId). 아직 미발급이면 null 로 두고,
  // 저장 시점(handleSave)에 확정 발급해 '표시된 id = 저장된 id' 를 보장한다.
  const virtualMember = (() => {
    const hasAny = virtual.sex || virtual.birthDate || virtual.height || virtual.weight;
    if (!hasAny) return null;
    return {
      id: guestId, // 측정 진입(openMenu) 시 발급됨. null 이면 저장 직전 확정 발급.
      isVirtual: true,
      name: '미등록회원',
      sex: virtual.sex || null,
      gender: virtual.sex || null,
      birthDate: virtual.birthDate || null,
      height: virtual.height ? Number(virtual.height) : null,
      weight: virtual.weight ? Number(virtual.weight) : null,
    };
  })();

  // 측정에 실제로 넘겨줄 유효 회원: 실제 회원 우선, 없으면 미등록회원.
  const member = realMember || virtualMember;

  const rememberMemberHeight = async (heightCm) => {
    if (!member || !heightCm) return;
    setHeightOverrides(prev => ({ ...prev, [member.id]: heightCm }));
    if (member.isVirtual) return; // 미등록회원은 신체기록 영구 저장 생략(측정 데이터만)
    // 신체정보에 키가 전혀 없을 때만 영구 저장(중복 기록 방지) → 다음부터 안 물어봄
    try {
      const recs = store.getBodyRecords(member.id) || [];
      const hasHeight = recs.some(r => r.height);
      if (!hasHeight && typeof store.addBodyRecord === 'function') {
        await store.addBodyRecord(member.id, {
          recordedAt: new Date().toISOString().slice(0, 10),
          height: Number(heightCm),
          note: '점프 측정 시 자동 입력',
        });
      }
    } catch (e) { /* 저장 실패해도 세션 오버라이드로 동작 */ }
  };

  // [재저장 2026-12-02] 11·12번 심폐지구력·시니어·PAPS 는 저장 뒤에 고친 거리·횟수·메모를 같은 세션에 덮어쓴다.
  const handleUpdate = async (sessionId, record) => {
    const mid = member?.id || guestId;
    if (!mid || !sessionId) throw new Error('저장된 기록을 찾을 수 없습니다.');
    const old = (aiStore.getSessions(mid) || []).find((x) => x.id === sessionId);
    return aiStore.updateSession(mid, sessionId, buildResavePatch(old?.data, record));
  };

  // 측정 저장 — 실제 회원이든 미등록회원이든 '모든 측정 유형'에서 저장·출력된다.
  //  • 실제 회원: 회원 측정이력(ai) + 분석 리포트 컬렉션에 누적.
  //  • 미등록회원: members 등록 없이 측정 데이터만 개별 guest id(__mid)로 분리 저장.
  const handleSave = async (data) => {
    if (!member) { alert('회원을 선택하거나, 미등록회원 신체정보를 입력해 주세요.'); return; }
    // 신체정보(1번)는 화면에서 이미 확인(onConfirmSave)한 뒤 호출하므로 여기서 다시 묻지 않는다.
    if (active.id !== 'body' && !(await askSaveConfirm())) {
      // 화면들이 '저장 실패'로 보여 다시 저장 버튼을 쓸 수 있게 오류로 돌려준다(저장 안 함).
      throw new Error('저장하지 않았습니다. 저장하려면 저장 버튼을 다시 눌러 주세요.');
    }
    // 보행 분석은 컴포넌트가 자체 저장 상태 UI(저장 중/✓/실패)를 표시하므로
    // alert 없이 에러를 그대로 throw 해 컴포넌트가 처리하게 한다.
    const isGait = active.id === 'gait';
    // [제자리멀리뛰기(SBJ) 탭 분리 2026-09-16] 'broadjump'는 화면(탭)만 분리했을
    // 뿐 저장 방식은 'jump'와 완전히 같다(gait_reports에 kind:'jump' +
    // jumpSubType:'sbj'로 저장 — JumpAnalysisHub.jsx가 기존 5종과 동일하게
    // report.jumpSubType을 이미 채워 넘긴다). 여기서 isJump에 안 넣으면 아래
    // 'if (isJump && ...)' 저장 분기를 안 타서 SBJ 측정이 세션 로그에만 남고
    // 전용 리포트 컬렉션엔 저장되지 않는 조용한 데이터 유실이 생긴다.
    const isJump = active.id === 'jump' || active.id === 'broadjump';
    const isPosture = active.id === 'posture';
    const isRom = active.id === 'rom';
    const isLifting = active.id === 'lifting';
    const isStance = active.id === 'stance';
    const isSquat = active.id === 'squat';
    const isSprint = active.id === 'sprint';
    // [심박 기록 2026-11-11] 15번(초시계) 화면의 심박 패널이 넘기는 기록. 패널이 저장 상태
    //  (저장 중/✓/실패)를 직접 보여주므로 lifting·stance 처럼 alert 없이 세션을 돌려준다.
    const isHeartRate = active.id === 'timer' && data?.kind === 'heart_rate';
    // [11번 심폐지구력 2026-11-12] 화면이 저장 상태를 직접 보여주므로 alert 없이 세션을 돌려준다.
    const isCardio = (active.id === 'cardio' || active.id === 'cardio_field') && data?.kind === 'cardio_test';
    // [시니어 테스트 2026-11-24] 화면이 저장 상태를 직접 보여주므로 cardio 와 같이 alert 없이 세션을 돌려준다.
    const isSenior = active.id === 'senior' && data?.kind === 'senior_test';
    // [PAPS 2026-11-25] 시니어와 같은 저장 흐름(화면이 저장 상태를 직접 표시).
    const isPaps = active.id === 'paps' && data?.kind === 'paps_test';
    // [스페셜 테스트 2026-12-09] 시니어·PAPS 와 같은 저장 흐름(화면이 저장 상태를 직접 표시). 전용 리포트 컬렉션 없이 세션에만 저장.
    const isSpecial = active.id === 'special' && data?.kind === 'special_test';

    // 측정 정직성: 미등록회원인데 guest id 가 아직 없으면 저장 직전 확정 발급
    // (null __mid 로 저장되어 데이터가 유실/혼합되는 것을 방지). 같은 측정 묶음은
    // 이미 발급된 id 를 그대로 사용한다.
    let saveMid = member.id;
    if (member.isVirtual && !saveMid) {
      saveMid = guestId || makeGuestId();
      setGuestId(saveMid);
    }

    // 미등록회원이면 모든 저장 페이로드에 신체정보를 동봉(리포트 출력·해석에 사용).
    const memberRef = { id: saveMid, name: member.name, isVirtual: member.isVirtual === true };
    const virtualBody = member.isVirtual ? {
      sex: member.sex || null,
      gender: member.gender || null,
      birthDate: member.birthDate || null,
      heightCm: member.height || null,
      weightKg: member.weight || null,
      isVirtualMember: true,
    } : {};

    let saveFailed = false;
    try {
      let enrichedData = data;
      let linkedPostureReportId = data?.basic_info?.linkedPostureReportId || data?.linkedPostureReportId || '';
      let postureReports = null;
      if (isRom) {
        postureReports = await aiStore.ensurePostureReports(saveMid);
        const linkedPostureReport = pickLinkedPostureReport(postureReports, linkedPostureReportId);
        const romPostureIntegration = buildRomPostureIntegration({ romReport: data, postureReport: linkedPostureReport });
        linkedPostureReportId = romPostureIntegration?.posture_context?.sourceReportId || linkedPostureReportId;
        enrichedData = romPostureIntegration ? { ...data, ...romPostureIntegration } : data;
      }

      // sprint 는 실시간/업로드 모두 sprintAgility.js SprintTracker.finalize()가
      // report.kind 에 'sprint'|'agility' 를 이미 채워 넘겨준다 — crossMeasureContext.js
      // buildProblemFocus() 가 이 두 kind 를 그대로 분기 판정에 쓰므로 그대로 전달한다.
      const measurementKind = isPosture ? 'posture' : isRom ? 'rom' : isJump ? 'jump' : isGait ? 'gait'
        : isSprint ? (data?.kind === 'agility' ? 'agility' : 'sprint') : '';
      if (measurementKind) {
        const [allPostureReports, romReports, gaitReports] = await Promise.all([
          postureReports ? Promise.resolve(postureReports) : aiStore.ensurePostureReports(saveMid),
          aiStore.ensureRomReports(saveMid),
          aiStore.ensureGaitReports(saveMid),
        ]);
        const crossIntegration = buildCrossMeasureIntegration({
          kind: measurementKind,
          report: enrichedData,
          postureReports: allPostureReports,
          romReports,
          gaitReports,
        });
        if (crossIntegration) {
          enrichedData = {
            ...enrichedData,
            measurement_role: crossIntegration.measurement_role,
            problem_focus: crossIntegration.problem_focus,
            cross_measure_context: crossIntegration.cross_measure_context,
            integrated_assessment: mergeIntegratedAssessment(enrichedData?.integrated_assessment, crossIntegration.integrated_assessment),
          };
        }
      }
      // [2026-10] 측정 인식률: 이 측정 동안 주요 관절이 또렷이 인식된 프레임 비율을 리포트에 함께 저장.
      //  (판정에는 쓰지 않고 이력 화면의 '측정 인식률' 표시에만 쓴다. 프레임이 없으면 저장 안 함.)
      const recognition = getRecognitionSnapshot();
      if (recognition && enrichedData && typeof enrichedData === 'object' && !Array.isArray(enrichedData)) {
        enrichedData = { ...enrichedData, recognition };
      }
      // [측정 품질 2026-11-16] 촬영 조건 요약(전신 비율·프레임 속도·화질·CPU/GPU)과 품질 등급을 함께 저장 —
      //  리포트 상단에 '측정 품질'로 표시해, 값이 틀어졌을 때 촬영 문제인지 바로 알 수 있게 한다.
      const capture = CAMERA_MEASURE_IDS.has(active.id) ? getCaptureSummary() : null;
      const quality = currentQuality();
      if ((capture || quality) && enrichedData && typeof enrichedData === 'object' && !Array.isArray(enrichedData)) {
        enrichedData = { ...enrichedData, ...(capture ? { capture } : {}), ...(quality ? { quality } : {}) };
      }
      // [측정 사진 2026-11-23] 전·후 비교 확인용 작은 사진 최대 2장(시작·중간, 240px). 영상은 로컬 보관이라 이것만 리포트에 남긴다.
      const snapshots = CAMERA_MEASURE_IDS.has(active.id) ? getCaptureSnapshots() : [];
      if (snapshots.length && enrichedData && typeof enrichedData === 'object' && !Array.isArray(enrichedData)) {
        enrichedData = { ...enrichedData, snapshots };
      }
      // [2026-10-25] 1RM/VBT/스탠스/스쿼트도 undefined·Blob 을 걸러 저장한다.
      //  (Firestore setDoc 은 undefined 필드를 거부 → 저장 실패)
      let storableData = (measurementKind || isLifting || isStance || isSquat || isCardio || isSenior || isPaps || isSpecial)
        ? sanitizeReportPayload(enrichedData) : enrichedData;
      const saveUnifiedCopy = async (savedReport, reportType) => {
        try {
          await saveUnifiedReport({
            userId: saveMid,
            reportId: savedReport?.id,
            report: savedReport,
            reportType,
            member: memberRef,
          });
        } catch (error) {
          console.warn('[AiMeasureHub] unified report save skipped:', error?.code || error?.message);
        }
      };

      // [2026-10] 무효 점프(valid !== true)는 세션도 전용 리포트도 저장하지 않는다.
      //  이전에는 세션만 저장되고 전용 리포트는 빠진 채 아래 alert 로 떨어졌다(이력 불일치).
      // [2026-11-16 변경] 대표님 요청: 이상 데이터여도 일단 기록은 남긴다. 차단 대신 '확인 필요' 표시만 붙인다.
      if (isJump && storableData?.valid !== true) {
        storableData = { ...storableData, needsReview: true };
      }
      // [2026-10] 보행·스프린트도 같은 원칙: 무효(보행 metrics.valid) / 불가능한 값(반응 50ms 미만·2초 초과)은 저장하지 않는다.
      if (isGait && !isGaitStorable(storableData)) {
        storableData = { ...storableData, needsReview: true };
      }
      if (isSprint && !isSprintStorable(storableData)) {
        storableData = { ...storableData, needsReview: true };
      }

      // 측정이력(ai): 실제 회원은 회원 id, 미등록회원은 개별 guest id 로 저장.
      const savedSession = await aiStore.addSession(saveMid, {
        menu: active.id === 'cardio_field' ? 'cardio' : active.id, // 필드용(12번)도 11번과 같은 'cardio' 기록으로 저장
        menuTitle: active.title,
        recordedAt: todayYMD(), // CV-A: 로컬 날짜
        recordedAtFull: new Date().toISOString(),
        isVirtual: member.isVirtual === true,
        ...virtualBody,
        data: storableData,
      });
      // 보행/점프 분석은 전용 컬렉션(gait_reports)에도 정량 리포트를 추가 저장 → 회차별 비교.
      //  linkedSessionId: 위에서 저장한 세션과 명시적으로 연결(측정이력↔전용리포트 매칭이
      //  measuredAt 우연 일치에 기대지 않도록 — 두 저장이 별도 시각에 찍혀 어긋날 수 있다).
      // [2026-10] 세션 저장 뒤 전용 리포트 저장이 실패하면 세션만 남지 않도록 세션을 되돌린다.
      const withRollback = async (fn) => {
        try { return await fn(); } catch (err) {
          try { await aiStore.deleteSession(saveMid, savedSession.id); } catch (rbErr) {
            console.warn('[AiMeasureHub] 세션 롤백 실패:', rbErr?.code || rbErr?.message);
          }
          throw err;
        }
      };
      if (isGait) {
        const saved = await withRollback(() => aiStore.addGaitReport({ ...virtualBody, ...storableData, kind: 'gait', member: memberRef, linkedSessionId: savedSession.id }));
        await saveUnifiedCopy(saved, 'gait');
        return saved;
      }
      if (isJump) {
        const saved = await withRollback(() => aiStore.addGaitReport({ ...virtualBody, ...storableData, kind: 'jump', member: memberRef, linkedSessionId: savedSession.id }));
        await saveUnifiedCopy(saved, 'jump');
        return saved;
      }
      // sprint(5m/10m)·agility(5-0-5) — gait_reports 컬렉션 공유(jump와 동일 패턴).
      // SprintLiveAnalysis.jsx/SprintUploadAnalysis.jsx 둘 다 saveState UI를 자체
      // 보유하므로(gait와 동일) alert 없이 저장된 리포트를 그대로 반환한다.
      if (isSprint) {
        const saved = await withRollback(() => aiStore.addGaitReport({ ...virtualBody, ...storableData, kind: measurementKind, member: memberRef, linkedSessionId: savedSession.id }));
        await saveUnifiedCopy(saved, measurementKind);
        return saved;
      }
      if (isPosture) {
        const saved = await withRollback(() => aiStore.addPostureReport({ ...virtualBody, ...storableData, kind: 'posture', member: memberRef, linkedSessionId: savedSession.id }));
        await saveUnifiedCopy(saved, 'posture');
        return saved;
      }
      if (isRom) {
        const saved = await withRollback(() => aiStore.addRomReport({
          ...virtualBody,
          ...storableData,
          kind: 'rom',
          member: memberRef,
          linkedSessionId: savedSession.id,
          basic_info: {
            ...(storableData?.basic_info || {}),
            memberId: saveMid,
            trainerId: user?.trainerId || user?.id || '',
            createdAt: new Date(),
            linkedPostureReportId,
          },
        }));
        await saveUnifiedCopy(saved, 'rom');
        // 회원 신체기록에 최신 ROM 요약 남기기(실회원만). 미등록회원은 프로필이
        // 없으므로 생략. 실패해도 리포트 저장 자체는 성공으로 둔다(부가 기록).
        if (!member.isVirtual && data?.romBodySummary && typeof store.addRomSummaryToBody === 'function') {
          try {
            await store.addRomSummaryToBody(saveMid, {
              ...data.romBodySummary,
              recordedAt: todayYMD(),
              reportId: saved?.id || '',
              note: `AI ROM 측정 요약${data.romBodySummary.movement ? ` · ${data.romBodySummary.movement}` : ''}`,
            });
          } catch (bErr) {
            console.warn('[AiMeasureHub] ROM 신체기록 요약 저장 생략:', bErr?.code || bErr?.message);
          }
        }
        return saved;
      }
      // 바벨 리프팅(VBT·1RM·역도): addSession(위)이 이미 세션 저장 + 통합 리포트
      //  미러링(inferReportType)까지 처리한다. 여기서는 저장된 세션을 그대로 돌려줘
      //  BarbellLiftingHub 가 리포트(A4)로 전환하게 한다.
      if (isLifting) {
        return savedSession;
      }
      // [2026-08-27] "SLST 평가가 정상적으로 마무리되지 않고 리포트가 안 나온다"
      // 버그 원인 — 한다리서기(stance)·오버헤드 딥 스쿼트(squat)는 gait/jump/
      // posture/rom/lifting과 달리 이 분기들 어디에도 안 걸려 아래 alert()까지
      // 떨어지고 있었다. 두 화면 모두 풀스크린 카메라 오버레이 위에서 "측정→
      // 기록 확인→리포트"를 이 컴포넌트(handleSave) 호출 하나로 이어가는 구조라,
      // 여기서 뜨는 네이티브 alert()가 JS 스레드를 막아버려(사용자가 눈치 못 채면)
      // 확인 화면이 리포트로 못 넘어가는 것처럼 보였다. lifting과 동일하게 alert
      // 없이 저장된 세션을 그대로 반환한다(호출부 StanceAnalysisHub.jsx/
      // SquatAnalysisHub.jsx의 persist()가 이 결과를 merge해 리포트를 띄운다).
      if (isStance || isSquat) {
        return savedSession;
      }
      if (isHeartRate || isCardio || isSenior || isPaps) {
        return savedSession;
      }
      if (isSpecial) return savedSession; // 화면이 저장 상태를 직접 표시 — alert 없이 세션 반환
      alert(member.isVirtual ? '미등록회원 측정이 저장되었습니다.' : '측정이 저장되었습니다.');
    } catch (e) {
      saveFailed = true;
      // [2026-10-25] 바벨·스탠스·스쿼트도 전파한다. 예전엔 alert 후 undefined 를 반환해
      //  호출부가 '저장 성공'으로 오인하고 리포트로 넘어가 기록이 유실됐다.
      if (isGait || isJump || isPosture || isRom || isSprint || isLifting || isStance || isSquat) throw e; // 컴포넌트 saveState='error' 로 표시되게 전파
      if (isHeartRate || isCardio || isSenior || isPaps) throw e; // 심박 패널·15번 화면이 '저장 실패'를 직접 표시
      if (isSpecial) throw e; // 스페셜 테스트 화면이 '저장 실패'를 직접 표시
      alert('저장에 실패했습니다. 네트워크 확인 후 다시 시도하세요.\n' + (e?.message || ''));
    } finally {
      // 저장에 성공했을 때만 인식률 집계를 비운다(실패 후 재시도하면 같은 측정 값을 다시 쓴다).
      if (!saveFailed) { resetRecognition(); resetCaptureQuality(); }
    }
  };

  // ── AI 측정·분석 사용 중 화면 자동 회전 방지(세로 고정) ──
  //  네이티브 잠금이 되면 그대로 세로 고정. 안 되는 브라우저에서 가로가 되면
  //  isPortraitBlocked=true → 아래에서 "세로로 돌려주세요" 안내를 덮는다.
  // [가로모드 메뉴 예외 2026-09-07] registry.js에 orientation:'landscape'로 표시된
  // 메뉴(현재 스프린트)가 열려있는 동안은 전역 세로고정을 끈다 — 트랙 전체를 담으려면
  // 가로가 맞고, 세로 고정 훅이 켜진 채로는 SprintLiveAnalysis.jsx 자체의 "가로로
  // 돌려주세요" 안내와 정반대로 충돌해(자동회전 꺼진 기기에서 세로고정 오버레이가
  // 덮어써버림) 가로 화면을 못 쓰게 된다. id를 하드코딩하지 않고 registry 필드를
  // 보는 이유는 앞으로 가로가 필요한 측정이 늘어도 이 줄을 안 고치기 위해서다.
  // 나머지(보행/점프/자세/ROM 등)는 원래대로 세로 기준 레이아웃이라 계속 세로 고정.
  // [가로 허용 2026-11-12] orientation:'any'(신체정보·전/후 비교·영상 확인·일반 녹화·초시계)는
  //  세로·가로 모두 허용. 메뉴 목록 화면도 고정하지 않는다 — 가로로 쓰던 메뉴에서 '← 메뉴'로
  //  나왔을 때 "세로로 돌려주세요"가 덮이지 않게. 카메라 판정 측정(2~6, 8~10)만 세로 고정.
  const needsPortrait = Boolean(active) && active.orientation !== 'landscape' && active.orientation !== 'any';
  const isPortraitBlocked = useLockPortrait(needsPortrait);

  // ── 폰(브라우저) 뒤로가기 연동 ──
  // 측정 메뉴가 열려 있으면(active) 폰 뒤로가기 = 허브(메뉴 목록)로 복귀.
  // (하위 모듈의 더 깊은 화면은 각 모듈이 자체적으로 useHardwareBack 을 쓴다.)
  useHardwareBack(!!active, () => { setActive(null); if (member?.isVirtual) setGuestId(null); });

  // ── [항목 1] 신체 정보 탭 ↔ 각 측정 탭 연동(미등록회원) ──
  // '신체 정보' 탭에서 입력한 키·몸무게(및 성별·생년월일)를 허브의 미등록회원
  // 신체정보(virtual)에 반영한다. 그러면 자세·ROM·점프·리프팅 등 다른 측정 탭이
  // 같은 미등록회원의 키/체중/성별을 그대로 사용해 계산·리포트에 연동된다.
  //  (실제 회원은 store 신체기록으로 이미 연동되므로 이 경로를 쓰지 않는다.)
  const applyGuestBodyInfo = (patch) => {
    if (!patch) return;
    const next = {};
    if (patch.height != null && patch.height !== '') next.height = String(patch.height);
    if (patch.weight != null && patch.weight !== '') next.weight = String(patch.weight);
    if (patch.sex) next.sex = patch.sex;
    if (patch.birthDate) next.birthDate = patch.birthDate;
    if (Object.keys(next).length === 0) return;
    setVirtual((v) => ({ ...v, ...next }));
    // 측정 진행 중이 아니면 guest id 는 다음 측정에서 새로 발급되도록 둔다.
  };

  // 측정 메뉴 진입. 미등록회원(실제 회원 미선택 + 신체정보 입력)이면 이 측정 묶음용
  // 고유 guest id 를 1회 발급해, 같은 사람의 여러 면/항목이 한 id 로 묶이게 한다.
  const openMenu = (menu, start = null) => {
    setProtocolStart(start);
    const hasGuestInfo = !realMember && (virtual.sex || virtual.birthDate || virtual.height || virtual.weight);
    if (hasGuestInfo) setGuestId((prev) => prev || makeGuestId());
    setActive(menu);
  };

  // 회원 선택 변경: 실제 회원을 고르면 진행 중이던 게스트 id 는 초기화.
  const handleSelectMember = (id) => {
    setMemberId(id);
    if (id) setGuestId(null);
  };

  // 회원을 고르면 전용 리포트 + AI 세션을 함께 읽어 다음 측정 상위 3개를 계산한다.
  // 추천 순서와 안전 제한은 순수 규칙 엔진이 결정하며, 네트워크/모미 응답에 의존하지 않는다.
  // 메뉴를 바꾸면 이전 메뉴의 인식률 집계를 버린다.
  useEffect(() => { resetRecognition(); resetCaptureQuality(); setCaptureMenu(active?.id); }, [active?.id]);

  useEffect(() => {
    let cancelled = false;
    if (!memberId) {
      setTestRecommendation(null);
      setRecommendationError('');
      setRecommendationLoading(false);
      return () => { cancelled = true; };
    }

    // 해제·문진 수정은 store 쪽이 최신이므로 store 의 회원을 먼저 쓰고, 없으면(트레이너 본인 등) 목록 값을 쓴다.
    const selectedMember = (store.getMembers() || []).find((item) => item.id === memberId) || members.find((item) => item.id === memberId);
    if (!selectedMember) return () => { cancelled = true; };
    setRecommendationLoading(true);
    setRecommendationError('');

    Promise.all([
      aiStore.ensureSessions(memberId),
      aiStore.ensurePostureReports(memberId),
      aiStore.ensureRomReports(memberId),
      aiStore.ensureGaitReports(memberId),
    ]).then(([sessions, postureReports, romReports, gaitReports]) => {
      if (cancelled) return;
      const bodyRecords = store.getBodyRecords(memberId) || [];
      const sessionReports = (menu) => (sessions || [])
        .filter((session) => session?.menu === menu)
        .map((session) => ({
          createdAt: session.recordedAtFull || session.recordedAt,
          ...(session.data || {}),
        }));
      setTestRecommendation(buildMemberTestRecommendations({
        member: selectedMember,
        bodyRecords,
        reportsByKind: {
          body: bodyRecords,
          posture: postureReports,
          rom: romReports,
          gait: (gaitReports || []).filter((report) => report?.kind !== 'sprint' && report?.kind !== 'agility' && report?.kind !== 'jump' && (report?.kind === 'gait' || report?.metrics || report?.cadence)),
          jump: (gaitReports || []).filter((report) => report?.kind === 'jump' && !isBroadJumpReport(report)),
          // [2026-12-07] 추천 대상이 14개로 늘어 아래 기록도 함께 넘긴다(허브 쪽에서 빠져 있던 sprint 포함).
          sprint: (gaitReports || []).filter((report) => report?.kind === 'sprint' || report?.kind === 'agility'),
          broadjump: (gaitReports || []).filter((report) => report?.kind === 'jump' && isBroadJumpReport(report)),
          lifting: sessionReports('lifting'),
          stance: sessionReports('stance'),
          squat: sessionReports('squat'),
          cardio: sessionReports('cardio'),        // 11·12번은 같은 'cardio' 세션으로 저장됨
          cardio_field: sessionReports('cardio'),
          senior: sessionReports('senior'),
          paps: sessionReports('paps'),
        },
      }));
    }).catch((error) => {
      if (cancelled) return;
      console.warn('[AiMeasureHub] 추천 데이터 로딩 실패:', error?.code || error?.message);
      setTestRecommendation(null);
      setRecommendationError('추천 데이터를 불러오지 못했습니다. 측정 항목은 직접 선택할 수 있습니다.');
    }).finally(() => {
      if (!cancelled) setRecommendationLoading(false);
    });

    return () => { cancelled = true; };
  }, [memberId, members, overrideTick]);

  // 미등록회원 신체정보 변경. 측정 진행 전(active 없음)이면 guest id 를 리셋해
  // 다음 측정에서 새 사람으로 새 id 가 발급되게 한다(측정 중에는 유지).
  const updateVirtual = (patch) => {
    setVirtual((v) => ({ ...v, ...patch }));
    if (!active) setGuestId(null);
  };

  // [모미 신규] "모미야 OO님 점프 측정하게 해줘" 같은 음성 명령으로 이 화면에 도착했으면,
  // 지정된 회원과 측정 종류를 자동으로 선택해준다. 1회성(consumePendingVoiceTarget이 즉시 지움)이라
  // 새로고침하거나 다시 들어와도 재실행되지 않는다.
  useEffect(() => {
    const pending = consumePendingVoiceTarget();
    if (!pending) return;
    if (pending.memberName) {
      const matched = members.find((m) => m.name === pending.memberName);
      if (matched) handleSelectMember(matched.id);
    }
    if (pending.testId) {
      const menu = MEASURE_MENUS.find((m) => m.id === pending.testId && m.status === 'ready');
      if (menu) openMenu(menu);
    }
    // 마운트 시 1회만 — 의도적으로 의존성 배열을 비워둠.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 회원의 측정 기록(조합 진행 상태·교차 분석용). 허브 홈·측정 탭을 오갈 때마다 다시 읽어 방금 저장한 기록을 반영한다.
  useEffect(() => {
    let cancelled = false;
    if (!realMember?.id) { setProtocolEntries([]); return () => { cancelled = true; }; }
    setProtocolEntriesLoading(true);
    loadMeasureEntries(realMember.id)
      .then((list) => { if (!cancelled) setProtocolEntries(Array.isArray(list) ? list : []); })
      .catch(() => { if (!cancelled) setProtocolEntries([]); })
      .finally(() => { if (!cancelled) setProtocolEntriesLoading(false); });
    return () => { cancelled = true; };
  }, [realMember?.id, active?.id]);

  const startProtocolStep = (protocol, step) => {
    const menu = MEASURE_MENUS.find((m) => m.id === step.tab && m.status === 'ready');
    if (menu) openMenu(menu, { protocolId: protocol.id, step });
  };
  // 측정 탭 안에서 조합 단계를 눌렀을 때: 같은 탭이면 그 단계로 다시 시작, 다른 탭이면 그 탭을 연다.
  const startProtocolStepInTab = (protocol, step) => {
    const m = MEASURE_MENUS.find((x) => x.id === step.tab && x.status === 'ready');
    if (!m) return;
    if (active && m.id === active.id) setProtocolStart({ protocolId: protocol.id, step });
    else openMenu(m, { protocolId: protocol.id, step });
  };
  const protocolGoals = realMember ? normalizeIntake(realMember.intake).goal : [];

  // 측정 메뉴 → 허브(메뉴 목록)로 복귀. '← 뒤로' 버튼과 폰 뒤로가기 공통 경로.
  const closeActiveMenu = () => {
    setActive(null);
    if (member?.isVirtual) setGuestId(null);
  };

  // [리포트 통합 2026-08-09] "AI 측정 후 리포트 저장은 결과리포트로 이동"
  // 요청 대응 — 저장 직후 화면(비디오/사진 공유 등 다른 즉시 액션이 있는
  // 곳)에서 트레이너가 명시적으로 누르는 버튼용 콜백. 강제 리다이렉트가
  // 아니라 선택지로 두는 이유: 저장 직후 화면엔 이미 영상 저장·카카오 공유
  // 같은 그 자리에서만 할 수 있는 액션들이 있어서, 저장되자마자 무조건
  // 다른 페이지로 튕기면 그 흐름을 끊어버린다.
  const viewInReport = (openReportKind) => {
    // 결과리포트 화면의 회원 선택은 등록된 회원 목록 기준이라, 미등록회원(게스트)은
    // 애초에 그 목록에 없다 — 매칭될 수 없으므로 여기선 등록 회원만 지원한다.
    if (!member || member.isVirtual) return;
    setPendingVoiceTarget({ memberName: member.name, openReportKind });
    navigate('/report');
  };

  // 메뉴 구동 화면
  if (active && active.status === 'ready') {
    const Comp = active.component;
    // [제자리멀리뛰기(SBJ) 탭 분리 2026-09-16] 'broadjump'도 'jump'와 동일한
    // 화면(JumpAnalysisHub.jsx, 카메라 뷰)이라 같은 넓은 레이아웃을 쓴다.
    const wideMeasure = active.id === 'gait' || active.id === 'jump' || active.id === 'broadjump' || active.id === 'posture' || active.id === 'rom' || active.id === 'lifting' || active.id === 'compare' || active.id === 'imaging';
    return (
      // [가로 허용 2026-11-12] 초시계(15번)는 가로일 때 도구 | 심박 2열로 넓힌다.
      <div className={`${wideMeasure ? 'max-w-6xl' : active.id === 'timer' ? 'max-w-md landscape:max-w-4xl' : 'max-w-md'} mx-auto`}>
        {isPortraitBlocked && <RotateHint />}
        {CAMERA_MEASURE_IDS.has(active.id) && <CaptureReadinessBar />}
        {CAMERA_MEASURE_IDS.has(active.id) && <CaptureGuideStrip menuId={active.id} />}
        <MeasureHowToPopup menuId={active.id} />
        {protocolStart && (
          <p data-testid="protocol-start-hint" className="mb-2 rounded-xl border border-cyan-500/30 bg-cyan-500/5 px-3 py-2 text-xs font-bold text-cyan-800 dark:text-cyan-200">
            조합 측정 중 · {protocolStart.step.label}{protocolStart.step.tip ? ` — ${protocolStart.step.tip}` : ''}
          </p>
        )}
        {realMember && active.id !== 'cardio' && active.id !== 'cardio_field' && (
          <MeasureProtocolPanel mode="tab" tabId={active.id} member={realMember} entries={protocolEntries} loading={protocolEntriesLoading}
            menus={MEASURE_MENUS} onStart={startProtocolStepInTab} />
        )}
        <Suspense fallback={<div className="text-center text-slate-500 dark:text-slate-400 py-10 text-sm">모듈 로딩 중…</div>}>
          <Comp
            key={protocolStart ? `${protocolStart.protocolId}:${protocolStart.step.id}` : active.id}
            member={member}
            onSave={handleSave}
            onUpdate={handleUpdate}
            onConfirmSave={askSaveConfirm}
            onBack={closeActiveMenu}
            onMemberHeightChange={rememberMemberHeight}
            onGuestBodyInfoChange={member?.isVirtual ? applyGuestBodyInfo : undefined}
            onViewInReport={() => viewInReport(active.id === 'cardio_field' ? 'cardio' : active.id)}
            // [제자리멀리뛰기(SBJ) 탭 분리 2026-09-16, 한발멀리뛰기 추가로 일반화]
            // 'jump' 탭과 컴포넌트를 재사용하되, 이 탭에서만 세부종류 선택을
            // 수평(horizontal) 엔진 4종(SBJ+한발멀리뛰기 3방향)으로 제한한다
            // (JumpAnalysisHub.jsx allowedSubTypes 참고) — 'jump' 탭은 이 prop
            // 자체를 안 받아 기존 9종 전체 선택 그대로.
            {...((active.id === 'cardio' || active.id === 'cardio_field') && protocolStart?.step?.type === 'cardio_test'
              ? { initialMachineId: String(protocolStart.step.keys?.[0] || '').split(':')[0], initialProtocolId: String(protocolStart.step.keys?.[0] || '').split(':')[1] } : {})}
            {...((active.id === 'cardio' || active.id === 'cardio_field') && realMember ? {
              protocolStripFor: (machineId) => (
                <MeasureProtocolPanel mode="tab" tabId={active.id} machineId={machineId} member={realMember} entries={protocolEntries}
                  loading={protocolEntriesLoading} menus={MEASURE_MENUS} onStart={startProtocolStepInTab} />
              ),
            } : {})}
            {...(active.id === 'cardio' ? { venue: 'indoor' } : active.id === 'cardio_field' ? { venue: 'field' } : {})}
            {...((active.id === 'jump' || active.id === 'broadjump') && protocolStart?.step?.open ? { initialSubType: protocolStart.step.open.jumpSubType, initialLeg: protocolStart.step.open.leg || null } : {})}
            {...(active.id === 'broadjump' ? { allowedSubTypes: BROAD_JUMP_SUBTYPES } : active.id === 'jump' ? { allowedSubTypes: VERTICAL_JUMP_SUBTYPES } : {})}
          />
        </Suspense>
        {savePrompt && createPortal(
          <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" data-testid="save-confirm">
            <div className="w-full max-w-xs rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl ring-1 ring-slate-300 dark:ring-slate-700">
              <p className="text-center text-base font-black text-slate-900 dark:text-slate-100">저장하시겠습니까?</p>
              <p className="mt-1 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                {member?.isVirtual ? '미등록회원 측정 결과가 저장됩니다.' : `${member?.name || '회원'} 회원의 측정이력과 리포트에 저장됩니다.`}
              </p>
              {saveQuality && (
                <div data-testid="save-quality" className={`mt-3 rounded-xl px-3 py-2 text-left ${saveQuality.grade === 'good' ? 'bg-emerald-50 dark:bg-emerald-500/10' : saveQuality.grade === 'fair' ? 'bg-amber-50 dark:bg-amber-500/10' : 'bg-red-50 dark:bg-red-500/10'}`}>
                  <p className={`text-xs font-black ${saveQuality.grade === 'good' ? 'text-emerald-800 dark:text-emerald-200' : saveQuality.grade === 'fair' ? 'text-amber-800 dark:text-amber-200' : 'text-red-800 dark:text-red-200'}`}>
                    측정 품질 {QUALITY_KO[saveQuality.grade]} ({saveQuality.score}점){saveQuality.remeasure ? ' · 다시 측정 권장' : ''}
                  </p>
                  {saveQuality.reasons.slice(0, 3).map((r) => (
                    <p key={r} className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">· {r}</p>
                  ))}
                </div>
              )}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button onClick={() => answerSavePrompt(false)} className="rounded-xl border-2 border-slate-300 dark:border-slate-600 py-3 text-sm font-bold text-slate-700 dark:text-slate-200" data-testid="save-confirm-no">저장 안 함</button>
                <button onClick={() => answerSavePrompt(true)} className="rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950" data-testid="save-confirm-yes">저장</button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      </div>

    );
  }

  // 허브(메뉴 목록)
  return (
    <div className="space-y-5">
      {isPortraitBlocked && <RotateHint />}
      <div>
        <h1 className="text-2xl font-black tracking-tight">AI 측정 · 분석</h1>
        <p className="text-slate-500 text-sm mt-1">측정 항목을 선택하세요. 항목별로 필요한 기능만 구동됩니다.</p>
      </div>

      {/* 회원 선택 (선택 사항 — 저장하려면 필요) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">
          회원 찾기 (저장 시 필요)
        </label>
        <MemberPicker members={members} value={memberId} onChange={handleSelectMember}
          autoFocusSearch={false}
          allowNone noneLabel="선택 안 함 (미등록회원으로 측정)"
          placeholder="이름 / 초성 / 전화 뒤4자리" />

        {/* 회원 미선택 시: 미등록회원 신체정보 입력. 모든 측정에서 측정 데이터가
            개별 guest id 로 저장·출력되며, 성별 기준·체형나이 정확도를 높인다. */}
        {!realMember && (
          <div className="mt-3 border-t border-slate-200 dark:border-slate-800 pt-3">
            {/* [2607-2] 접기/펴기 헤더 — 탭하면 입력 영역이 열리고 닫힌다 */}
            <button type="button" onClick={() => setGuestOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-left"
              aria-expanded={guestOpen}>
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300/90">
                <span className={`inline-block mr-1 transition-transform ${guestOpen ? 'rotate-90' : ''}`}>▸</span>
                미등록회원 신체정보
                <span className="text-slate-500 font-normal"> (측정 데이터만 개인별로 저장 — 회원 등록 아님)</span>
              </p>
              <span className="shrink-0 rounded-full border border-slate-300 dark:border-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                {guestOpen ? '접기' : virtualMember ? '입력됨 · 펴기' : '펴기'}
              </span>
            </button>

            {/* 접힌 상태에서도 입력 요약은 유지(측정에 그대로 사용됨을 표시) */}
            {!guestOpen && virtualMember && (
              <p className="mt-2 text-[11px] text-emerald-700 dark:text-emerald-300/80">
                미등록회원으로 측정·저장합니다{virtualMember.sex ? ` · ${virtualMember.sex==='female'?'여':'남'}` : ''}
                {virtualMember.height ? ` · ${virtualMember.height}cm` : ''}
                {virtualMember.weight ? ` · ${virtualMember.weight}kg` : ''}.
              </p>
            )}

            {guestOpen && (<>
            <div className="grid grid-cols-2 gap-2 mt-2">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">성별</label>
                <div className="flex gap-1.5">
                  {[['male','남'],['female','여']].map(([val,lbl])=>(
                    <button type="button" key={val}
                      onClick={()=>updateVirtual({ sex: virtual.sex===val ? '' : val })}
                      className={`flex-1 rounded-lg text-sm font-bold border py-1.5 transition-colors
                        ${virtual.sex===val
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-300'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-500'}`}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">생년월일</label>
                <input type="date" value={virtual.birthDate}
                  onChange={e=>updateVirtual({ birthDate: e.target.value })}
                  className="input py-1.5 text-sm"/>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">키 (cm)</label>
                <input type="number" inputMode="decimal" value={virtual.height}
                  onChange={e=>updateVirtual({ height: e.target.value })}
                  placeholder="예: 170" className="input py-1.5 text-sm"/>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">몸무게 (kg)</label>
                <input type="number" inputMode="decimal" value={virtual.weight}
                  onChange={e=>updateVirtual({ weight: e.target.value })}
                  placeholder="예: 65" className="input py-1.5 text-sm"/>
              </div>
            </div>
            {virtualMember && (
              <p className="mt-2 text-[11px] text-emerald-700 dark:text-emerald-300/80">
                미등록회원으로 측정·저장합니다{virtualMember.sex ? ` · ${virtualMember.sex==='female'?'여':'남'}` : ''}
                {virtualMember.height ? ` · ${virtualMember.height}cm` : ''}
                {virtualMember.weight ? ` · ${virtualMember.weight}kg` : ''}.
                {guestId && <span className="block text-slate-500 mt-0.5">식별 ID: {guestId}</span>}
              </p>
            )}
            </>)}
          </div>
        )}
      </div>

      {realMember && (
        <MemberTestRecommendationPanel
          member={realMember}
          result={testRecommendation}
          loading={recommendationLoading}
          error={recommendationError}
          onSelect={(testId) => {
            const menu = MEASURE_MENUS.find((item) => item.id === testId && item.status === 'ready');
            if (menu) openMenu(menu);
          }}
          onOverride={async (testId, reason) => {
            await saveSafetyOverride({ store, memberId: realMember.id, testId, reason, user });
            setOverrideTick((n) => n + 1);
          }}
          onClearOverride={async (testId) => {
            await clearSafetyOverride({ store, memberId: realMember.id, testId, user });
            setOverrideTick((n) => n + 1);
          }}
        />
      )}

      <MeasureProtocolPanel mode="home" member={realMember} entries={protocolEntries} loading={protocolEntriesLoading}
        goals={protocolGoals} menus={MEASURE_MENUS} onStart={realMember ? startProtocolStep : undefined} />

      {/* [2607-3] 측정 사운드 볼륨 카드는 홈에서 제거 —
          볼륨 조절은 '초시계·메트로놈' 탭(SoundVolumeControl)에서 계속 가능 */}

      {/* 메뉴 그리드 */}
      {groupMeasureMenus().map(({ group, menus }) => (
      <section key={group.id} data-testid={`measure-group-${group.id}`} className="space-y-2">
        <div className="px-1">
          <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">{group.title}</h2>
          <p className="text-[11px] text-slate-500">{group.hint}</p>
        </div>
      <div className="grid grid-cols-2 gap-3">
        {menus.map(menu => {
          const ready = menu.status === 'ready';
          const recommendationRank = testRecommendation?.recommendations
            ?.findIndex((item) => item.id === menu.id);
          const recommended = recommendationRank >= 0;
          return (
            <button key={menu.id}
              onClick={() => ready && openMenu(menu)}
              disabled={!ready}
              className={`text-left rounded-2xl p-4 border transition
                ${ready
                  ? 'bg-white dark:bg-slate-900 border-amber-500/30 hover:border-amber-500 active:scale-[0.98]'
                  : 'bg-slate-100 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-50 cursor-not-allowed'}`}>
              <span className="text-2xl">{menu.icon}</span>
              {/* [라이트모드 2026-08-11 버그 수정] 이 <p>가 글자색 클래스 없이
                  body 상속에만 기대고 있어서, 다크모드를 끄면 body 기본
                  글자색이 어두운색으로 바뀌는데 카드 배경은 그대로 어두워서
                  제목이 안 보이던 게 원래 버그였다. */}
              <p className="font-bold text-sm mt-2 text-slate-900 dark:text-slate-100">{menu.no}. {menu.title}</p>
              <p className="text-slate-500 text-xs mt-0.5 leading-relaxed">{menu.desc}</p>
              {recommended && (
                <span className="inline-block mt-2 mr-1 text-[10px] px-2 py-0.5 rounded font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                  추천 {recommendationRank + 1}순위
                </span>
              )}
              <span className={`inline-block mt-2 text-[10px] px-2 py-0.5 rounded font-semibold
                ${ready ? 'bg-amber-500/20 text-amber-700 dark:text-amber-400' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>
                {ready ? '이용 가능' : '준비 중'}
              </span>
            </button>
          );
        })}
      </div>
      </section>
      ))}

      <p className="text-[11px] text-slate-500 leading-relaxed">
        측정 항목은 단계적으로 추가됩니다. <strong className="text-slate-700 dark:text-slate-300">이용 가능</strong> 표시된 항목만
        구동되며, <strong className="text-slate-700 dark:text-slate-300">준비 중</strong> 항목은 작동 검증 후 순차 적용됩니다.
      </p>
    </div>
  );
}

// 가로 회전 시 세로로 돌려달라는 안내(자동 회전 잠금이 불가한 브라우저 폴백).
function RotateHint() {
  return (
    <div className="ai-rotate-hint">
      <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="7" y="2" width="10" height="20" rx="2" />
        <path d="M11 18h2" />
        <path d="M3 9l2-2 2 2" />
        <path d="M5 7v3a4 4 0 0 0 4 4" />
      </svg>
      <p className="text-base font-black text-white">세로로 돌려주세요</p>
      <p className="text-sm text-slate-500 dark:text-slate-400">AI 측정·분석은 세로 화면에서 사용하세요.<br />기기를 세로로 돌리면 자동으로 계속됩니다.</p>
    </div>
  );
}
