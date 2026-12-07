// MemberDetail.jsx — v5
// ✅ 수납 관리 탭 (결제일·금액·수단·미수금)
// ✅ 신체정보 탭 (체중·체지방·근육량 누적)
// ✅ 기본정보 수정 + 세션 재등록
// ✅ 트레이너별 세션 개별 카드
import { useState, useEffect } from 'react';
import { store } from '../../demoData';
import { todayYMD, addMonthsYMD, addDaysYMD } from '../../utils/dates';
import { useAuth } from '../../contexts/AuthContext';
import MemberRegister, { ClassTypeCheckbox, SEGMENT_OPTIONS, segmentLabel } from './MemberRegister';
import MemberPicker from '../common/MemberPicker';
import AiMeasureReport     from '../ai/AiMeasureReport';
import MemberMeasureHistory from '../ai/MemberMeasureHistory';
import { METHOD_LBL, METHOD_CLR, computeMonthRates, autoRefundUsedAmount, computeRefundEstimate, refundUnitPriceBasisLabel } from '../../services/finance';
import { buildMemberSessionExpiry, computeExpirySettlement, EXPIRY_STATUS_LABEL } from '../../services/sessionExpiry';
import ExpirySettleModal from './ExpirySettleModal';
import { evaluateCondition } from '../../ai-measure/core/conditionAssessment';
import MemberIntakeForm from './MemberIntakeForm';
import { emptyIntake, normalizeIntake, isIntakeBlank, validateIntake, summarizeIntake, INTAKE_VERSION } from '../../ai-measure/core/memberIntake';
import { issueNutritionLinkCode } from '../../services/nutritionLinkService';
import { fetchNutritionSummaries, fetchNutritionFeedback, sendNutritionFeedback } from '../../services/teacherNutritionService';
import QRCode from 'qrcode';

// 영양 앱 주소 — CMS functions/_shared/cors.js의 ALLOWED_ORIGINS와 동일한 값.
// 연결코드를 이 주소의 쿼리스트링(?code=)에 실어 링크/QR 하나로 "앱 열기 + 코드
// 입력"이 한 번에 되게 한다(2026-09-22, AppGate.jsx가 ?code=를 읽어 자동 연결).
const NUTRITION_APP_URL = 'https://momgagym-nutrition.pages.dev';

const INP = "w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl px-3 py-2.5 text-sm placeholder-slate-500 focus:outline-none focus:border-amber-500";
const LBL = "block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-1.5";
const makePayForm = () => ({
  paidAt: todayYMD(),
  sessionStartDate: '',
  amount: '',
  method: 'pay',
  isUnpaid: false,
  note: '',
  trainerIds: [],
  split: [],
  methodList: [],
  sessionAdds: [],
  isReEnroll: false,
  reEnrollNo: '',
  isNew: false,
  consultTrainerId: '',
  category: 'normal',
});

