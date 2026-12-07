// 문진 입력 폼·출석 후 체크 팝업이 예외 없이 그려지고, 등록·회원상세·스케줄에 연결돼 있는지 확인한다.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { renderToString } from 'react-dom/server';
import MemberIntakeForm from '../components/members/MemberIntakeForm.jsx';
import ClassCheckPopup, { buildClassCheckRecord, buildClassCheckMemo } from '../components/schedule/ClassCheckPopup.jsx';
import MemberTestRecommendationPanel from '../components/ai/MemberTestRecommendationPanel.jsx';
import { emptyIntake } from '../ai-measure/core/memberIntake';
import { evaluateCondition } from '../ai-measure/core/conditionAssessment';
import { buildMemberTestRecommendations } from '../ai-measure/core/memberTestRecommendation';

const src = (...p) => readFileSync(join(process.cwd(), ...p), 'utf8');
const render = (props) => renderToString(React.createElement(MemberIntakeForm, { onChange() {}, gender: 'male', birthDate: '1990-05-05', ...props }));

describe('문진 입력 폼 렌더', () => {
  it('동의 전에는 공통 문항만 보이고 통증·부상 문항은 숨긴다', () => {
    const html = render({ value: emptyIntake() });
    expect(html).toContain('방문 목적');
    expect(html).toContain('건강정보 수집·이용 동의');
    expect(html).not.toContain('현재 통증·불편한 부위');
    expect(html).not.toContain('12. 운동 안전 확인');
  });

  it('동의 후에는 통증 부위를 "없음" 기본 선택 없이 보여준다', () => {
    const html = render({ value: { ...emptyIntake(), healthConsent: true } });
    expect(html).toContain('현재 통증·불편한 부위');
    expect(html).toContain('12. 운동 안전 확인');
    expect(html).toMatch(/data-testid="intake-pain-none"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*data-testid="intake-pain-none"/);
  });

  it('성별·연령에 맞는 스크리닝 문항만 보인다 (임신=여성, 낙상=60세 이상)', () => {
    const male = render({ value: { ...emptyIntake(), healthConsent: true }, gender: 'male' });
    expect(male).not.toContain('임신 중');
    expect(male).not.toContain('넘어진 적');
    const femaleSenior = render({ value: { ...emptyIntake(), healthConsent: true }, gender: 'female', birthDate: '1950-01-01' });
    expect(femaleSenior).toContain('임신 중');
    expect(femaleSenior).toContain('넘어진 적');
  });

  it('만 14세 미만이면 보호자 동의 안내를 보여준다', () => {
    expect(render({ value: emptyIntake(), birthDate: '2016-01-01' })).toContain('intake-minor-note');
    expect(render({ value: emptyIntake(), birthDate: '1990-01-01' })).not.toContain('intake-minor-note');
  });
});

describe('출석 후 컨디션 체크', () => {
  it('팝업이 그려진다', () => {
    const html = renderToString(React.createElement(ClassCheckPopup, { target: { memberId: 'm1', memberName: '홍길동', scheduleId: 's1' }, onClose() {} }));
    expect(html).toContain('홍길동');
    expect(html).toContain('수업 후 컨디션 체크');
    expect(html).toContain('건너뛰기');
  });

  it('기록은 기존 신체정보 스키마로 만들어지고 수면·PRS·키·몸무게는 비운다', () => {
    const memo = buildClassCheckMemo({ areas: ['knee'], intensity: 'hard', note: ' 오른쪽 시큰 ' });
    expect(memo).toBe('불편 부위: 무릎 · 수업 강도 체감: 힘들었다 · 오른쪽 시큰');
    const condition = evaluateCondition({ fatigue: '4', painNrs: '7', memo });
    const record = buildClassCheckRecord({ condition, areas: ['knee'], intensity: 'hard', scheduleId: 's1', now: new Date('2026-12-07T03:00:00Z') });
    expect(record).toMatchObject({ recordedAt: '2026-12-07', painNrs: 7, fatigue: 4, weight: null, height: null, prs: null, sleepHours: null, source: 'class_check', conditionStatus: 'risk' });
    expect(record.classCheck).toEqual({ scheduleId: 's1', areas: ['knee'], intensity: 'hard' });
  });

  it('통증 7점 기록은 다음 측정 추천에서 고강도 측정을 제한한다 (end-to-end)', () => {
    const condition = evaluateCondition({ fatigue: '2', painNrs: '7', memo: '' });
    const record = buildClassCheckRecord({ condition, now: new Date('2026-12-07T03:00:00Z') });
    const result = buildMemberTestRecommendations({ member: { id: 'm1', birthDate: '1990-05-05' }, bodyRecords: [record], reportsByKind: { body: [record] }, now: new Date('2026-12-08T03:00:00Z') });
    expect(result.candidates.find((c) => c.id === 'jump').safety).toBe('blocked');
  });

  it('값을 하나도 넣지 않으면 저장할 기록이 없다', () => {
    expect(evaluateCondition({ fatigue: '', painNrs: '', memo: '' }).valid).toBe(false);
  });
});

describe('추천 패널 문진 안내', () => {
  it('문진 미입력·Red Flag 배너를 보여준다', () => {
    const base = { engineVersion: 'member-test-v2', recommendations: [], candidates: [], safetySummary: { latestPainNrs: null, latestFatigue: null } };
    const none = renderToString(React.createElement(MemberTestRecommendationPanel, { member: { id: 'm1', name: 'A' }, result: { ...base, intakeSummary: { hasIntake: false, redFlag: false, redFlagReasons: [] } } }));
    expect(none).toContain('recommendation-no-intake');
    const flag = renderToString(React.createElement(MemberTestRecommendationPanel, { member: { id: 'm1', name: 'A' }, result: { ...base, intakeSummary: { hasIntake: true, healthConsent: true, redFlag: true, redFlagReasons: ['휴식 시·야간에도 통증이 있다고 체크됨'] } } }));
    expect(flag).toContain('문진 Red Flag');
  });
});

describe('연결 확인', () => {
  it('신규등록은 기본정보 → 문진 → 약관 → 서명 순서이고 문진은 건너뛸 수 있다', () => {
    const reg = src('src', 'components', 'members', 'MemberRegister.jsx');
    expect(reg).toContain("['form','intake','terms','sign']");
    expect(reg).toContain("setStep('intake')");
    expect(reg).toContain('handleIntakeSkip');
    expect(reg).toContain('intakeVersion: INTAKE_VERSION');
  });

  it('회원상세에서 문진을 보고 수정할 수 있고, 허브·결과리포트가 신규 측정 기록을 추천에 넘긴다', () => {
    expect(src('src', 'components', 'members', 'MemberDetail.jsx')).toContain('member-intake-open');
    for (const f of [['src', 'ai-measure', 'AiMeasureHub.jsx'], ['src', 'pages', 'Report.jsx']]) {
      const text = src(...f);
      for (const key of ['broadjump:', 'cardio:', 'cardio_field:', 'senior:', 'paps:']) expect(text).toContain(key);
    }
  });

  it('출석 처리 성공 후에만 부모 화면이 체크 팝업을 띄운다', () => {
    const sch = src('src', 'pages', 'Schedule.jsx');
    expect(sch).toContain("status === 'attended' && !isExt && !isConsult && !!s.memberId");
    expect(sch).toContain('attendedFor');
    expect(sch).toContain('<ClassCheckPopup');
    // 팝업은 finalizeSchedule 이후에만 연결된다(이전 호출 순서 유지)
    expect(sch.indexOf('await store.finalizeSchedule(s.id, status)')).toBeLessThan(sch.indexOf('const askClassCheck'));
  });
});
