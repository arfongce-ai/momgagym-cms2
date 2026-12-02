// src/__tests__/measure_sensitivity_and_ui_regression.test.js
// ════════════════════════════════════════════════════════════════════════
//  회귀 보호 대상(2026-08-19 오후 — 1RM 스쿼트·벤치프레스 후속 신고):
//   1) "1RM 측정 시 momi(마이크) 버튼이 kg 버튼을 가려 무게 증가가 어려움"
//      → 원인: GlobalVoiceCommand.jsx/KioskVoiceCommand.jsx가 카메라 스테이지
//        활성 중 opacity만 낮췄고, pointer(클릭/탭) 이벤트는 여전히 이 버튼이
//        가로채 뒤에 있는 무게 다이얼 +/+5 버튼이 눌리지 않았다. 카메라
//        스테이지 활성 중 pointerEvents:'none'을 추가해 탭이 아래 컨트롤로
//        통과하도록 한다.
//   2) "벤치프레스 측정 시 너무 민감하게 반응"
//      → 원인: OneRMEstimate.jsx(1RM)와 VbtMeasure.jsx(VBT) 둘 다
//        handleResult()에서 프레이밍 판정(assessFraming) 결과를 UI 배지
//        표시에만 쓰고, 실제 렙 판정용 좌표 축적(accRef.current.push /
//        fusedRef.current.push)은 게이팅하지 않았다 — 세트가 끝나고 사람이
//        프레임을 완전히 벗어나도(전신 미검출) 손목 위치 변화가 그대로
//        "가짜 렙"으로 잡혔다. fr.fullBody(머리+발목이 화면 안에 보임)가
//        아니면 축적을 건너뛰도록 한다.
// ════════════════════════════════════════════════════════════════════════
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// [화면에서 사라지는 모미 2026-09c] 예전엔 모미가 화면 구석에 항상 떠 있는
// 버튼/표시등이라, 측정 카메라 화면 위에서 그 자리의 탭을 가로채지 않도록
// pointerEvents를 cameraActive로 게이팅했다. 지금은 평소에 아무것도 렌더링하지
// 않고("모미야" 때만 전체화면 무대), 그 무대조차 pointer-events:none이라 애초에
// 가로챌 것이 없다. 요구사항("측정 중 클릭이 아래 컨트롤로 통과한다")은 그대로라
// 검증 방식만 새 구조에 맞춘다.
describe('음성 명령 — 카메라 스테이지 활성 중 클릭이 아래 컨트롤로 통과한다', () => {
  const files = [
    'components/common/GlobalVoiceCommand.jsx',
    'components/common/KioskVoiceCommand.jsx',
  ];

  it.each(files)('%s: cameraActive면 무대를 내려서 화면을 완전히 비운다', (path) => {
    const src = read(path);
    expect(src).toMatch(/if \(cameraActive\) setStagePhase\(null\);/);
  });

  it.each(files)('%s: 무대는 stagePhase가 활성일 때만 렌더링한다', (path) => {
    const src = read(path);
    expect(src).toMatch(/\{stagePhase && \(\s*<MomiVoiceStage/);
  });

  it('MomiVoiceStage.jsx: 무대 자체가 기본적으로 pointer-events를 받지 않는다', () => {
    const src = read('components/common/MomiVoiceStage.jsx');
    expect(src).toMatch(/\.momi-stage\{[^}]*pointer-events:none/);
  });
});

describe('1RM/VBT 렙 카운트 — 전신이 화면에 없으면 좌표를 축적하지 않는다', () => {
  it('OneRMEstimate.jsx: fr.fullBody가 아니면 accRef.push 이전에 return 한다', () => {
    const src = read('ai-measure/menus/OneRMEstimate.jsx');
    expect(src).toMatch(/if \(!fr\.fullBody\) return;[\s\S]{0,120}accRef\.current\.push/);
  });

  it('VbtMeasure.jsx: fr.fullBody가 아니면 fusedRef.push를 건너뛰고 lost로 집계한다', () => {
    const src = read('ai-measure/menus/VbtMeasure.jsx');
    // [2026-12-02] 슬리브를 지정해 색 추적 중이면(useSleeve) 전신 인식 없이도 바를 따라간다. 손목만 쓸 때는 기존 게이트 유지.\n    expect(src).toMatch(/if \(!bar \|\| \(!useSleeve && !fr\.fullBody\)\) \{[\s\S]{0,200}frameStatsRef\.current\.lost \+= 1;[\s\S]{0,80}return;\s*\}/);
    // fullBody 게이트를 통과한 프레임만 fusedRef에 쌓인다(위 게이트 블록 다음).
    expect(src).toMatch(/if \(!bar \|\| \(!useSleeve && !fr\.fullBody\)\) \{[\s\S]*?\n\s*\}\n\n\s*if \(recordingRef\.current\) \{\s*\n\s*fusedRef\.current\.push/);
  });

  it('두 파일 모두 handleResult 안에서 assessFraming(fr) 계산 이후에 게이팅한다(순서 보장)', () => {
    const onerm = read('ai-measure/menus/OneRMEstimate.jsx');
    const vbt = read('ai-measure/menus/VbtMeasure.jsx');
    const framinBeforeGateOnerm = onerm.indexOf('const fr = assessFraming') < onerm.indexOf('if (!fr.fullBody) return;');
    const framinBeforeGateVbt = vbt.indexOf('const fr = assessFraming') < vbt.indexOf('if (!bar || (!useSleeve && !fr.fullBody))');
    expect(framinBeforeGateOnerm).toBe(true);
    expect(framinBeforeGateVbt).toBe(true);
  });
});