export default function MemberDetail({ member:initMember, trainers, members=[], onClose, onUpdate, initialTab }) {
  const { user } = useAuth();
  // [트레이너 본인 기록 2026-11-11] 트레이너 본인 기록 대상은 회원 문서가 없으므로
  //  기본정보·세션·수납·메모 탭을 숨기고 신체정보·측정이력만 쓴다.
  const isTrainerSelf = initMember?.isTrainerSelf === true;
  const [tab, setTab]       = useState(initialTab || (isTrainerSelf ? 'body' : 'info'));
  const [member, setMember] = useState(initMember);
  const [editMode, setEdit] = useState(false);
  const [editForm, setEF]   = useState({ ...initMember });

  // 세션 추가·수납 등록·양도는 결제 기록을 새로 만들거나(addPaymentWithMemberUpdate,
  // 매 호출마다 새 id) 세션 수를 이동시키는(transferSessions) 되돌리기 번거로운 동작이라,
  // 더블탭/더블클릭으로 두 번 실행되면 결제가 중복 기록되거나 세션이 두 번 양도될 수 있다.
  // 버튼 비활성화로 재진입을 막는다(Schedule.jsx의 finalizeSchedule 이중처리 방지와 동일 원리).
  const [busy, setBusy] = useState(false);

  // 영양 앱(nutrition-cms) 연결코드 발급 — 2026-09-17 추가. 코드는 화면에만
  // 잠깐 보여주고 Firestore에는 CMS가 별도로 저장하지 않는다(서버의
  // linkCodes/{code} 문서가 10분 뒤 만료되는 것이 유일한 보관 형태).
  const [nutritionCode, setNutritionCode] = useState(null); // { code, expiresAt }
  const [nutritionCodeBusy, setNutritionCodeBusy] = useState(false);
  const [nutritionCodeError, setNutritionCodeError] = useState('');
  const [nutritionQr, setNutritionQr] = useState(''); // 연결링크 QR data URL
  const [nutritionShareState, setNutritionShareState] = useState(''); // '' | 'copied'
  const [, forceNutritionCodeTick] = useState(0);

  // expiresAt > Date.now() 비교는 렌더 시점에만 평가되므로, 다른 이유로 화면이
  // 다시 렌더링되지 않으면 10분이 지나도 코드가 계속 "사용 가능"한 것처럼
  // 보인다(트레이너가 만료된 코드를 회원에게 불러줄 위험) — 1초마다 강제로
  // 다시 렌더링해서 만료되면 버튼으로 바로 바뀌게 한다.
  useEffect(() => {
    if (!nutritionCode) return undefined;
    const id = setInterval(() => forceNutritionCodeTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [nutritionCode]);

  // 코드가 새로 발급되면 "앱 열기 + 코드 입력"을 한 번에 처리하는 링크의 QR을
  // 미리 그려둔다 — 트레이너가 코드를 불러주는 대신 화면을 보여주거나
  // 카카오톡으로 링크 하나만 보내면 되게 하기 위함(2026-09-22 추가).
  const nutritionLinkUrl = nutritionCode ? `${NUTRITION_APP_URL}/?code=${nutritionCode.code}` : '';
  useEffect(() => {
    if (!nutritionLinkUrl) { setNutritionQr(''); return undefined; }
    let cancelled = false;
    QRCode.toDataURL(nutritionLinkUrl, { width: 220, margin: 1 })
      .then((url) => { if (!cancelled) setNutritionQr(url); })
      .catch(() => { if (!cancelled) setNutritionQr(''); });
    return () => { cancelled = true; };
  }, [nutritionLinkUrl]);

  const handleIssueNutritionCode = async () => {
    setNutritionCodeBusy(true);
    setNutritionCodeError('');
    setNutritionShareState('');
    try {
      const { code, expiresInSec } = await issueNutritionLinkCode(member.id);
      setNutritionCode({ code, expiresAt: Date.now() + expiresInSec * 1000 });
    } catch (e) {
      setNutritionCodeError(e?.message || '연결코드 발급에 실패했습니다.');
    } finally {
      setNutritionCodeBusy(false);
    }
  };

  // 링크 공유 — 모바일/지원 브라우저는 카카오톡 등으로 바로 공유(Web Share API),
  // 지원 안 하면 클립보드에 복사해서 트레이너가 직접 붙여넣기만 하면 되게 한다.
  const handleShareNutritionLink = async () => {
    if (!nutritionLinkUrl) return;
    const shareText = `[몸가짐 센터] 영양 기록 앱 연결 링크입니다. 10분 안에 눌러주세요.\n${nutritionLinkUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: '몸가짐 영양 앱 연결', text: shareText, url: nutritionLinkUrl });
        return;
      } catch {
        // 공유 취소 등은 무시 — 아래 클립보드 복사로 폴백하지 않고 그냥 둔다.
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(nutritionLinkUrl);
      setNutritionShareState('copied');
      setTimeout(() => setNutritionShareState(''), 2000);
    } catch {
      setNutritionCodeError('링크 복사에 실패했습니다. 화면의 링크를 직접 선택해 복사해주세요.');
    }
  };

  // 세션 추가 (결제 동반)
  const [showAddSess,   setShowAddSess]   = useState(false);
  const [addTrainerId,  setAddTrainerId]  = useState('');
  const [addClassType,  setAddClassType]  = useState('');
  const [addCount,      setAddCount]      = useState(10);
  const [addSessDate,   setAddSessDate]   = useState(todayYMD());
  const [addSessAmount, setAddSessAmount] = useState('');     // 결제 금액(재등록 시 함께 기록)
  const [addSessMethod, setAddSessMethod] = useState('카드'); // 결제 수단
  const [addSessNoPay,  setAddSessNoPay]  = useState(false);  // 결제 없이 세션만(증정/보정)
  // 세션 직접 조정
  const [adjustTid,     setAdjustTid]     = useState(null);
  const [adjustForm,    setAdjustForm]    = useState({ remaining:0, total:0 });
  // 세션 양도 / 부분양도
  const [transferTid,   setTransferTid]   = useState(null); // 양도 출발 트레이너
  // [2026-08-10 확장] destType: 'trainer'(같은 회원, 트레이너만 변경 — 기존 동작)
  // | 'member'(다른 회원에게 양도 — 신규). toMemberId는 destType==='member'일 때만 씀.
  const [transferForm,  setTransferForm]  = useState({ toTid:'', count:1, destType:'trainer', toMemberId:'' });
  // 양도 대상으로 쓸 "신규 회원" 등록 모달(기존 MemberRegister 재사용 — 건강고지·
  // 서명 등 정식 가입 절차를 그대로 거치게 해, 양도로 만든 회원도 다른 회원과
  // 동일한 절차를 밟는다).
  const [showTransferNewMember, setShowTransferNewMember] = useState(false);

  // 수납
  const [payments,     setPayments]    = useState([]);
  const [showAddPay,   setShowAddPay]  = useState(false);
  const [payForm,      setPayForm]     = useState(makePayForm);

  // 신체정보
  const [bodyRecords,  setBodyRecords] = useState([]);
  const [showAddBody,  setShowAddBody] = useState(false);
  const [showAiModal,  setShowAiModal]  = useState(false);
  const [aiRefreshKey, setAiRefreshKey] = useState(0);
  const [refundDraft,  setRefundDraft]  = useState(null); // 환불 수정 모달: {payment, amount, penalty, usedAmount, cardFee, vat} | null
  const [bodyForm,     setBodyForm]    = useState({ recordedAt: todayYMD(), height:'', weight:'', systolic:'', diastolic:'', note:'', fatigue:'', painNrs:'', prs:'', sleepQuality:'', sleepHours:'', conditionMemo:'' });

  // [2026-12-07] 맞춤 측정 문진 보기·수정 (기존 회원 입력 경로)
  const [showIntake,  setShowIntake]  = useState(false);
  const [intakeDraft, setIntakeDraft] = useState(null);
  const [intakeError, setIntakeError] = useState('');
  const [intakeSaving, setIntakeSaving] = useState(false);
  const openIntake = () => {
    setIntakeDraft(member.intake ? normalizeIntake(member.intake) : emptyIntake());
    setIntakeError(''); setShowIntake(true);
  };
  const saveIntake = async () => {
    const msg = validateIntake(intakeDraft);
    if (msg) { setIntakeError(msg); return; }
    setIntakeSaving(true);
    try {
      // 동의를 해제하고 저장하면 건강정보(통증·부상·스크리닝)는 normalizeIntake 가 비운다(철회).
      const next = normalizeIntake(intakeDraft);
      await store.updateMember(member.id, isIntakeBlank(next)
        ? { intake: null, intakeUpdatedAt: new Date().toISOString(), intakeVersion: INTAKE_VERSION }
        : { intake: next, intakeUpdatedAt: new Date().toISOString(), intakeVersion: INTAKE_VERSION });
      refresh(); setShowIntake(false);
    } catch (e) { setIntakeError('저장에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
    finally { setIntakeSaving(false); }
  };

  const refresh = () => {
    const fresh = store.getMembers().find(m => m.id === member.id);
    if (fresh) setMember(fresh);
    setPayments(store.getPayments(member.id));
    setBodyRecords(store.getBodyRecords(member.id));
  };
  useEffect(() => { refresh(); }, []);

  const trainerMap  = Object.fromEntries(trainers.map(t => [t.id, t]));
  const sessions    = Object.entries(member.trainerSessions || {});
  const addTrainerCT = trainerMap[addTrainerId]?.classTypes || [];

  // ── 기본정보 저장 ─────────────────────────────────────
  const saveEdit = async () => {
    try {
      await store.updateMember(member.id, {
        name:editForm.name, gender:editForm.gender||'',
        phone:editForm.phone, phone2:editForm.phone2||'',
        birthDate:editForm.birthDate||'', address:editForm.address||'',
        joinDate:editForm.joinDate||'',
        // 최근결제일은 '수납 등록' 시에만 자동 갱신됨 — 기본정보 저장에서 건드리지 않는다.
        classTypes:editForm.classTypes||[], memo:editForm.memo||'',
        targetSegment: editForm.targetSegment || null, snsConsent: !!editForm.snsConsent,
      });
      refresh(); setEdit(false); onUpdate?.();
    } catch (e) { alert(String(e?.message || '').includes('이름 갱신') ? e.message : '저장에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
  };

  // ── 세션 재등록 (결제 + 세션을 함께 기록) ─────────────────
  const handleAddSession = async () => {
    if (busy) return;
    if (!addTrainerId) { alert('트레이너를 선택해 주세요.'); return; }
    if (!addCount || addCount<1) { alert('세션 수를 입력해 주세요.'); return; }
    const amount = Number(addSessAmount) || 0;
    if (!addSessNoPay && amount <= 0) {
      alert('결제 금액을 입력해 주세요. (결제 없이 세션만 추가하려면 "결제 없이 추가"를 체크하세요)');
      return;
    }
    setBusy(true);

    const fresh = store.getMembers().find(m=>m.id===member.id);
    const ts    = JSON.parse(JSON.stringify(fresh?.trainerSessions||{}));
    if (ts[addTrainerId]) {
      ts[addTrainerId].total     += Number(addCount);
      ts[addTrainerId].remaining += Number(addCount);
    } else {
      ts[addTrainerId] = { total:Number(addCount), remaining:Number(addCount) };
    }
    const curCT    = fresh?.classTypes||[];
    const upCT     = addClassType&&!curCT.includes(addClassType) ? [...curCT,addClassType] : curCT;

    try {
      if (addSessNoPay) {
        // 결제 없이 세션만 추가(증정·보정 등) — 결제 기록은 만들지 않는다.
        // [2026-10 수정] 예전엔 결제 기록 없이 세션 수만 올렸다. 그러면 정산이 이 세션을 "예전 등록분"으로 보고
        // 맨 앞에 먼저 소진된 것으로 계산해, 유료 수업이 0원 단가로 잡히고 회차 표시도 어긋났다.
        // 0원 증정 기록(sessionAdds 포함)을 함께 남겨 날짜순으로 소진되게 한다. 매출은 0원이라 변동 없음.
        const freePayment = {
          paidAt: addSessDate, amount: 0, method: 'transfer', methods: [], split: [],
          trainerIds: [addTrainerId],
          sessionAdds: [{ trainerId:addTrainerId, count:Number(addCount), classType:addClassType||'' }],
          isReEnroll: false, isNew: false, isFree: true, consultTrainerId: '',
          memo: '증정/보정 세션(결제 없음)',
        };
        await store.addPaymentWithMemberUpdate(member.id, freePayment, { trainerSessions:ts, classTypes:upCT, lastPaymentDate:addSessDate });
      } else {
        // 결제 + 세션을 한 batch로 원자적 저장 (정산 기준 데이터 정합성 보장)
        const reList = (store.getPayments(member.id)||[]).filter(x=>x.isReEnroll);
        const reEnrollNo = Math.max(reList.length, ...reList.map(x=>Number(x.reEnrollNo)||0)) + 1; // 환불·수동입력 번호와 겹치지 않게
        const newPayment = {
          paidAt: addSessDate,
          amount,
          method: addSessMethod,
          methods: [],
          split: [],
          trainerIds: [addTrainerId],
          sessionAdds: [{ trainerId:addTrainerId, count:Number(addCount), classType:addClassType||'' }],
          isReEnroll: true,
          reEnrollNo,
          isNew: false,
          consultTrainerId: '',
        };
        // 결제월 정산비율 박제 (수납 화면과 동일 로직)
        const ym = (addSessDate||'').slice(0,7);
        const trainersInvolved = trainers.filter(t => t.id === addTrainerId);
        const monthPayments = {};
        store.getMembers().forEach(mm => {
          const list = (store.getPayments(mm.id)||[]).filter(p => (p.paidAt||'').slice(0,7) === ym);
          monthPayments[mm.id] = mm.id === member.id ? [...list, newPayment] : list;
        });
        const rateMap = computeMonthRates({
          trainers: trainersInvolved.length ? trainersInvolved : trainers,
          members: store.getMembers(),
          payments: monthPayments,
          records: store.getPromos(),
          settings: store.getSettings(),
          ym,
        });
        newPayment.splitRateAtPay = rateMap[addTrainerId] ? { [addTrainerId]: rateMap[addTrainerId].rate } : {};

        const memberPatch = { trainerSessions:ts, classTypes:upCT, lastPaymentDate:addSessDate };
        if (member.monthly && member.monthly.active) {
          const curDue = member.monthly.dueDate;
          const base = (curDue && curDue >= addSessDate) ? curDue : addSessDate;
          memberPatch.monthly = { ...member.monthly, dueDate: addMonthsYMD(1, base) };
        }
        await store.addPaymentWithMemberUpdate(member.id, newPayment, memberPatch);
      }
      refresh(); setShowAddSess(false);
      setAddTrainerId(''); setAddClassType(''); setAddCount(10);
      setAddSessDate(todayYMD()); setAddSessAmount(''); setAddSessMethod('카드'); setAddSessNoPay(false);
      onUpdate?.();
    } catch (e) { alert('세션 등록에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
    finally { setBusy(false); }
  };

  // ── 세션 직접 조정 / 복구 ─────────────────────────────
  const startAdjust = (tid, s) => { setAdjustTid(tid); setAdjustForm({ remaining:s.remaining, total:s.total }); setTransferTid(null); };
  const saveAdjust = async (tid) => {
    const remaining = Number(adjustForm.remaining), total = Number(adjustForm.total);
    if (isNaN(remaining) || isNaN(total) || remaining<0 || total<0) { alert('0 이상의 숫자를 입력해 주세요.'); return; }
    if (remaining > total) { alert('잔여 횟수는 총 횟수보다 클 수 없습니다.'); return; }
    const fresh = store.getMembers().find(m=>m.id===member.id);
    const ts = JSON.parse(JSON.stringify(fresh?.trainerSessions||{}));
    ts[tid] = { total, remaining };
    try { await store.updateMember(member.id, { trainerSessions:ts }); refresh(); setAdjustTid(null); onUpdate?.(); }
    catch(e){ alert('수정에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
  };
  // 차감 복구: 잔여 +1 (총 횟수 한도 내)
  const restoreOne = async (tid) => {
    const fresh = store.getMembers().find(m=>m.id===member.id);
    const ts = JSON.parse(JSON.stringify(fresh?.trainerSessions||{}));
    if (!ts[tid]) return;
    if (ts[tid].remaining >= ts[tid].total) { alert('잔여 횟수가 이미 총 횟수와 같습니다.'); return; }
    ts[tid].remaining += 1;
    try { await store.updateMember(member.id, { trainerSessions:ts }); refresh(); onUpdate?.(); }
    catch(e){ alert('복구에 실패했습니다.'); }
  };
  // 1회 차감
  const deductOne = async (tid) => {
    const fresh = store.getMembers().find(m=>m.id===member.id);
    const ts = JSON.parse(JSON.stringify(fresh?.trainerSessions||{}));
    if (!ts[tid] || ts[tid].remaining<=0) { alert('잔여 횟수가 없습니다.'); return; }
    ts[tid].remaining -= 1;
    try { await store.updateMember(member.id, { trainerSessions:ts }); refresh(); onUpdate?.(); }
    catch(e){ alert('차감에 실패했습니다.'); }
  };
  // 트레이너 세션 카드 삭제
  const removeSession = async (tid) => {
    if (!window.confirm(`${trainerMap[tid]?.name||tid} 세션 정보를 삭제할까요?`)) return;
    const fresh = store.getMembers().find(m=>m.id===member.id);
    const ts = JSON.parse(JSON.stringify(fresh?.trainerSessions||{}));
    delete ts[tid];
    try { await store.updateMember(member.id, { trainerSessions:ts }); refresh(); onUpdate?.(); }
    catch(e){ alert('삭제에 실패했습니다.'); }
  };

  // ── 세션 양도 / 부분양도 ──────────────────────────────
  const startTransfer = (tid, s) => {
    setTransferTid(tid);
    setTransferForm({ toTid:'', count: s.remaining > 0 ? 1 : 0, destType:'trainer', toMemberId:'' });
    setAdjustTid(null); // 다른 인라인 폼 닫기
  };
  // destType 전환 시 toTid 기본값도 같이 맞춘다: 'member'로 바꾸면 "트레이너
  // 고정"이 가장 흔한 케이스라 출발 트레이너를 기본 선택해 두고(그대로 둬도
  // 되고 바꿔도 됨), 'trainer'로 돌아가면 반드시 다른 트레이너를 새로 골라야
  // 하므로 비워서 기존 동작(사용자가 직접 선택)을 그대로 유지한다.
  const setTransferDestType = (destType) => {
    setTransferForm(f => ({
      ...f,
      destType,
      toTid: destType === 'member' ? transferTid : '',
      toMemberId: '',
    }));
  };
  const saveTransfer = async (fromTid) => {
    if (busy) return;
    const { toTid, count, destType, toMemberId } = transferForm;
    if (!toTid) { alert('양도받을 트레이너를 선택하세요.'); return; }
    if (destType === 'member' && !toMemberId) { alert('양도받을 회원을 선택하세요.'); return; }
    const fresh = store.getMembers().find(m=>m.id===member.id);
    const src = (fresh?.trainerSessions||{})[fromTid];
    const fromName = trainerMap[fromTid]?.name || fromTid;
    const toName   = trainerMap[toTid]?.name   || toTid;
    const isFull   = Number(count) >= (src?.remaining ?? 0);
    const toMemberName = destType === 'member' ? (members.find(m=>m.id===toMemberId)?.name || '(알 수 없음)') : null;
    const head = destType === 'member'
      ? (isFull
          ? `${member.name} → ${toMemberName}\n(담당 ${fromName} → ${toName}) 잔여 ${src?.remaining ?? 0}회 전체를 양도합니다.`
          : `${member.name} → ${toMemberName}\n(담당 ${fromName} → ${toName}) ${count}회를 양도합니다.`)
      : (isFull
          ? `${fromName} → ${toName}\n잔여 ${src?.remaining ?? 0}회 전체를 양도합니다.`
          : `${fromName} → ${toName}\n${count}회를 양도합니다.`);
    const moneyNote = destType === 'member'
      ? '· 결제 기록(영수증)은 원래 회원에게 그대로 남습니다.\n· 다만 넘어가는 세션의 단가·정산비율은 그대로 이어받아, 매출관리 정산에는 정확히 반영됩니다.'
      : '· 양도한 횟수만큼 결제금·정산비율도 함께 이전됩니다.\n· 이미 출석·지급된 과거 정산은 그대로 유지됩니다.';
    const msg = `${head}\n\n${moneyNote}\n\n진행할까요?`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    try {
      await store.transferSessions(member.id, {
        fromTid, toTid, count:Number(count),
        ...(destType === 'member' ? { toMemberId } : {}),
      });
      refresh(); setTransferTid(null); onUpdate?.();
    } catch (e) {
      alert('양도에 실패했습니다.\n' + (e?.message || ''));
    } finally { setBusy(false); }
  };

  // ── 다중 트레이너 금액 분배(split) 유틸 ─────────────────────
  // split = [{ trainerId, amount }] — 다중(2명 이상)일 때만 사용.
  // 총금액을 트레이너들에게 균등(기본 5:5)으로 나누되, 나머지는 첫 트레이너에 몰아준다.
  const evenSplit = (tids, total) => {
    const n = tids.length;
    if (n === 0) return [];
    const t = Math.max(0, Math.round(Number(total) || 0));
    const base = Math.floor(t / n);
    return tids.map((tid, i) => ({ trainerId: tid, amount: base + (i === 0 ? t - base * n : 0) }));
  };
  // trainerIds 또는 총금액이 바뀔 때 split을 재구성.
  //  · 다중이 아니면 split 비움
  //  · 이미 있던 트레이너의 금액은 유지(가능하면), 새로 추가된 트레이너만 균등 채움
  const rebuildSplit = (tids, total, prevSplit) => {
    if (tids.length < 2) return [];
    const prevMap = Object.fromEntries((prevSplit||[]).map(s => [s.trainerId, Number(s.amount)||0]));
    const known = tids.filter(id => prevMap[id] != null);
    // 이전 값이 전혀 없으면(처음 다중 진입) 균등 분배(5:5)
    if (known.length === 0) return evenSplit(tids, total);
    // 일부만 알고 있으면: 알던 합을 빼고 나머지를 새 트레이너들에 균등 배분
    const usedSum = known.reduce((s,id)=>s+prevMap[id],0);
    const fresh = tids.filter(id => prevMap[id] == null);
    const rest = Math.max(0, (Number(total)||0) - usedSum);
    const freshSplit = Object.fromEntries(evenSplit(fresh, rest).map(s=>[s.trainerId, s.amount]));
    return tids.map(id => ({ trainerId: id, amount: prevMap[id] != null ? prevMap[id] : (freshSplit[id]||0) }));
  };
  const defaultClassTypeFor = (tid) => {
    const current = member.classTypes?.[0] || '';
    const trainerTypes = trainerMap[tid]?.classTypes || [];
    return current && (!trainerTypes.length || trainerTypes.includes(current))
      ? current
      : (trainerTypes[0] || current || '');
  };
  const syncSessionAdds = (tids, prevAdds=[]) => tids.map(tid => {
    const prev = prevAdds.find(x => x.trainerId === tid);
    return {
      trainerId: tid,
      count: prev?.count ?? '',
      classType: prev?.classType ?? defaultClassTypeFor(tid),
    };
  });
  const updatePaySessionAdd = (tid, patch) => setPayForm(p => ({
    ...p,
    sessionAdds: syncSessionAdds(p.trainerIds, p.sessionAdds).map(x =>
      x.trainerId === tid ? { ...x, ...patch } : x
    ),
  }));

  // 트레이너 토글: 선택/해제 후 split 재구성
  const togglePayTrainer = (tid) => setPayForm(p => {
    const on = p.trainerIds.includes(tid);
    const tids = on ? p.trainerIds.filter(id=>id!==tid) : [...p.trainerIds, tid];
    return {
      ...p,
      trainerIds: tids,
      split: rebuildSplit(tids, p.amount, p.split),
      sessionAdds: syncSessionAdds(tids, p.sessionAdds),
    };
  });
  // 총금액 변경: 다중이면 split도 함께 재구성(기존 비율 유지하며 합계 맞춤)
  const onAmountChange = (val) => setPayForm(p => {
    // 복합결제(2개 이상)면 수단별 금액도 기존 비율 유지하며 새 총액에 맞춰 스케일
    let methodList = p.methodList || [];
    if (methodList.length >= 2) {
      const t = Math.max(0, Math.round(Number(val)||0));
      const sum = methodList.reduce((s,x)=>s+(Number(x.amount)||0),0) || t || 1;
      let acc=0;
      methodList = methodList.map((x,i)=>{
        const amt = i===methodList.length-1 ? t-acc : Math.round(t*((Number(x.amount)||0)/sum));
        acc+=amt; return { method:x.method, amount:amt };
      });
    }
    const tids = p.trainerIds;
    if (tids.length < 2) return { ...p, amount: val, split: [], methodList };
    const prev = p.split || [];
    const prevSum = prev.reduce((s,x)=>s+(Number(x.amount)||0),0);
    let next;
    if (prevSum > 0) {
      // 기존 비율 유지하며 새 총액에 맞춰 스케일
      const t = Math.max(0, Math.round(Number(val)||0));
      let acc = 0;
      next = tids.map((id, i) => {
        const cur = Number(prev.find(s=>s.trainerId===id)?.amount)||0;
        const amt = i === tids.length-1 ? t - acc : Math.round(t * (cur/prevSum));
        acc += amt; return { trainerId: id, amount: amt };
      });
    } else {
      next = evenSplit(tids, val); // 기본 5:5
    }
    return { ...p, amount: val, split: next, methodList };
  });
  // 개별 트레이너 금액 직접 수정(다른 트레이너 금액은 그대로, 총액은 합으로 표시)
  const onSplitAmount = (tid, val) => setPayForm(p => {
    const split = p.trainerIds.map(id =>
      ({ trainerId: id, amount: id===tid ? Math.max(0, Math.round(Number(val)||0))
                                          : (Number(p.split.find(s=>s.trainerId===id)?.amount)||0) }));
    const total = split.reduce((s,x)=>s+x.amount,0);
    return { ...p, split, amount: String(total) };
  });
  // 비율(%) 직접 수정 → 총액 기준 금액 자동 산출
  const onSplitRatio = (tid, pct) => setPayForm(p => {
    const total = Math.max(0, Math.round(Number(p.amount)||0));
    const ratio = Math.min(100, Math.max(0, Number(pct)||0));
    const others = p.trainerIds.filter(id=>id!==tid);
    const thisAmt = Math.round(total * ratio/100);
    const rest = Math.max(0, total - thisAmt);
    // 나머지는 다른 트레이너들에게 균등 배분
    const restSplit = Object.fromEntries(evenSplit(others, rest).map(s=>[s.trainerId, s.amount]));
    const split = p.trainerIds.map(id => ({ trainerId:id, amount: id===tid ? thisAmt : (restSplit[id]||0) }));
    return { ...p, split };
  });

  // ── 복합 결제수단(methodList) 유틸 ─────────────────────────
  // methodList = [{ method, amount }] — 2개 이상이면 복합결제.
  // 총금액(payForm.amount)을 수단들에 분배. 1개면 그 수단이 전액.
  const evenMethods = (methods, total) => {
    const n = methods.length;
    if (n === 0) return [];
    const t = Math.max(0, Math.round(Number(total)||0));
    const base = Math.floor(t/n);
    return methods.map((mth,i)=>({ method:mth, amount: base + (i===0 ? t-base*n : 0) }));
  };
  // 수단 토글: 선택/해제 후 금액 재분배(기존 금액 유지, 새 수단은 나머지 균등)
  const toggleMethod = (mv) => setPayForm(p => {
    const cur = (p.methodList && p.methodList.length) ? p.methodList : [{ method:p.method, amount:Number(p.amount)||0 }];
    const has = cur.some(x=>x.method===mv);
    let list;
    if (has) {
      list = cur.filter(x=>x.method!==mv);
      if (list.length === 0) list = [{ method:mv, amount:Number(p.amount)||0 }]; // 최소 1개 유지
    } else {
      list = [...cur, { method:mv, amount:0 }];
    }
    // 1개면 전액, 2개 이상이면 기존 유지 + 새 수단에 나머지 균등
    if (list.length === 1) {
      list = [{ method:list[0].method, amount:Math.max(0,Math.round(Number(p.amount)||0)) }];
    } else {
      const total = Math.max(0,Math.round(Number(p.amount)||0));
      const knownSum = list.filter(x=>x.amount>0).reduce((s,x)=>s+x.amount,0);
      const fresh = list.filter(x=>!(x.amount>0));
      if (fresh.length) {
        const rest = Math.max(0, total-knownSum);
        const per = Math.floor(rest/fresh.length);
        let fi=0;
        list = list.map(x=> x.amount>0 ? x
          : { method:x.method, amount: per + (fi++===0 ? rest-per*fresh.length : 0) });
      }
    }
    return { ...p, methodList:list, method:list[0].method };
  });
  // 복합결제 각 수단 금액 직접 수정 → 총액은 합으로 갱신(트레이너 분배도 따라 재계산)
  const onMethodAmount = (mv, val) => setPayForm(p => {
    const list = (p.methodList||[]).map(x=> x.method===mv
      ? { method:mv, amount:Math.max(0,Math.round(Number(val)||0)) } : x);
    const total = list.reduce((s,x)=>s+x.amount,0);
    const split = p.trainerIds.length>=2 ? rebuildSplit(p.trainerIds, total, p.split) : [];
    return { ...p, methodList:list, amount:String(total), method:list[0]?.method||p.method, split };
  });


  // ── 수납 등록 폼 열기: 담당 트레이너 자동 선택 ──────────────
  //  · 2명이면 둘 다 자동 선택(자동 5:5 분배) · 1명이면 그 1명 자동 선택
  const openAddPay = () => {
    const registered = Object.keys(member.trainerSessions || {});
    setPayForm(p => ({
      ...p,
      trainerIds: registered,
      split: rebuildSplit(registered, p.amount, []),
      sessionAdds: syncSessionAdds(registered, p.sessionAdds),
    }));
    setShowAddPay(true);
  };
  // ── 수납 등록 ─────────────────────────────────────────
  const handleAddPayment = async () => {
    if (busy) return;
    if (!payForm.amount) { alert('금액을 입력해 주세요.'); return; }
    setBusy(true);
    try {
      // 재등록일 때만 회차 저장(숫자), 아니면 회차 비움
      const reEnrollNo = payForm.isReEnroll && payForm.reEnrollNo
        ? Number(payForm.reEnrollNo) : null;
      // 다중(2명 이상)일 때만 split 저장. 선택된 트레이너만, 금액 정수화.
      const split = payForm.trainerIds.length >= 2
        ? payForm.trainerIds.map(id => ({
            trainerId: id,
            amount: Math.max(0, Math.round(Number(payForm.split.find(x=>x.trainerId===id)?.amount)||0)),
          }))
        : [];
      // 복합결제(2개 이상)일 때만 methods 저장. 단일이면 method만(구조 단순 유지).
      const methods = payForm.methodList.length >= 2
        ? payForm.methodList.map(x=>({ method:x.method, amount:Math.max(0,Math.round(Number(x.amount)||0)) }))
        : [];
      const primaryMethod = methods.length ? methods[0].method : payForm.method;
      const sessionAdds = syncSessionAdds(payForm.trainerIds, payForm.sessionAdds)
        .map(x => ({
          trainerId: x.trainerId,
          count: Math.max(0, Math.round(Number(x.count)||0)),
          classType: x.classType || '',
        }))
        .filter(x => x.count > 0);
      // [2026-10 수정] 재등록으로 체크했는데 세션 횟수가 비어 있으면 세션이 안 늘고 "재등록 N회차" 배지만 남아
      // 회원등록과 정산이 어긋났다 → 저장 전에 막는다.
      if (payForm.isReEnroll && sessionAdds.length === 0) {
        alert('재등록은 트레이너별 세션 횟수를 입력해야 합니다.\n(횟수 없이 금액만 기록하려면 "재등록" 체크를 해제해 주세요)');
        return;
      }
      const { methodList, sessionAdds: _sessionAdds, ...rest } = payForm;
      // 신규일 때만 상담 트레이너 저장(아니면 비움)
      const consultTrainerId = payForm.isNew ? (payForm.consultTrainerId || '') : '';
      const newPayment = { ...rest, method:primaryMethod, methods, amount:Number(payForm.amount), split, sessionAdds, reEnrollNo, consultTrainerId };
      if (!newPayment.sessionStartDate) delete newPayment.sessionStartDate; // 빈 값은 저장 안 함(결제일 기준)

      // ── 결제월 정산비율 박제(snapshot) ──────────────────────────
      // 이 결제가 이뤄진 달(paidAt의 YYYY-MM) 기준 비율을 계산해 결제 건에 고정한다.
      // 이후 설정/실적이 바뀌어도 이 결제의 비율은 변하지 않는다(결제월 고정).
      const ym = (payForm.paidAt || '').slice(0,7);
      const involved = payForm.trainerIds.length ? payForm.trainerIds
        : Object.keys(member.trainerSessions || {});
      const trainersInvolved = trainers.filter(t => involved.includes(t.id));
      // 그 달 결제 모음(이 신규 결제 포함) — 비율 판정 입력
      const monthPayments = {};
      store.getMembers().forEach(mm => {
        const list = (store.getPayments(mm.id)||[]).filter(p => (p.paidAt||'').slice(0,7) === ym);
        monthPayments[mm.id] = mm.id === member.id ? [...list, newPayment] : list;
      });
      const rateMap = computeMonthRates({
        trainers: trainersInvolved.length ? trainersInvolved : trainers,
        members: store.getMembers(),
        payments: monthPayments,
        records: store.getPromos(),
        settings: store.getSettings(),
        ym,
      });
      const splitRateAtPay = {};
      (involved.length ? involved : trainers.map(t=>t.id)).forEach(tid => {
        if (rateMap[tid]) splitRateAtPay[tid] = rateMap[tid].rate;
      });
      newPayment.splitRateAtPay = splitRateAtPay;

      const memberPatch = { lastPaymentDate:payForm.paidAt };
      // 월정액 회원: 결제하면 다음 결제 예정일을 한 달 뒤로 갱신 (monthly 객체 갱신)
      if (member.monthly && member.monthly.active) {
        const curDue = member.monthly.dueDate;
        const base = (curDue && curDue >= payForm.paidAt) ? curDue : payForm.paidAt;
        memberPatch.monthly = { ...member.monthly, dueDate: addMonthsYMD(1, base) };
      }
      if (sessionAdds.length) {
        const fresh = store.getMembers().find(m=>m.id===member.id);
        const ts = JSON.parse(JSON.stringify(fresh?.trainerSessions||{}));
        const curCT = fresh?.classTypes || [];
        const classTypeSet = new Set(curCT);
        sessionAdds.forEach(({ trainerId, count, classType }) => {
          if (ts[trainerId]) {
            ts[trainerId].total = Math.max(0, Number(ts[trainerId].total)||0) + count;
            ts[trainerId].remaining = Math.max(0, Number(ts[trainerId].remaining)||0) + count;
          } else {
            ts[trainerId] = { total:count, remaining:count };
          }
          if (classType) classTypeSet.add(classType);
        });
        memberPatch.trainerSessions = ts;
        memberPatch.classTypes = [...classTypeSet];
      }
      // 수납 기록과 회원 세션을 한 번에 저장해 정산 기준 데이터가 어긋나지 않게 한다.
      await store.addPaymentWithMemberUpdate(member.id, newPayment, memberPatch);
      refresh(); setShowAddPay(false);
      setPayForm(makePayForm());
      onUpdate?.();
    } catch (e) { alert('수납 등록에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
    finally { setBusy(false); }
  };

  const handleDeletePayment = async pid => {
    const target = (store.getPayments(member.id)||[]).find(x=>x.id===pid);
    const hasSess = Array.isArray(target?.sessionAdds) && target.sessionAdds.length;
    if (!window.confirm('이 수납 기록을 삭제하시겠습니까?' +
      (hasSess ? '\n\n※ 이 결제로 등록된 세션 횟수(총/잔여)는 그대로 남습니다. 삭제하면 정산 단가가 0원이 될 수 있으니 세션도 함께 조정하세요.' : ''))) return;
    try { await store.deletePayment(member.id, pid); refresh(); }
    catch (e) { alert('삭제에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
  };

  // 환불 처리 — finance.js 공용 함수(autoRefundUsedAmount/computeRefundEstimate)로 자동값을
  // 계산해 모달에 채워두고, 위약금·진행분·카드수수료·부가세를 각각 수동으로 고칠 수 있게 한다.
  // 환불액은 이 4개 값에서 항상 다시 계산되는 파생값이라 직접 입력 항목과 최종액이 어긋나지 않는다.
  const openRefundModal = (p) => {
    const settings = store.getSettings();
    const suggested = autoRefundUsedAmount(p, member.id, { members: store.getMembers(), schedules: store.getSchedules(), settings, payments: store.getPayments(member.id) });
    const est = computeRefundEstimate(p, settings, suggested);
    setRefundDraft({
      payment: p,
      amount: est.amount,
      penalty: est.penalty,
      usedAmount: est.usedAmount,
      cardFee: est.cardFee,
      vat: est.vat,
      suggestedUsed: suggested, // 참고용 — 입력칸 아래 자동계산값 안내에 사용
    });
  };

  const refundDraftTotal = refundDraft ? Math.max(0,
    (Number(refundDraft.amount) || 0) - (Number(refundDraft.penalty) || 0)
    - (Number(refundDraft.usedAmount) || 0) - (Number(refundDraft.cardFee) || 0)
    - (Number(refundDraft.vat) || 0)
  ) : 0;

  const confirmRefundPayment = async () => {
    if (!refundDraft) return;
    const { payment: p, penalty, usedAmount, cardFee, vat } = refundDraft;
    if (!window.confirm(
      `환불 산정 (계약서 4항 기준, ${refundUnitPriceBasisLabel()})\n` +
      `총 결제액 ${refundDraft.amount.toLocaleString()}원\n− 위약금 ${(Number(penalty)||0).toLocaleString()}원\n` +
      `− 진행분 ${(Number(usedAmount)||0).toLocaleString()}원\n− 카드수수료 ${(Number(cardFee)||0).toLocaleString()}원\n` +
      `− 부가세 ${(Number(vat)||0).toLocaleString()}원\n= 환불액 ${refundDraftTotal.toLocaleString()}원\n\n` +
      `※ 이 회원의 잔여 세션은 0으로 정리됩니다. 진행분 수업료는 트레이너 정산에 그대로 남습니다.\n\n` +
      `이 결제를 환불 처리할까요?`)) return;
    try {
      await store.processRefund(member.id, p.id, {
        isRefunded:true, refundAmount:refundDraftTotal, refundedAt:todayYMD(),
        refundCardFee:Number(cardFee)||0, refundPenalty:Number(penalty)||0, refundUsed:Number(usedAmount)||0,
      });
      setRefundDraft(null);
      refresh();
    } catch (e) { alert('환불 처리에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
  };

  const handleCancelRefund = async (pid) => {
    if (!window.confirm('환불 처리를 취소(되돌리기)할까요?\n(정리됐던 잔여 세션도 환불 전 값으로 복구됩니다)')) return;
    try { await store.cancelRefund(member.id, pid); refresh(); }
    catch (e) { alert('실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
  };

  // 만료 정산 — sessionExpiry.js가 계산한 lot(만료된 등록분)을 실제로 정산 처리한다.
  // 선택 창에서 '트레이너 정산' / '센터 귀속'을 고른 뒤에만 저장한다.
  // 정산비율은 lot에 박제된 값(hasFrozen) → 트레이너 수동 지정 → 하한(lowSplitRate)
  // 순으로 이미 computeExpirySettlement 안에서 결정된다(회원상세는 계산하지 않고 그대로 씀).
  const [expiryTarget, setExpiryTarget] = useState(null);
  const handleExpirySettlement = async (lot) => {
    const est = computeExpirySettlement(lot, store.getSettings());
    setExpiryTarget({ key: lot.id, member, lot, est, trainerName: trainerMap[lot.trainerId]?.name || '트레이너' });
  };

  const confirmExpirySettlement = async (rows) => {
    try {
      for (const { lot, est, disposition } of rows) {
        await store.processExpirySettlement(member.id, {
          trainerId: lot.trainerId, lotId: lot.id, paymentId: lot.paymentId, legacy: !!lot.legacy,
          remaining: lot.remaining, sessions: est.sessions, unit: est.unit, rate: est.rate, amount: est.amount, disposition,
        });
      }
      refresh();
    } catch (e) { alert('만료 정산 처리에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
    setExpiryTarget(null);
  };

  // [2026-11-17] 만료일 수동 변경(관리자) — 양도받은 등록분처럼 자동 계산(회차 비례)이 실제와 다를 때 쓴다.
  //  기본 만료일(시작일+회차 비례 일수) 이후 날짜로 정하면 그 차이를 '연장'으로 기록한다. 비우면 연장 해제(기본 만료일로 복귀).
  //  기본 만료일보다 앞당기는 것은 지원하지 않는다(연장 기록은 양수 일수만).
  const handleChangeExpiry = async (lot) => {
    const base = lot.startDate ? addDaysYMD(lot.baseDays, lot.startDate) : '';
    if (!base) { alert('시작일 정보가 없어 만료일을 바꿀 수 없습니다.'); return; }
    const input = window.prompt(
      `만료일 변경 — ${trainerMap[lot.trainerId]?.name || '트레이너'} ${lot.count}회 등록분\n` +
      `현재 만료일 ${lot.expiresAt}  (기본 ${base}${lot.extensionDays ? ` + 연장 ${lot.extensionDays}일` : ''})\n\n` +
      `새 만료일을 YYYY-MM-DD 로 입력하세요. (기본 만료일 이후만 가능, 비우면 연장 해제)`, lot.expiresAt || '');
    if (input === null) return;
    const ymd = input.trim();
    const ref = { trainerId: lot.trainerId, lotId: lot.id, paymentId: lot.paymentId, legacy: !!lot.legacy };
    try {
      if (!ymd) {
        if (lot.extension) await store.cancelExpiryExtension(member.id, ref);
      } else {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || Number.isNaN(new Date(`${ymd}T00:00:00`).getTime())) { alert('날짜 형식이 올바르지 않습니다. 예: 2026-12-31'); return; }
        const days = Math.round((new Date(`${ymd}T00:00:00`) - new Date(`${base}T00:00:00`)) / 86400000);
        if (days <= 0) { alert(`기본 만료일(${base})보다 뒤 날짜만 지정할 수 있습니다.`); return; }
        if (lot.extension) await store.cancelExpiryExtension(member.id, ref);
        const res = await store.registerExpiryExtension(member.id, { ...ref, days });
        if (!res) { alert('만료일 변경에 실패했습니다.'); return; }
      }
      refresh();
    } catch (e) { alert('만료일 변경에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
  };

  // 기존 재등록 결제의 '세션 시작일' 지정/변경 — 매출(결제일)은 그대로, 회차 소진 순서만 조정.
  const handleSetSessionStart = async (p) => {
    const cur = p.sessionStartDate || '';
    const input = window.prompt(
      `이 회차 세션이 실제로 소진되기 시작한 날짜를 YYYY-MM-DD 로 입력하세요.\n` +
      `(결제일 ${p.paidAt} 과 다를 때만. 매출은 결제일 기준 그대로 유지되고, 회차 소진 순서만 이 날짜로 바뀝니다.)\n` +
      `비우면 결제일 기준으로 되돌립니다.`, cur);
    if (input === null) return; // 취소
    const val = input.trim();
    if (val && !/^\d{4}-\d{2}-\d{2}$/.test(val)) { alert('날짜 형식이 올바르지 않습니다. 예: 2026-05-20'); return; }
    try {
      await store.updatePayment(member.id, p.id, { sessionStartDate: val || null });
      refresh();
      alert(val ? `세션 시작일을 ${val} 로 지정했습니다. 정산에서 회차가 이 날짜 기준으로 갈립니다.`
                : '세션 시작일을 지웠습니다(결제일 기준으로 복원).');
    } catch (e) { alert('저장에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
  };

  // ── 신체정보 등록 ─────────────────────────────────────
  // [모미 신규] 체중이 없어도 컨디션(피로도/통증/메모) 중 하나만 있으면 저장 가능하도록 완화.
  const handleAddBody = async () => {
    const hasCondition = !!(bodyForm.fatigue || bodyForm.painNrs || bodyForm.prs !== '' || bodyForm.sleepQuality || bodyForm.sleepHours !== '' || bodyForm.conditionMemo.trim());
    if (!bodyForm.weight && !hasCondition) { alert('체중 또는 오늘의 컨디션 중 하나는 입력해 주세요.'); return; }
    const condition = evaluateCondition({
      fatigue: bodyForm.fatigue,
      painNrs: bodyForm.painNrs,
      prs: bodyForm.prs,
      sleepQuality: bodyForm.sleepQuality,
      sleepHours: bodyForm.sleepHours,
      memo: bodyForm.conditionMemo,
    });
    try {
      await store.addBodyRecord(member.id, {
        ...bodyForm,
        height:    bodyForm.height    ? Number(bodyForm.height)    : null,
        weight:    bodyForm.weight    ? Number(bodyForm.weight)    : null,
        systolic:  bodyForm.systolic  ? Number(bodyForm.systolic)  : null,
        diastolic: bodyForm.diastolic ? Number(bodyForm.diastolic) : null,
        fatigue: condition.fatigue,
        painNrs: condition.painNrs,
        prs: condition.prs,
        sleepQuality: condition.sleepQuality,
        sleepHours: condition.sleepHours,
        conditionMemo: condition.memo,
        conditionStatus: condition.valid ? condition.status : null,
      });
      refresh(); setShowAddBody(false);
      setBodyForm({ recordedAt:todayYMD(), height:'', weight:'', systolic:'', diastolic:'', note:'', fatigue:'', painNrs:'', prs:'', sleepQuality:'', sleepHours:'', conditionMemo:'' });
    } catch (e) { alert('신체정보 저장에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
  };

  const handleDeleteBody = async rid => {
    if (!window.confirm('이 기록을 삭제하시겠습니까?')) return;
    try { await store.deleteBodyRecord(member.id, rid); refresh(); }
    catch (e) { alert('삭제에 실패했습니다. 네트워크 확인 후 다시 시도하세요.'); }
  };

  // ── 회원 삭제 ─────────────────────────────────────────
  const handleDelete = async () => {
    if (!window.confirm(`${member.name} 회원을 삭제하시겠습니까?\n관련 스케줄, 수납, 신체정보, AI 측정기록도 함께 삭제됩니다.`)) return;
    try {
      await store.purgeMember(member.id);   // 스케줄·수납·신체·AI·회원 원자적 삭제
      onUpdate?.(); onClose();
    } catch (e) {
      console.error('[회원 삭제 실패]', e);
      alert('삭제에 실패했습니다. 네트워크 상태를 확인한 뒤 다시 시도하세요.\n(데이터는 삭제되지 않았습니다.)');
    }
  };

  const pfe = f => e => setEF(p=>({...p,[f]:e.target.value}));
  const ppf = f => e => setPayForm(p=>({...p,[f]:e.target.value}));
  const pbf = f => e => setBodyForm(p=>({...p,[f]:e.target.value}));

  const ALL_TABS = [['info','기본정보'],['sessions','세션'],['payments','수납'],['body','신체정보'],['ai','측정이력'],['nutrition','영양 기록'],['memo','메모']];
  const TABS = isTrainerSelf ? ALL_TABS.filter(([t]) => t === 'body' || t === 'ai') : ALL_TABS;

  return (
    <div className="modal-overlay">
      <div className="modal-box">

        {/* 헤더 */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
          <div className="w-10 h-10 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center font-bold text-lg flex-shrink-0">
            {member.name[0]}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-bold">{member.name}</h2>
            <p className="text-slate-500 text-xs">{isTrainerSelf ? '본인 기록 · 신체정보와 측정이력' : member.phone}</p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-white text-2xl leading-none p-1 flex-shrink-0">×</button>
        </div>

        {/* 탭 — 5개 */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 flex-shrink-0 overflow-x-auto">
          {TABS.map(([t,l])=>(
            <button key={t} onClick={()=>setTab(t)}
              className={`flex-none px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide whitespace-nowrap transition-colors
                ${tab===t?'text-amber-700 dark:text-amber-400 border-b-2 border-amber-400':'text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="modal-body p-5">

          {/* ━━ 기본정보 탭 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          {tab==='info' && (
            !editMode ? (
              <div className="space-y-1">
                {[
                  {l:'이름',       v:member.name},
                  {l:'성별',       v:member.gender==='male'?'남':member.gender==='female'?'여':'미등록'},
                  {l:'연락처',     v:member.phone},
                  {l:'연락처 2',   v:member.phone2||'미등록'},
                  {l:'생년월일',   v:member.birthDate||'미등록'},
                  {l:'주소',       v:member.address||'미등록'},
                  {l:'가입일',     v:member.joinDate||'미등록'},
                  ...(member.monthly?.active
                    ? [{l:'월정액', v:`${(member.monthly.fee||0).toLocaleString()}원 · 다음결제 ${member.monthly.dueDate||'미등록'}`}] : []),
                  {l:'최근결제일', v:member.lastPaymentDate||'미등록'},
                  {l:'최근출석일', v:member.lastAttendedDate||'미출석'},
                  {l:'수업종류',   v:(member.classTypes||[]).length?member.classTypes.join(', '):'미등록'},
                  {l:'타깃 세그먼트', v:member.targetSegment ? segmentLabel(member.targetSegment) : '미지정'},
                  {l:'SNS 활용 동의', v:member.snsConsent ? '동의함' : '동의 안 함'},
                ].map(row=>(
                  <div key={row.l} className="flex items-center justify-between py-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-xs text-slate-500 uppercase tracking-wide font-semibold w-24 flex-shrink-0">{row.l}</span>
                    <span className="text-sm font-medium text-right break-all">{row.v}</span>
                  </div>
                ))}
                <div className="py-3 border-b border-slate-200 dark:border-slate-800" data-testid="member-intake-summary">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-slate-500 uppercase tracking-wide font-semibold">맞춤 측정 문진</span>
                    <button type="button" onClick={openIntake} data-testid="member-intake-open"
                      className="text-xs font-bold text-amber-700 dark:text-amber-400 border border-amber-500/40 rounded-lg px-2.5 py-1 hover:bg-amber-500/10">
                      {member.intake ? '수정' : '입력'}
                    </button>
                  </div>
                  {member.intake ? (
                    <div className="space-y-1">
                      {summarizeIntake(member.intake).map(row => (
                        <div key={row.l} className="flex gap-2 text-xs">
                          <span className="text-slate-500 w-16 flex-shrink-0">{row.l}</span>
                          <span className="text-slate-700 dark:text-slate-200 break-words">{row.v}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">미입력 — 입력하면 맞춤 테스트 추천과 안전 확인이 정확해집니다.</p>
                  )}
                </div>
                {showIntake && intakeDraft && (
                  <div className="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center sm:p-4" data-testid="member-intake-modal">
                    <div className="bg-white dark:bg-slate-900 w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-4">
                      <h3 className="font-bold text-base">맞춤 측정 문진 · {member.name}</h3>
                      <MemberIntakeForm value={intakeDraft} onChange={setIntakeDraft} gender={member.gender} birthDate={member.birthDate} />
                      {intakeError && <p className="text-red-700 dark:text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{intakeError}</p>}
                      <div className="flex gap-3">
                        <button type="button" onClick={()=>setShowIntake(false)} className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">취소</button>
                        <button type="button" onClick={saveIntake} disabled={intakeSaving} data-testid="member-intake-save"
                          className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-sm disabled:opacity-50">{intakeSaving ? '저장 중…' : '저장'}</button>
                      </div>
                    </div>
                  </div>
                )}
                {member.memo&&(
                  <div className="py-3 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-xs text-slate-500 uppercase tracking-wide font-semibold block mb-1">메모</span>
                    <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">{member.memo}</p>
                  </div>
                )}
                <div className="py-3 border-b border-slate-200 dark:border-slate-800">
                  <span className="text-xs text-slate-500 uppercase tracking-wide font-semibold block mb-2">영양 앱 연결</span>
                  {nutritionCode && nutritionCode.expiresAt > Date.now() ? (
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 space-y-3">
                      {nutritionQr ? (
                        <div className="flex justify-center">
                          <img src={nutritionQr} alt="영양 앱 연결 QR코드" width={160} height={160}
                            className="rounded-lg bg-white p-2 border border-amber-500/20" />
                        </div>
                      ) : null}
                      <p className="text-2xl font-black tracking-widest text-amber-700 dark:text-amber-400 text-center">{nutritionCode.code}</p>
                      <p className="text-[11px] text-slate-500 text-center">
                        회원이 QR을 스캔하면 앱이 열리며 코드가 자동으로 입력됩니다 · 코드를 직접 불러줘도 됩니다 · 10분간 1회만 사용 가능
                      </p>
                      <button type="button" onClick={handleShareNutritionLink}
                        className="w-full py-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/25 text-xs font-semibold transition-colors">
                        {nutritionShareState === 'copied' ? '링크가 복사되었습니다 ✓' : '🔗 링크 공유 (카카오톡 등)'}
                      </button>
                    </div>
                  ) : (
                    <button onClick={handleIssueNutritionCode} disabled={nutritionCodeBusy}
                      className="w-full py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 text-sm font-semibold transition-colors disabled:opacity-50">
                      {nutritionCodeBusy ? '발급 중…' : '🥗 영양 앱 연결코드 발급'}
                    </button>
                  )}
                  {nutritionCodeError && <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">{nutritionCodeError}</p>}
                </div>
                <div className="flex gap-2 pt-4">
                  <button onClick={()=>{setEF({...member});setEdit(true);}}
                    className="flex-1 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20 text-sm font-semibold transition-colors">
                    ✏️ 정보 수정
                  </button>
                  {user?.role==='admin'&&(
                    <button onClick={handleDelete}
                      className="py-2.5 px-4 rounded-xl border border-red-500/30 text-red-700 dark:text-red-400 hover:bg-red-500/10 text-sm font-semibold transition-colors">삭제</button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold uppercase tracking-widest">✏️ 정보 수정 중</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={LBL}>이름</label>
                    <input value={editForm.name||''} onChange={pfe('name')} className={INP}/>
                    <div className="flex gap-2 mt-2">
                      {[['male','남'],['female','여']].map(([val,lbl])=>(
                        <button type="button" key={val}
                          onClick={()=>setEF(f=>({...f, gender: f.gender===val ? '' : val}))}
                          className={`flex-1 py-2 rounded-xl text-sm font-bold border transition-colors
                            ${editForm.gender===val
                              ? 'bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-300'
                              : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-500'}`}>
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div><label className={LBL}>연락처</label><input value={editForm.phone||''} onChange={pfe('phone')} className={INP}/></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className={LBL}>생년월일</label><input type="date" value={editForm.birthDate||''} onChange={pfe('birthDate')} className={INP}/></div>
                  <div><label className={LBL}>연락처 2 (보호자·비상)</label><input value={editForm.phone2||''} onChange={pfe('phone2')} className={INP}/></div>
                </div>
                <div><label className={LBL}>주소 (선택)</label><input value={editForm.address||''} onChange={pfe('address')} placeholder="주소를 입력하세요 (선택)" className={INP}/></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className={LBL}>가입일</label><input type="date" value={editForm.joinDate||''} onChange={pfe('joinDate')} className={INP}/></div>
                  <div>
                    <label className={LBL}>최근결제일</label>
                    <div className={INP+" text-slate-500 dark:text-slate-400 flex items-center"}>
                      {editForm.lastPaymentDate || '수납 등록 시 자동 입력'}
                    </div>
                  </div>
                </div>
                <ClassTypeCheckbox selected={editForm.classTypes||[]} onChange={v=>setEF(f=>({...f,classTypes:v}))}/>
                <div>
                  <label className={LBL}>타깃 세그먼트 (선택)</label>
                  <select value={editForm.targetSegment||''} onChange={pfe('targetSegment')} className={INP}>
                    <option value="">선택 안 함</option>
                    {SEGMENT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <span onClick={()=>setEF(f=>({...f, snsConsent:!f.snsConsent}))}
                    className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 border transition-colors ${editForm.snsConsent?'bg-amber-500 border-amber-500':'border-slate-400 dark:border-slate-600 bg-slate-100 dark:bg-slate-800'}`}>
                    {editForm.snsConsent && <svg className="w-3 h-3 text-slate-950" viewBox="0 0 10 8" fill="none"><path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                  </span>
                  <span onClick={()=>setEF(f=>({...f, snsConsent:!f.snsConsent}))} className="text-sm font-semibold text-slate-700 dark:text-slate-200">측정·코칭 사례 SNS·홍보 활용 동의</span>
                </label>
                <div><label className={LBL}>메모</label><textarea rows={2} value={editForm.memo||''} onChange={pfe('memo')} className={INP+" resize-none"}/></div>
                <div className="flex gap-2">
                  <button onClick={()=>setEdit(false)} className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-white text-sm font-semibold transition-colors">취소</button>
                  <button onClick={saveEdit} className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-sm transition-colors">저장</button>
                </div>
              </div>
            )
          )}

          {/* ━━ 세션 탭 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          {tab==='sessions' && (
            <div className="space-y-4">
              {sessions.length===0
                ? <p className="text-slate-600 text-sm text-center py-6">등록된 세션이 없습니다</p>
                : sessions.map(([tid,s])=>{
                  const t   = trainerMap[tid];
                  const pct = s.total>0?(s.remaining/s.total)*100:0;
                  const bar = pct>30?'#10b981':pct>0?'#f59e0b':'#ef4444';
                  const txt = pct>30?'text-emerald-700 dark:text-emerald-400':pct>0?'text-amber-700 dark:text-amber-400':'text-red-700 dark:text-red-400';
                  return (
                    <div key={tid} className="bg-slate-100 dark:bg-slate-800 rounded-xl p-4 border border-slate-300 dark:border-slate-700">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full" style={{background:t?.color||'#94a3b8'}}/>
                          <span className="font-bold text-sm">{t?.name||tid}</span>
                        </div>
                        <div className="text-right">
                          <span className={`font-mono font-black text-lg ${txt}`}>{s.remaining}</span>
                          <span className="text-slate-500 text-xs"> / {s.total}회</span>
                        </div>
                      </div>
                      <div className="h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mb-2">
                        <div className="h-full rounded-full transition-all duration-700" style={{width:`${pct}%`,background:bar}}/>
                      </div>
                      <div className="flex justify-between text-xs text-slate-500">
                        <span>잔여 <strong className={txt}>{s.remaining}회</strong></span>
                        <span>사용 <strong className="text-slate-500 dark:text-slate-400">{s.total-s.remaining}회</strong></span>
                        <span>등록 <strong className="text-slate-500 dark:text-slate-400">{s.total}회</strong></span>
                      </div>
                      {s.remaining===0&&<div className="mt-2 text-center text-[10px] bg-red-500/10 border border-red-500/20 rounded-lg py-1 text-red-700 dark:text-red-400 font-bold">⚠️ 세션 소진</div>}
                      {s.remaining>0&&s.remaining<=5&&<div className="mt-2 text-center text-[10px] bg-orange-500/10 border border-orange-500/20 rounded-lg py-1 text-orange-700 dark:text-orange-400 font-bold">⚡ 잔여 {s.remaining}회</div>}
                      {user?.role==='admin' && (
                        transferTid===tid ? (
                          <div className="mt-3 pt-3 border-t border-slate-300 dark:border-slate-700 space-y-2">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-blue-700 dark:text-blue-400">
                              세션 양도 · {t?.name||tid} → ?
                            </p>

                            {/* [2026-08-10 추가] 양도 대상 종류: 같은 회원(트레이너만 변경, 기존 동작)
                                | 다른 회원(신규 기능). 회원을 바꾸면 트레이너 고정(같은 트레이너 유지)도
                                가능해진다 — setTransferDestType이 전환 시 기본 트레이너를 알맞게 맞춰준다. */}
                            <div className="flex gap-1 rounded-lg bg-white dark:bg-slate-900 p-1 border border-slate-300 dark:border-slate-700">
                              <button type="button" onClick={()=>setTransferDestType('trainer')}
                                className={`flex-1 rounded-md py-1.5 text-[11px] font-bold transition-colors ${transferForm.destType==='trainer' ? 'bg-blue-500 text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                                같은 회원 · 트레이너 변경
                              </button>
                              <button type="button" onClick={()=>setTransferDestType('member')}
                                className={`flex-1 rounded-md py-1.5 text-[11px] font-bold transition-colors ${transferForm.destType==='member' ? 'bg-indigo-500 text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                                다른 회원에게 양도
                              </button>
                            </div>

                            {transferForm.destType==='member' && (
                              <div className="space-y-2 bg-white dark:bg-slate-900/60 rounded-lg p-2.5 border border-indigo-500/20">
                                <div className="flex gap-1 rounded-lg bg-white dark:bg-slate-900 p-1 border border-slate-300 dark:border-slate-700">
                                  <button type="button"
                                    onClick={()=>{ setShowTransferNewMember(false); setTransferForm(f=>({...f,toMemberId:''})); }}
                                    className={`flex-1 rounded-md py-1 text-[11px] font-bold transition-colors ${!showTransferNewMember ? 'bg-slate-200 dark:bg-slate-700 text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                                    기존 회원
                                  </button>
                                  <button type="button" onClick={()=>setShowTransferNewMember(true)}
                                    className="flex-1 rounded-md py-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-white transition-colors">
                                    + 신규 회원 등록
                                  </button>
                                </div>
                                <div>
                                  <label className="text-[10px] text-slate-500">양도받을 회원</label>
                                  <MemberPicker
                                    members={members.filter(m=>m.id!==member.id)}
                                    value={transferForm.toMemberId}
                                    onChange={(id)=>setTransferForm(f=>({...f,toMemberId:id||''}))}
                                    placeholder="이름 / 초성 검색"
                                    allowNone={false}
                                    noneLabel="회원을 선택하세요"
                                  />
                                </div>
                              </div>
                            )}

                            <div>
                              <label className="text-[10px] text-slate-500">
                                {transferForm.destType==='member' ? '담당 트레이너 (기본: 현재 트레이너 고정)' : '양도받을 트레이너'}
                              </label>
                              <select value={transferForm.toTid}
                                onChange={e=>setTransferForm(f=>({...f,toTid:e.target.value}))}
                                className="w-full bg-white dark:bg-slate-900 border border-slate-400 dark:border-slate-600 text-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-sm">
                                <option value="">선택하세요</option>
                                {(transferForm.destType==='member' ? trainers : trainers.filter(tt=>tt.id!==tid)).map(tt=>{
                                  const destSessions = transferForm.destType==='member'
                                    ? (members.find(m=>m.id===transferForm.toMemberId)?.trainerSessions || {})
                                    : member.trainerSessions;
                                  return (
                                    <option key={tt.id} value={tt.id}>
                                      {tt.name}{destSessions?.[tt.id] ? ` (잔여${destSessions[tt.id].remaining})` : ''}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>
                            <div>
                              <label className="text-[10px] text-slate-500">양도 세션 수 (최대 {s.remaining}회)</label>
                              <div className="flex items-center gap-2">
                                <input type="number" min="1" max={s.remaining} value={transferForm.count}
                                  onChange={e=>setTransferForm(f=>({...f,count:e.target.value}))}
                                  className="flex-1 bg-white dark:bg-slate-900 border border-slate-400 dark:border-slate-600 text-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-sm font-mono"/>
                                <button type="button" onClick={()=>setTransferForm(f=>({...f,count:s.remaining}))}
                                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-blue-500/20 hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap">
                                  전체 양도
                                </button>
                              </div>
                            </div>
                            {transferForm.toTid && (transferForm.destType!=='member' || transferForm.toMemberId) && (
                              <div className="bg-slate-200/50 dark:bg-slate-700/50 rounded-lg px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                                <div>
                                  {transferForm.destType==='member' ? (
                                    <>
                                      <span className="text-slate-600 dark:text-slate-300 font-semibold">{member.name}</span> →{' '}
                                      <span className="text-indigo-700 dark:text-indigo-300 font-semibold">{members.find(m=>m.id===transferForm.toMemberId)?.name}</span>{' '}
                                      <span className="text-blue-700 dark:text-blue-400 font-bold">{transferForm.count||0}회</span> 이동
                                    </>
                                  ) : (
                                    <>
                                      <span className="text-slate-600 dark:text-slate-300 font-semibold">{t?.name||tid}</span> →{' '}
                                      <span className="text-blue-700 dark:text-blue-300 font-semibold">{trainerMap[transferForm.toTid]?.name}</span>{' '}
                                      <span className="text-blue-700 dark:text-blue-400 font-bold">{transferForm.count||0}회</span> 이동
                                    </>
                                  )}
                                  {Number(transferForm.count) >= s.remaining && <span className="text-amber-700 dark:text-amber-400 font-bold ml-1">(전체 양도 → 출발 세션 제거)</span>}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {transferForm.destType==='member'
                                    ? '결제 기록은 원래 회원에게 유지 · 단가·정산비율은 그대로 이어받음'
                                    : '결제금·정산비율도 양도 비율만큼 함께 이전 · 과거 정산은 유지'}
                                </div>
                              </div>
                            )}
                            <div className="flex gap-2 justify-end">
                              <button onClick={()=>setTransferTid(null)} className="text-xs text-slate-500 dark:text-slate-400 hover:text-white px-3 py-1.5">취소</button>
                              <button onClick={()=>saveTransfer(tid)} disabled={busy} className="bg-blue-500 hover:bg-blue-400 text-white font-bold px-4 py-1.5 rounded-lg text-xs disabled:opacity-50">양도 실행</button>
                            </div>
                          </div>
                        ) : adjustTid===tid ? (
                          <div className="mt-3 pt-3 border-t border-slate-300 dark:border-slate-700 space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="text-[10px] text-slate-500">잔여</label>
                                <input type="number" min="0" value={adjustForm.remaining}
                                  onChange={e=>setAdjustForm(f=>({...f,remaining:e.target.value}))}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-400 dark:border-slate-600 text-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-sm font-mono"/>
                              </div>
                              <div>
                                <label className="text-[10px] text-slate-500">총 등록</label>
                                <input type="number" min="0" value={adjustForm.total}
                                  onChange={e=>setAdjustForm(f=>({...f,total:e.target.value}))}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-400 dark:border-slate-600 text-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-sm font-mono"/>
                              </div>
                            </div>
                            <div className="flex gap-2 justify-end">
                              <button onClick={()=>setAdjustTid(null)} className="text-xs text-slate-500 dark:text-slate-400 hover:text-white px-3 py-1.5">취소</button>
                              <button onClick={()=>saveAdjust(tid)} className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-1.5 rounded-lg text-xs">저장</button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3 pt-3 border-t border-slate-300 dark:border-slate-700 flex items-center gap-1.5 flex-wrap">
                            <button onClick={()=>deductOne(tid)} className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-red-500/20 hover:text-red-700 dark:hover:text-red-400 transition-colors">−1 차감</button>
                            <button onClick={()=>restoreOne(tid)} className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-emerald-500/20 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors">+1 복구</button>
                            <button onClick={()=>startAdjust(tid, s)} className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-blue-500/20 hover:text-blue-700 dark:hover:text-blue-400 transition-colors">직접 수정</button>
                            {s.remaining>0 && !s.monthly && trainers.length>1 && (
                              <button onClick={()=>startTransfer(tid, s)} className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-indigo-500/20 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors">↔ 양도</button>
                            )}
                            <button onClick={()=>removeSession(tid)} className="ml-auto px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:text-red-700 dark:hover:text-red-400 transition-colors">삭제</button>
                          </div>
                        )
                      )}
                    </div>
                  );
                })
              }
              {!showAddSess ? (
                <button onClick={()=>setShowAddSess(true)}
                  className="w-full py-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-amber-500/40 hover:text-amber-700 dark:hover:text-amber-400 text-sm font-semibold transition-colors">
                  + 세션 재등록 / 추가
                </button>
              ) : (
                <div className="bg-slate-100 dark:bg-slate-800 border border-amber-500/20 rounded-xl p-4 space-y-3">
                  <p className="text-xs text-amber-700 dark:text-amber-400 font-bold uppercase tracking-widest">세션 재등록 <span className="text-slate-500 normal-case font-normal tracking-normal">· 결제와 함께 기록됩니다</span></p>
                  <div>
                    <label className={LBL}>담당 트레이너</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {trainers.map(t=>{
                        const ex=(member.trainerSessions||{})[t.id];
                        return (
                          <div key={t.id} onClick={()=>{setAddTrainerId(t.id);setAddClassType('');}}
                            className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border cursor-pointer transition-colors select-none
                              ${addTrainerId===t.id?'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300':'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}>
                            <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{background:t.color}}/>
                            <span className="text-xs font-semibold truncate">{t.name}</span>
                            {ex&&<span className="text-[10px] text-slate-500 ml-auto">잔여{ex.remaining}</span>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {addTrainerId&&(
                    <div>
                      <label className={LBL}>수업 종류 (선택)</label>
                      <select value={addClassType} onChange={e=>setAddClassType(e.target.value)} className={INP}>
                        <option value="">선택 안 함</option>
                        {addTrainerCT.map(ct=><option key={ct} value={ct}>{ct}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className={LBL}>추가 세션 수</label><input type="number" min="1" max="300" value={addCount} onChange={e=>setAddCount(Number(e.target.value))} className={INP+" font-mono"}/></div>
                    <div><label className={LBL}>결제일 / 첫 수업일</label><input type="date" value={addSessDate} onChange={e=>setAddSessDate(e.target.value)} className={INP}/></div>
                  </div>

                  {/* 결제 정보 (재등록 시 결제+세션 함께 기록 — 정산 정합성) */}
                  <div className="border-t border-slate-300 dark:border-slate-700 pt-3 space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <span className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${addSessNoPay?'bg-slate-500 border-slate-500':'border-slate-400 dark:border-slate-600 bg-slate-100 dark:bg-slate-800'}`}>
                        {addSessNoPay&&<svg className="w-2.5 h-2.5 text-white" viewBox="0 0 10 8" fill="none"><path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                      </span>
                      <input type="checkbox" className="hidden" checked={addSessNoPay} onChange={e=>setAddSessNoPay(e.target.checked)} />
                      <span className="text-xs text-slate-500 dark:text-slate-400">결제 없이 세션만 추가 (증정·보정)</span>
                    </label>
                    {!addSessNoPay && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className={LBL}>결제 금액</label>
                          <input type="number" min="0" value={addSessAmount} onChange={e=>setAddSessAmount(e.target.value)} placeholder="예: 600000" className={INP+" font-mono"}/>
                        </div>
                        <div>
                          <label className={LBL}>결제 수단</label>
                          <select value={addSessMethod} onChange={e=>setAddSessMethod(e.target.value)} className={INP}>
                            <option value="카드">카드</option>
                            <option value="현금">현금</option>
                            <option value="계좌이체">계좌이체</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                  {addTrainerId&&(
                    <div className="bg-slate-200/50 dark:bg-slate-700/50 rounded-lg px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">{trainerMap[addTrainerId]?.name}</span>에게{' '}
                      <span className="text-amber-700 dark:text-amber-400 font-bold">{addCount}회</span> 추가 → 잔여{' '}
                      <span className="text-amber-700 dark:text-amber-400 font-bold">{((member.trainerSessions||{})[addTrainerId]?.remaining||0)+addCount}회</span>
                      {!addSessNoPay && addSessAmount>0 && <span className="text-slate-500 dark:text-slate-400"> · 결제 <span className="text-emerald-700 dark:text-emerald-400 font-bold">{Number(addSessAmount).toLocaleString()}원</span> 함께 기록</span>}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button onClick={()=>{setShowAddSess(false);setAddTrainerId('');}} className="py-2 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-white text-sm font-semibold transition-colors">취소</button>
                    <button onClick={handleAddSession} disabled={busy} className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-sm transition-colors disabled:opacity-50">등록</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ━━ 수납 탭 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          {tab==='payments' && (
            <div className="space-y-4">
              {/* [만료 정산 신규] 만료·임박 등록분 안내 — 관리자만 정산 처리 가능 */}
              {(() => {
                const lotsByTrainer = buildMemberSessionExpiry({ member, payments, settings: store.getSettings() });
                const actionable = Object.values(lotsByTrainer).flat().filter(l => l.remaining > 0 && (l.status === 'expired' || l.status === 'warning'));
                if (!actionable.length) return null;
                return (
                  <div className="space-y-2">
                    {actionable.map(l => (
                      <div key={l.id} className={`rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 ${l.status==='expired' ? 'bg-red-500/10 border-red-500/20' : 'bg-amber-500/10 border-amber-500/20'}`}>
                        <div>
                          <span className={`text-xs font-bold ${l.status==='expired' ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
                            {EXPIRY_STATUS_LABEL[l.status]} · {trainerMap[l.trainerId]?.name || '?'} 잔여 {l.remaining}회
                          </span>
                          <p className="text-[11px] text-slate-500 mt-0.5">만료일 {l.expiresAt || '-'}</p>
                        </div>
                        {user?.role==='admin' && (
                          <div className="flex gap-1 flex-shrink-0">
                            <button onClick={()=>handleChangeExpiry(l)}
                              className="text-[10px] px-2 py-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">
                              만료일 변경
                            </button>
                            {l.status==='expired' && (
                              <button onClick={()=>handleExpirySettlement(l)}
                                className="text-[10px] px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-bold">
                                정산 처리
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* 미수금 경보 */}
              {payments.some(p=>p.isUnpaid)&&(
                <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2.5 flex items-center gap-2">
                  <span className="text-red-700 dark:text-red-400 font-bold text-sm">⚠️ 미수금</span>
                  <span className="text-red-700 dark:text-red-400 text-xs">
                    {payments.filter(p=>p.isUnpaid).reduce((a,p)=>a+p.amount,0).toLocaleString()}원
                  </span>
                </div>
              )}

              {/* 수납 목록 */}
              {payments.length===0
                ? <p className="text-slate-600 text-sm text-center py-6">수납 기록이 없습니다</p>
                : [...payments].sort((a,b)=>b.paidAt.localeCompare(a.paidAt)).map(p=>(
                  <div key={p.id} className={`bg-slate-100 dark:bg-slate-800 rounded-xl p-3 border ${p.isUnpaid?'border-red-500/30':'border-slate-300 dark:border-slate-700'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black text-base text-slate-800 dark:text-slate-100">
                            {p.amount.toLocaleString()}원
                          </span>
                          {Array.isArray(p.methods)&&p.methods.length
                            ? <span className="text-xs font-bold flex flex-wrap gap-1">
                                {p.methods.map((mm,i)=>(
                                  <span key={i} className={METHOD_CLR[mm.method]||'text-slate-600 dark:text-slate-300'}>
                                    {METHOD_LBL[mm.method]||mm.method} {(Number(mm.amount)||0).toLocaleString()}{i<p.methods.length-1?' ·':''}
                                  </span>
                                ))}
                              </span>
                            : <span className={`text-xs font-bold ${METHOD_CLR[p.method]}`}>{METHOD_LBL[p.method]}</span>}
                          {p.isUnpaid&&<span className="text-[10px] bg-red-500/20 text-red-700 dark:text-red-400 border border-red-500/30 px-1.5 py-0.5 rounded font-bold">미수금</span>}
                          {p.isRefunded&&<span className="text-[10px] bg-slate-300/40 dark:bg-slate-600/40 text-slate-600 dark:text-slate-300 border border-slate-500/30 px-1.5 py-0.5 rounded font-bold">환불됨 {(p.refundAmount||0).toLocaleString()}원</span>}
                          {p.isNew&&<span className="text-[10px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded font-bold">신규{p.consultTrainerId?` · 상담 ${trainerMap[p.consultTrainerId]?.name||'?'}`:''}</span>}
                          {p.isReEnroll&&<span className="text-[10px] bg-blue-500/20 text-blue-700 dark:text-blue-400 border border-blue-500/30 px-1.5 py-0.5 rounded font-bold">재등록{p.reEnrollNo?` ${p.reEnrollNo}회차`:''}</span>}
                          {p.category==='edu_center'&&<span className="text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded font-bold">센터교육</span>}
                          {p.category==='edu_external'&&<span className="text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded font-bold">외부활동</span>}
                        </div>
                        <p className="text-slate-500 text-xs mt-0.5">{p.paidAt}</p>
                        {p.isReEnroll && (
                          <p className="text-[11px] mt-0.5">
                            <span className="text-slate-500">세션 시작일: </span>
                            <span className={p.sessionStartDate ? 'text-blue-700 dark:text-blue-300 font-semibold' : 'text-slate-500'}>
                              {p.sessionStartDate || '결제일과 동일'}
                            </span>
                            {user?.role==='admin' && (
                              <button onClick={()=>handleSetSessionStart(p)}
                                className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-500/30 font-bold">
                                수정
                              </button>
                            )}
                          </p>
                        )}
                        {p.trainerIds?.length>0 && (
                          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1">
                            담당: {Array.isArray(p.split)&&p.split.length
                              ? p.split.map(s=>`${trainerMap[s.trainerId]?.name||'?'} ${(Number(s.amount)||0).toLocaleString()}원`).join(' · ')
                              : p.trainerIds.map(id=>trainerMap[id]?.name||'?').join(', ')}
                          </p>
                        )}
                        {p.note&&<p className="text-slate-500 dark:text-slate-400 text-xs mt-1">{p.note}</p>}
                      </div>
                      {user?.role==='admin'&&(
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {!p.isUnpaid && (p.isRefunded
                            ? <button onClick={()=>handleCancelRefund(p.id)}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 font-bold">환불취소</button>
                            : <button onClick={()=>openRefundModal(p)}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-700 dark:text-red-300 hover:bg-red-500/30 font-bold">환불</button>
                          )}
                          <button onClick={()=>handleDeletePayment(p.id)}
                            className="text-slate-600 hover:text-red-700 dark:hover:text-red-400 text-xs transition-colors">🗑</button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              }

              {/* 수납 등록 폼 */}
              {!showAddPay ? (
                <button onClick={openAddPay}
                  className="w-full py-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-amber-500/40 hover:text-amber-700 dark:hover:text-amber-400 text-sm font-semibold transition-colors">
                  + 수납 등록
                </button>
              ) : (
                <div className="bg-slate-100 dark:bg-slate-800 border border-amber-500/20 rounded-xl p-4 space-y-3">
                  <p className="text-xs text-amber-700 dark:text-amber-400 font-bold uppercase tracking-widest">수납 등록</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className={LBL}>결제일</label><input type="date" value={payForm.paidAt} onChange={ppf('paidAt')} className={INP}/></div>
                    <div><label className={LBL}>금액 (원)</label><input type="number" min="0" value={payForm.amount} onChange={e=>onAmountChange(e.target.value)} placeholder="500000" className={INP+" font-mono"}/></div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className={LBL+" mb-0"}>결제 수단 (복합 선택 가능)</label>
                      {payForm.methodList.length>=2 && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold border bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-500/40">
                          복합 {payForm.methodList.length}수단
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {[['pay','페이'],['transfer','계좌'],['cash','현금'],['cash_receipt','현금영수증'],['card1','카드1'],['card2','카드2']].map(([v,l])=>{
                        const on = payForm.methodList.length
                          ? payForm.methodList.some(x=>x.method===v)
                          : payForm.method===v;
                        return (
                          <div key={v} onClick={()=>toggleMethod(v)}
                            className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer text-center transition-colors select-none
                              ${on?'bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-400':'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-500'}`}>
                            {l}
                          </div>
                        );
                      })}
                    </div>
                    {/* 복합결제(2개 이상)일 때만 — 수단별 금액 입력 */}
                    {payForm.methodList.length>=2 && (() => {
                      const mTotal = payForm.methodList.reduce((s,x)=>s+(Number(x.amount)||0),0);
                      return (
                        <div className="mt-2 bg-white dark:bg-slate-900/60 border border-sky-500/20 rounded-xl p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">수단별 금액 (예: 카드 80만 + 페이 20만)</span>
                            <button type="button"
                              onClick={()=>setPayForm(p=>({...p, methodList: evenMethods(p.methodList.map(x=>x.method), p.amount)}))}
                              className="text-[11px] px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 hover:border-sky-500/40">균등</button>
                          </div>
                          {payForm.methodList.map(x=>(
                            <div key={x.method} className="flex items-center gap-2">
                              <span className={`text-xs font-bold w-20 flex-shrink-0 ${METHOD_CLR[x.method]||'text-slate-600 dark:text-slate-300'}`}>{METHOD_LBL[x.method]||x.method}</span>
                              <input type="number" min="0" value={x.amount}
                                onChange={e=>onMethodAmount(x.method, e.target.value)}
                                className="flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-xs font-mono text-right"/>
                              <span className="text-[11px] text-slate-500 flex-shrink-0">원</span>
                            </div>
                          ))}
                          <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800 text-xs">
                            <span className="text-slate-500">수단 합계</span>
                            <span className={`font-mono font-bold ${mTotal===(Number(payForm.amount)||0)?'text-emerald-700 dark:text-emerald-400':'text-amber-700 dark:text-amber-400'}`}>
                              {mTotal.toLocaleString()}원
                              {mTotal!==(Number(payForm.amount)||0) && ` (총액 ${(Number(payForm.amount)||0).toLocaleString()}원)`}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                  <div>
                    {(() => {
                      const registered = Object.keys(member.trainerSessions || {});
                      const sel = payForm.trainerIds;
                      const mode = sel.length >= 2 ? '다중' : (sel.length === 1 ? '단독' : '미선택');
                      const modeClr = sel.length >= 2
                        ? 'bg-violet-500/20 text-violet-700 dark:text-violet-300 border-violet-500/40'
                        : sel.length === 1
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                          : 'bg-red-500/20 text-red-700 dark:text-red-300 border-red-500/40';
                      return (
                        <>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className={LBL+" mb-0"}>담당 트레이너 · 정산</label>
                            <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${modeClr}`}>
                              {mode}{sel.length >= 2 ? ` · 1/${sel.length} 정산` : sel.length === 1 ? ' 정산' : ''}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mb-2">
                            등록된 담당 트레이너가 자동 선택됩니다. 결제 전 단독/다중 여부를 확인하고 조정하세요.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {trainers.map(t=>{
                              const on  = sel.includes(t.id);
                              const reg = registered.includes(t.id);
                              return (
                                <div key={t.id} onClick={()=>togglePayTrainer(t.id)}
                                  className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors select-none flex items-center gap-1.5
                                    ${on?'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400':'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-500'}`}>
                                  <span className="w-2 h-2 rounded-full" style={{background:t.color||'#94a3b8'}}/>
                                  {t.name}
                                  {reg && <span className="text-[10px] px-1 rounded bg-slate-200/70 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300">담당</span>}
                                </div>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()}
                  </div>

                  {/* 다중(2명 이상)일 때만 — 트레이너별 금액/비율 분배 (기본 5:5) */}
                  {payForm.trainerIds.length >= 2 && (() => {
                    const total = payForm.trainerIds.reduce((s,id)=>
                      s + (Number(payForm.split.find(x=>x.trainerId===id)?.amount)||0), 0);
                    return (
                      <div className="bg-white dark:bg-slate-900/60 border border-violet-500/20 rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className={LBL+" mb-0"}>트레이너별 분배 (기본 5:5 · 비율/금액 조정)</label>
                          <button type="button"
                            onClick={()=>setPayForm(p=>({...p, split: evenSplit(p.trainerIds, p.amount)}))}
                            className="text-[11px] px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-violet-700 dark:hover:text-violet-300 hover:border-violet-500/40">
                            5:5 균등
                          </button>
                        </div>
                        {payForm.trainerIds.map(id=>{
                          const t = trainerMap[id];
                          const amt = Number(payForm.split.find(x=>x.trainerId===id)?.amount)||0;
                          const pct = total>0 ? Math.round(amt/total*100) : 0;
                          return (
                            <div key={id} className="flex items-center gap-2">
                              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 w-24 flex-shrink-0">
                                <span className="w-2 h-2 rounded-full" style={{background:t?.color||'#94a3b8'}}/>
                                {t?.name||'?'}
                              </span>
                              <div className="flex items-center gap-1">
                                <input type="number" min="0" max="100" value={pct}
                                  onChange={e=>onSplitRatio(id, e.target.value)}
                                  className="w-14 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-xs font-mono text-right"/>
                                <span className="text-[11px] text-slate-500">%</span>
                              </div>
                              <div className="flex items-center gap-1 flex-1">
                                <input type="number" min="0" value={amt}
                                  onChange={e=>onSplitAmount(id, e.target.value)}
                                  className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-xs font-mono text-right"/>
                                <span className="text-[11px] text-slate-500 flex-shrink-0">원</span>
                              </div>
                            </div>
                          );
                        })}
                        <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800 text-xs">
                          <span className="text-slate-500">분배 합계</span>
                          <span className={`font-mono font-bold ${total===(Number(payForm.amount)||0)?'text-emerald-700 dark:text-emerald-400':'text-amber-700 dark:text-amber-400'}`}>
                            {total.toLocaleString()}원
                            {total!==(Number(payForm.amount)||0) && ` (총액 ${(Number(payForm.amount)||0).toLocaleString()}원)`}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                  {payForm.trainerIds.length > 0 && (
                    <div className="bg-white dark:bg-slate-900/60 border border-emerald-500/20 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className={LBL+" mb-0"}>세션 자동 추가</label>
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold">
                          수납 저장 시 같이 반영
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        입력한 회차만 총 세션과 잔여 세션에 자동 추가됩니다. 0회 또는 빈칸은 세션 변경 없이 수납만 저장됩니다.
                      </p>
                      <div className="space-y-2">
                        {syncSessionAdds(payForm.trainerIds, payForm.sessionAdds).map(row => {
                          const t = trainerMap[row.trainerId];
                          const typeOptions = t?.classTypes?.length ? t.classTypes : (member.classTypes || []);
                          return (
                            <div key={row.trainerId} className="grid grid-cols-1 sm:grid-cols-[minmax(88px,1fr)_96px_minmax(110px,1.2fr)] gap-2 items-center">
                              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 min-w-0">
                                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{background:t?.color||'#94a3b8'}}/>
                                <span className="truncate">{t?.name||'트레이너'}</span>
                              </span>
                              <div className="flex items-center gap-1">
                                <input type="number" min="0" value={row.count}
                                  onChange={e=>updatePaySessionAdd(row.trainerId, { count:e.target.value })}
                                  placeholder="0"
                                  className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-xs font-mono text-right"/>
                                <span className="text-[11px] text-slate-500 flex-shrink-0">회</span>
                              </div>
                              <select value={row.classType}
                                onChange={e=>updatePaySessionAdd(row.trainerId, { classType:e.target.value })}
                                className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-2 py-1.5 text-xs">
                                <option value="">수업종류</option>
                                {typeOptions.map(ct => <option key={ct} value={ct}>{ct}</option>)}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div>
                    <label className={LBL}>매출 구분</label>
                    <div className="grid grid-cols-3 gap-2">
                      {[['normal','일반 수업'],['edu_center','센터교육'],['edu_external','외부활동']].map(([v,l])=>(
                        <div key={v} onClick={()=>setPayForm(p=>({...p,category:v}))}
                          className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer text-center transition-colors select-none
                            ${payForm.category===v?'bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-400':'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-500'}`}>
                          {l}
                        </div>
                      ))}
                    </div>
                    {payForm.category!=='normal' &&
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        {payForm.category==='edu_center'?'센터 내 교육 — 트레이너 90% 지급':'외부 활동 — 트레이너 100% 지급'}
                      </p>}
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <div onClick={()=>setPayForm(p=>({...p,isUnpaid:!p.isUnpaid}))}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer transition-colors select-none
                        ${payForm.isUnpaid?'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400':'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-500'}`}>
                      <span className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${payForm.isUnpaid?'bg-red-500 border-red-500':'border-slate-400 dark:border-slate-600 bg-slate-100 dark:bg-slate-800'}`}>
                        {payForm.isUnpaid&&<svg className="w-2.5 h-2.5 text-white" viewBox="0 0 10 8" fill="none"><path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                      </span>
                      <span className="text-xs font-semibold">미수금</span>
                    </div>
                    <div onClick={()=>setPayForm(p=>({...p,isNew:!p.isNew, isReEnroll:false}))}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer transition-colors select-none
                        ${payForm.isNew?'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400':'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-500'}`}>
                      <span className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${payForm.isNew?'bg-emerald-500 border-emerald-500':'border-slate-400 dark:border-slate-600 bg-slate-100 dark:bg-slate-800'}`}>
                        {payForm.isNew&&<svg className="w-2.5 h-2.5 text-white" viewBox="0 0 10 8" fill="none"><path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                      </span>
                      <span className="text-xs font-semibold">신규등록</span>
                    </div>
                    <div onClick={()=>setPayForm(p=>{
                      const turningOn = !p.isReEnroll;
                      // 켤 때: 기존 재등록 결제 건수 + 1을 자동 제안(첫 기입 후 자동 적용)
                      const nextNo = (payments.filter(x=>x.isReEnroll).length) + 1;
                      return { ...p, isReEnroll:turningOn, isNew:false,
                        reEnrollNo: turningOn ? (p.reEnrollNo || String(nextNo)) : '' };
                    })}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer transition-colors select-none
                        ${payForm.isReEnroll?'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-400':'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-500'}`}>
                      <span className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${payForm.isReEnroll?'bg-blue-500 border-blue-500':'border-slate-400 dark:border-slate-600 bg-slate-100 dark:bg-slate-800'}`}>
                        {payForm.isReEnroll&&<svg className="w-2.5 h-2.5 text-white" viewBox="0 0 10 8" fill="none"><path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                      </span>
                      <span className="text-xs font-semibold">재등록</span>
                    </div>
                  </div>

                  {/* 신규등록 — 상담 트레이너(신규 인센티브·신규매출 귀속 대상) 1명 선택 */}
                  {payForm.isNew && (
                    <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl px-3 py-2.5">
                      <label className={LBL}>상담 트레이너 (신규 인센티브 귀속)</label>
                      <div className="flex flex-wrap gap-2">
                        {trainers.map(t=>{
                          const on = payForm.consultTrainerId===t.id;
                          return (
                            <div key={t.id} onClick={()=>setPayForm(p=>({...p, consultTrainerId: on?'':t.id}))}
                              className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer select-none flex items-center gap-1.5
                                ${on?'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400':'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-500'}`}>
                              <span className="w-2 h-2 rounded-full" style={{background:t.color||'#94a3b8'}}/>{t.name}
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1.5">신규 인센티브와 60% 정산비율의 '신규매출'은 이 상담 트레이너에게 귀속됩니다(담당과 별개).</p>
                    </div>
                  )}

                  {/* 재등록 회차 — 체크 시에만 표시, 자동 제안값 수정 가능 */}
                  {payForm.isReEnroll && (
                    <div className="bg-blue-500/5 border border-blue-500/20 rounded-xl px-3 py-2.5">
                      <label className={LBL}>재등록 회차</label>
                      <div className="flex items-center gap-2">
                        <input type="number" min="1" value={payForm.reEnrollNo}
                          onChange={ppf('reEnrollNo')}
                          className={INP+" font-mono w-24"}/>
                        <span className="text-sm text-blue-700 dark:text-blue-400 font-bold">회차</span>
                        <span className="text-[11px] text-slate-500">
                          (자동 제안: {payments.filter(x=>x.isReEnroll).length + 1}회차 · 수정 가능)
                        </span>
                      </div>
                      <div className="mt-3">
                        <label className={LBL}>세션 시작일 <span className="text-slate-500 normal-case font-normal tracking-normal">· 선택 · 결제일과 다를 때만</span></label>
                        <input type="date" value={payForm.sessionStartDate} onChange={ppf('sessionStartDate')} className={INP}/>
                        <p className="text-[11px] text-slate-500 mt-1.5">
                          결제는 늦게 했지만 수업은 먼저 시작한 경우, 이 회차 세션이 실제 소진되기 시작한 날짜를 넣으세요.
                          비워두면 결제일 기준으로 회차가 정해집니다. (매출은 항상 결제일 기준 — 이 날짜는 회차 소진 순서에만 반영)
                        </p>
                      </div>
                    </div>
                  )}
                  <div><label className={LBL}>메모</label><input value={payForm.note} onChange={ppf('note')} placeholder="PT 10회 등록" className={INP}/></div>
                  <div className="flex gap-2">
                    <button onClick={()=>setShowAddPay(false)} className="py-2 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-white text-sm font-semibold transition-colors">취소</button>
                    <button onClick={handleAddPayment} disabled={busy} className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-sm transition-colors disabled:opacity-50">등록</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ━━ 신체정보 탭 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          {tab==='body' && (
            <div className="space-y-4">
              {bodyRecords.length===0
                ? <p className="text-slate-600 text-sm text-center py-6">신체정보 기록이 없습니다</p>
                // [버그 수정 2026-09] 같은 날짜에 기록이 두 건 이상이면(예: AI 측정
                // 자동저장 + 트레이너 수동 등록을 같은 날 둘 다 한 경우) recordedAt
                // 문자열 비교만으로는 동점이 나고, 정렬은 안정 정렬이라 동점인 항목은
                // "먼저 생성된" 순서 그대로 남아 정작 나중에 등록한 최신 기록이 아래로
                // 밀려나며 "최신" 배지가 옛 기록에 붙는 문제가 있었다. 정렬 전에 배열을
                // 뒤집어(cache 저장 순서=생성 오름차순 → 뒤집으면 생성 내림차순) 동점일
                // 때도 가장 최근에 만든 기록이 위로 오도록 한다.
                : [...bodyRecords].reverse().sort((a,b)=>b.recordedAt.localeCompare(a.recordedAt)).map((r,idx)=>(
                  <div key={r.id} className={`bg-slate-100 dark:bg-slate-800 rounded-xl p-3 border ${idx===0?'border-amber-500/30':'border-slate-300 dark:border-slate-700'}`}>
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold">{r.recordedAt}</span>
                          {idx===0&&<span className="text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded font-bold">최신</span>}
                          {r.note&&<span className="text-xs text-slate-500">{r.note}</span>}
                        </div>
                        {/* [모미 신규] 컨디션 필드가 있을 때만 표시(체중만 기록한 기존 데이터는 그대로) */}
                        {(r.fatigue!=null || r.painNrs!=null || r.prs!=null || r.sleepQuality!=null || r.sleepHours!=null || r.conditionMemo) && (
                          <div className="flex items-center gap-2 mb-2 flex-wrap">
                            {r.conditionStatus && (
                              <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                r.conditionStatus==='risk' ? 'bg-red-500/20 text-red-700 dark:text-red-400'
                                : r.conditionStatus==='caution' ? 'bg-amber-500/20 text-amber-700 dark:text-amber-400'
                                : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                              }`}>컨디션 {{normal:'정상',caution:'주의',risk:'위험'}[r.conditionStatus] || r.conditionStatus}</span>
                            )}
                            {r.fatigue!=null && <span className="text-xs text-slate-500 dark:text-slate-400">피로도 {r.fatigue}/5</span>}
                            {r.painNrs!=null && <span className="text-xs text-slate-500 dark:text-slate-400">통증 {r.painNrs}/10</span>}
                            {r.prs!=null && <span className="text-xs text-slate-500 dark:text-slate-400">회복 느낌(PRS) {r.prs}/10</span>}
                            {r.sleepQuality!=null && <span className="text-xs text-slate-500 dark:text-slate-400">수면 {r.sleepQuality}/5{r.sleepHours!=null ? ` · ${r.sleepHours}시간` : ''}</span>}
                            {r.sleepQuality==null && r.sleepHours!=null && <span className="text-xs text-slate-500 dark:text-slate-400">수면 {r.sleepHours}시간</span>}
                            {r.conditionMemo && <span className="text-xs text-slate-500">“{r.conditionMemo}”</span>}
                          </div>
                        )}
                        <div className="grid grid-cols-4 gap-2">
                          <div className="text-center bg-slate-200/50 dark:bg-slate-700/50 rounded-lg p-2">
                            <p className="text-[10px] text-slate-500 mb-0.5">신장</p>
                            <p className="font-mono font-black text-sm text-slate-800 dark:text-slate-100">{r.height??'-'}<span className="text-slate-500 text-[10px]">cm</span></p>
                          </div>
                          <div className="text-center bg-slate-200/50 dark:bg-slate-700/50 rounded-lg p-2">
                            <p className="text-[10px] text-slate-500 mb-0.5">체중</p>
                            <p className="font-mono font-black text-sm text-slate-800 dark:text-slate-100">{r.weight??'-'}<span className="text-slate-500 text-[10px]">kg</span></p>
                          </div>
                          <div className="text-center bg-slate-200/50 dark:bg-slate-700/50 rounded-lg p-2">
                            <p className="text-[10px] text-slate-500 mb-0.5">최고혈압</p>
                            <p className="font-mono font-black text-sm text-orange-700 dark:text-orange-400">{r.systolic??'-'}<span className="text-slate-500 text-[10px]">mmHg</span></p>
                          </div>
                          <div className="text-center bg-slate-200/50 dark:bg-slate-700/50 rounded-lg p-2">
                            <p className="text-[10px] text-slate-500 mb-0.5">최저혈압</p>
                            <p className="font-mono font-black text-sm text-blue-700 dark:text-blue-400">{r.diastolic??'-'}<span className="text-slate-500 text-[10px]">mmHg</span></p>
                          </div>
                        </div>
                      </div>
                      {user?.role==='admin'&&(
                        <button onClick={()=>handleDeleteBody(r.id)} className="text-slate-600 hover:text-red-700 dark:hover:text-red-400 text-xs ml-2 flex-shrink-0 transition-colors">🗑</button>
                      )}
                    </div>
                  </div>
                ))
              }
              {!showAddBody ? (
                <button onClick={()=>setShowAddBody(true)}
                  className="w-full py-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-amber-500/40 hover:text-amber-700 dark:hover:text-amber-400 text-sm font-semibold transition-colors">
                  + 신체정보 등록
                </button>
              ) : (
                <div className="bg-slate-100 dark:bg-slate-800 border border-amber-500/20 rounded-xl p-4 space-y-3">
                  <p className="text-xs text-amber-700 dark:text-amber-400 font-bold uppercase tracking-widest">신체정보 등록</p>
                  <div><label className={LBL}>측정일</label><input type="date" value={bodyForm.recordedAt} onChange={pbf('recordedAt')} className={INP}/></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className={LBL}>신장(cm)</label><input type="number" step="0.1" value={bodyForm.height} onChange={pbf('height')} placeholder="175.0" className={INP+" font-mono"}/></div>
                    <div><label className={LBL}>체중(kg)</label><input type="number" step="0.1" value={bodyForm.weight} onChange={pbf('weight')} placeholder="70.0" className={INP+" font-mono"}/></div>
                    <div><label className={LBL}>최고혈압(mmHg)</label><input type="number" step="1" value={bodyForm.systolic} onChange={pbf('systolic')} placeholder="120" className={INP+" font-mono"}/></div>
                    <div><label className={LBL}>최저혈압(mmHg)</label><input type="number" step="1" value={bodyForm.diastolic} onChange={pbf('diastolic')} placeholder="80" className={INP+" font-mono"}/></div>
                  </div>
                  <div><label className={LBL}>메모</label><input value={bodyForm.note} onChange={pbf('note')} placeholder="최초 측정" className={INP}/></div>
                  {/* [모미 신규] 오늘의 컨디션 — 트레이너가 대신 입력할 때도 같은 폼에서 처리 */}
                  <div>
                    <label className={LBL}>회복 느낌 PRS(0~10) <span className="font-normal normal-case text-slate-500">— 0 전혀 회복 안 됨 · 10 완전히 회복</span></label>
                    <div className="mt-1 grid grid-cols-11 gap-1" role="group" aria-label="회복 느낌 PRS(0~10)">
                      {Array.from({ length: 11 }, (_, i) => i).map((n) => {
                        const on = bodyForm.prs === String(n);
                        return (
                          <button key={n} type="button" aria-pressed={on} data-testid={`member-prs-${n}`}
                            onClick={() => setBodyForm((p) => ({ ...p, prs: on ? '' : String(n) }))}
                            className={`rounded-lg py-2 text-xs font-black border ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'}`}>
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className={LBL}>피로도(1~5) <span className="font-normal normal-case text-slate-500">— 1 안 피곤 · 5 매우 피곤</span></label>
                    <div className="mt-1 grid grid-cols-5 gap-1" role="group" aria-label="피로도(1~5)">
                      {[1, 2, 3, 4, 5].map((n) => {
                        const on = bodyForm.fatigue === String(n);
                        return (
                          <button key={n} type="button" aria-pressed={on} data-testid={`member-fatigue-${n}`}
                            onClick={() => setBodyForm((p) => ({ ...p, fatigue: on ? '' : String(n) }))}
                            className={`rounded-lg py-2 text-xs font-black border ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'}`}>
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className={LBL}>통증 NRS(0~10) <span className="font-normal normal-case text-slate-500">— 0 없음 · 10 최악</span></label>
                    <div className="mt-1 grid grid-cols-11 gap-1" role="group" aria-label="통증 NRS(0~10)">
                      {Array.from({ length: 11 }, (_, i) => i).map((n) => {
                        const on = bodyForm.painNrs === String(n);
                        return (
                          <button key={n} type="button" aria-pressed={on} data-testid={`member-painNrs-${n}`}
                            onClick={() => setBodyForm((p) => ({ ...p, painNrs: on ? '' : String(n) }))}
                            className={`rounded-lg py-2 text-xs font-black border ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'}`}>
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className={LBL}>수면 컨디션(1~5) <span className="font-normal normal-case text-slate-500">— 1 매우 나쁨 · 5 매우 좋음</span></label>
                    <div className="mt-1 grid grid-cols-5 gap-1" role="group" aria-label="수면 컨디션">
                      {[1, 2, 3, 4, 5].map((n) => {
                        const on = bodyForm.sleepQuality === String(n);
                        return (
                          <button key={n} type="button" aria-pressed={on} data-testid={`member-sleepQuality-${n}`}
                            onClick={() => setBodyForm((p) => ({ ...p, sleepQuality: on ? '' : String(n) }))}
                            className={`rounded-lg py-2 text-xs font-black border ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'}`}>
                            {n}
                          </button>
                        );
                      })}
                    </div>
                    <input type="number" min="0" max="24" step="0.5" value={bodyForm.sleepHours} onChange={pbf('sleepHours')} placeholder="수면 시간(시간) 예) 6.5" className={INP+" font-mono mt-2"}/>
                  </div>
                  <div><label className={LBL}>컨디션 메모</label><input value={bodyForm.conditionMemo} onChange={pbf('conditionMemo')} placeholder="예) 어제 스쿼트 후 무릎이 뻐근해요" maxLength={200} className={INP}/></div>
                  <div className="flex gap-2">
                    <button onClick={()=>setShowAddBody(false)} className="py-2 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-white text-sm font-semibold transition-colors">취소</button>
                    <button onClick={handleAddBody} className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-sm transition-colors">등록</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ━━ 측정이력 탭 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          {tab==='ai' && (
            <div>
              <MemberMeasureHistory
                key={aiRefreshKey}
                member={member}
                onNewMeasure={() => setShowAiModal(true)}
              />
            </div>
          )}

          {/* ━━ 영양 기록 탭 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          {tab==='nutrition' && (
            <NutritionTab memberRef={member.id} />
          )}

          {/* ━━ 메모 탭 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          {tab==='memo' && (
            <MemoTab member={member} onSave={memo=>{store.updateMember(member.id,{memo});refresh();onUpdate?.();}}/>
          )}
        </div>

        {/* AI 측정 모달 */}
        {expiryTarget && (
          <ExpirySettleModal targets={[expiryTarget]} onConfirm={confirmExpirySettlement} onClose={() => setExpiryTarget(null)} />
        )}
        {showAiModal && (
          <AiMeasureReport
            member={member}
            onClose={() => setShowAiModal(false)}
            onSaved={() => { setAiRefreshKey(k => k+1); setShowAiModal(false); refresh(); }}
          />
        )}

        {/* 환불 수정 모달 — 위약금·진행분·카드수수료·부가세를 각각 수동으로 고칠 수 있다.
            환불액은 이 4개 값에서 항상 다시 계산되는 파생값(직접 입력 불가)이라 숫자가 어긋나지 않는다. */}
        {refundDraft && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
            onClick={()=>setRefundDraft(null)}>
            <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl w-full max-w-md p-5 space-y-4"
              onClick={e=>e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-black text-white">환불 처리 · {member.name}</h2>
                <button onClick={()=>setRefundDraft(null)} className="text-slate-500 dark:text-slate-400 hover:text-white text-xl leading-none">×</button>
              </div>
              <p className="text-xs text-slate-500 -mt-2">
                총 결제액 {refundDraft.amount.toLocaleString()}원 · {refundUnitPriceBasisLabel()}
              </p>

              <RefundField label="위약금 (계약서 4항 10%)" value={refundDraft.penalty}
                suggested={Math.round(refundDraft.amount*0.10)}
                onChange={v=>setRefundDraft(d=>({...d, penalty:v}))}/>
              <RefundField label="진행분 (이미 수업한 회차 × 단가)" value={refundDraft.usedAmount}
                suggested={refundDraft.suggestedUsed}
                onChange={v=>setRefundDraft(d=>({...d, usedAmount:v}))}/>
              <RefundField label="카드수수료" value={refundDraft.cardFee}
                onChange={v=>setRefundDraft(d=>({...d, cardFee:v}))}/>
              <RefundField label="부가세" value={refundDraft.vat}
                onChange={v=>setRefundDraft(d=>({...d, vat:v}))}/>

              <div className="rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 p-3 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-600 dark:text-slate-300">환불액</span>
                <span className="text-xl font-black text-red-700 dark:text-red-300 font-mono">{refundDraftTotal.toLocaleString()}원</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                ※ 이 회원의 잔여 세션은 0으로 정리됩니다. 진행분 수업료는 트레이너 정산에 그대로 남습니다.
              </p>

              <div className="flex gap-2 pt-1">
                <button onClick={()=>setRefundDraft(null)}
                  className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm font-semibold hover:text-white transition-colors">취소</button>
                <button onClick={confirmRefundPayment}
                  className="flex-1 bg-red-500 hover:bg-red-400 text-white font-bold py-2.5 rounded-xl text-sm transition-colors">환불 확정</button>
              </div>
            </div>
          </div>
        )}

        {/* [2026-08-10 추가] 세션 양도 대상 "신규 회원" 등록 — 기존 회원가입 흐름을
            그대로 재사용(건강고지·서명 등 정식 절차를 그대로 밟게 하기 위함).
            완료되면 방금 만든 회원을 바로 양도 대상으로 지정한다. */}
        {showTransferNewMember && (
          <MemberRegister
            trainers={trainers}
            onCancel={()=>setShowTransferNewMember(false)}
            onSuccess={(newMember)=>{
              setShowTransferNewMember(false);
              if (newMember?.id) setTransferForm(f=>({ ...f, toMemberId:newMember.id }));
            }}
          />
        )}
      </div>
    </div>
  );
}

// 환불 모달의 숫자 입력 한 줄 — 자동계산값과 다르면 "되돌리기" 링크를 보여준다.
function RefundField({ label, value, suggested, onChange }) {
  const changed = suggested != null && Number(suggested) !== (Number(value) || 0);
  return (
    <div>
      <label className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 block">{label}</label>
      <input
        type="number"
        value={value}
        onChange={e => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-sm font-mono focus:outline-none focus:border-amber-500"
      />
      {changed && (
        <button type="button" onClick={() => onChange(suggested)}
          className="mt-1 text-[11px] text-amber-700 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300">
          자동 계산값 {Number(suggested).toLocaleString()}원으로 되돌리기
        </button>
      )}
    </div>
  );
}

// 영양 기록 탭 — 회원이 영양 앱(nutrition-cms)에 기록한 하루 요약을 보고,
// 담당 선생님이 피드백을 남긴다. teacher-nutrition.js가 담당 회원 여부를
// 서버에서 다시 검증하므로(memberHasTrainer), 여기서는 memberRef만 넘긴다.
// 회원이 아직 영양 앱과 연결하지 않았거나 기록이 없으면 요약·피드백 모두
// 빈 배열로 온다 — 별도 "연결 여부" API는 없으므로 빈 상태 안내로 갈음한다.
function NutritionTab({ memberRef }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summaries, setSummaries] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const load = () => {
    setLoading(true);
    setError('');
    Promise.all([fetchNutritionSummaries(memberRef), fetchNutritionFeedback(memberRef)])
      .then(([s, f]) => { setSummaries(s); setFeedback(f); })
      .catch(e => setError(e.message || '영양 데이터를 불러오지 못했습니다.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [memberRef]);

  const handleSend = async () => {
    const text = message.trim();
    if (!text) return;
    setSending(true);
    try {
      await sendNutritionFeedback(memberRef, text);
      setMessage('');
      load();
    } catch (e) {
      setError(e.message || '피드백 전송에 실패했습니다.');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">불러오는 중…</div>;
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs px-3 py-2">{error}</div>
      )}

      {/* 최근 하루 요약 */}
      <div>
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">최근 기록</h3>
        {summaries.length === 0 ? (
          <div className="bg-slate-100 dark:bg-slate-800 rounded-xl p-4 text-sm text-slate-600 dark:text-slate-300">
            아직 기록이 없습니다. 회원이 영양 앱과 연결한 뒤 하루 기록을 남기면 여기에 표시됩니다.
          </div>
        ) : (
          <div className="space-y-2">
            {summaries.slice(0, 7).map(s => (
              <div key={s.date} className="bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2.5 flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{s.date}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {Math.round(s.totals?.calories || 0)} kcal · 물 {s.totals?.waterMl || 0}mL
                    {s.totals?.recordedMealCount != null ? ` · 식사 ${s.totals.recordedMealCount}회` : ''}
                  </p>
                </div>
                {s.dayCompleted && (
                  <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-1 rounded-full">완료</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 피드백 이력 + 작성 */}
      <div>
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">피드백</h3>
        <div className="space-y-2 mb-3">
          {feedback.length === 0 ? (
            <div className="bg-slate-100 dark:bg-slate-800 rounded-xl p-4 text-sm text-slate-600 dark:text-slate-300">
              아직 남긴 피드백이 없습니다.
            </div>
          ) : (
            feedback.map(f => (
              <div key={f.feedbackId} className="bg-slate-100 dark:bg-slate-800 rounded-xl p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{f.teacherDisplayName || '담당 선생님'}</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{String(f.createdAt || '').slice(0, 10)}</span>
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-line">{f.message}</p>
                {f.reply && (
                  <div className="mt-2 pl-3 border-l-2 border-amber-500/40">
                    <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 mb-0.5">회원 답변</p>
                    <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line">{f.reply}</p>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
        <div className="space-y-2">
          <textarea rows={3} value={message} onChange={e => setMessage(e.target.value)}
            placeholder="회원에게 남길 피드백을 입력하세요"
            className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:border-amber-500" />
          <button onClick={handleSend} disabled={sending || !message.trim()}
            className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold py-2 rounded-xl text-sm transition-colors">
            {sending ? '전송 중…' : '피드백 보내기'}
          </button>
        </div>
      </div>
    </div>
  );
}

function MemoTab({ member, onSave }) {
  const [editing, setEditing] = useState(false);
  const [memo, setMemo]       = useState(member.memo||'');
  return editing ? (
    <div className="space-y-3">
      <textarea rows={8} value={memo} onChange={e=>setMemo(e.target.value)}
        className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:border-amber-500"/>
      <div className="flex gap-2">
        <button onClick={()=>{setMemo(member.memo||'');setEditing(false);}} className="py-2 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm font-semibold hover:text-white transition-colors">취소</button>
        <button onClick={()=>{onSave(memo);setEditing(false);}} className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-sm transition-colors">저장</button>
      </div>
    </div>
  ) : (
    <div className="bg-slate-100 dark:bg-slate-800 rounded-xl p-4 min-h-36">
      <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">{memo||<span className="text-slate-600">메모가 없습니다</span>}</p>
      <button onClick={()=>setEditing(true)} className="mt-4 text-xs text-amber-700 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 font-semibold transition-colors">✏️ 메모 편집</button>
    </div>
  );
}
