# HANDOFF — Codex ↔ Claude Code 인수인계 (momgagym-cms2)

규칙은 `AGENTS.md` 참고. 작업을 시작하기 전에 읽고, 끝나면 갱신한다.
공개 저장소이므로 비밀값·개인정보 기록 금지.
짝을 이루는 저장소: `arfongce-ai/nutrition-cms` (영양앱, HTTPS API로 연동). 그쪽 상태는 그 저장소의 `docs/HANDOFF.md` 참고.

## 작업 잠금
같은 파일을 동시에 수정하지 않기 위한 표. 작업이 끝나면 내 줄을 지운다.

| 도구 | 수정 중인 파일/영역 | 시작 일시 |
|------|--------------------|-----------|
| (없음) | — | — |

## 프로젝트 현황 (2026-09-22 기준, 착수 전 `git status`로 재확인)

### 테스트 기준선
- `npm test` **3071/3082** 통과(2026-09-23 R1 회귀 11개 + 멈춤 방지 `lint_crash_guard` 1개 추가, 이전 3059/3070 — `test-baseline.json`도 3071/3082로 맞출 것). 기존부터 실패 중인 11개는 전부 "테스트가 구버전"인 경우로 확인됨(아래 참고), 실사용 버그 아님. `.github/test-baseline.json`의 `minPassing`이 이 숫자를 자동으로 지킨다(회귀 게이트)

### 기존 11개 실패 테스트 — 2026-09-22 원인 확인 완료 (실제 버그 아님)
- `measure_save_failure_regression.test.js`의 6개(Barbell/Gait/Squat/Stance/Jump): 저장 실패 시 report로 안 넘어가게 막는 실제 코드(`setSaveState('error'); return;`)는 이미 올바르게 들어가 있음. 테스트의 정규식이 파일 안의 **다른, 무관한** `catch (e) {` 블록(더 앞쪽에 있는)을 잘못 집어서 실패하는 것 — 테스트 정규식 버그. 실제 저장 실패 처리는 정상 작동
- `member_transfer_cross_member_ui.test.js`: import 줄을 문자열 그대로 비교하는데, 실제 코드는 이후 `SEGMENT_OPTIONS, segmentLabel`이 추가돼 import가 늘어남 — 기능 정상, 테스트 문자열만 구버전
- 나머지(portrait lock, 설정화면 관절/자세 블록 등) — 2026-08-05 배치에서 알려진 보류 항목, 기존 기록과 동일
- 정리 우선순위는 낮음(기능 자체엔 문제 없음). 손대고 싶으면 해당 테스트들의 어설션을 실제 코드에 맞춰 갱신하면 됨

### AI 측정 → 리포트 파이프라인 (2026-09-22 코드 점검)
- `src/ai-measure/core/unifiedReport.js`가 각 측정 모듈(squatBiomechanics, singleLegStance 등)을 직접 import해 리포트에 반영 — 연결 정상
- `gait_reports`/`posture_reports`/`rom_reports` 등 Firestore 컬렉션 참조가 `reportService.js`, `comprehensiveReportService.js`, 각 `*ReportDashboard.jsx`에 일관되게 연결돼 있음
- 코드에 TODO/FIXME/디버그 console.log 잔재 없음(2026-09-22 전수 검색 결과 0건)

### 모미(Momi) 음성인식
- `useMomiVoice.js`, `useMomiSpeech.js`, `momiService.js` 등 — 측정 리포트에 대한 음성 코멘트/인사이트용. 관련 테스트 전부 통과(11개 실패 목록에 없음)
- 영양앱의 음식사진 인식(vision-analyze.js, nutrition-cms 쪽)과는 **연결돼 있지 않음** — 서로 다른 기능, 합쳐진 적 없음. 필요하면 별도 작업으로 설계해야 함

### 회원관리/정산
- 매출관리(정산비율, 인센티브, 환불 등) 로직은 `src/utils/dailySettlement.js`, `finance.js` 등에 있고 관련 테스트(`daily_settlement.test.js`, `refund_flow.test.js`)는 통과 중 — 11개 실패 목록에 없음

### 자동 게이트 / Notion 자동화 (2026-09-22 전수 확인)
- `.github/workflows/regression-gate.yml` — ✅ 정상 (새 회귀만 차단)
- `cloudflare-pages.yml` — 2026-09-22 `cloudflare/pages-action`이 보안 취약점(CVE-2026-11325)으로 삭제되어 배포가 막혀 있던 걸 발견, `cloudflare/wrangler-action@v4`로 마이그레이션해서 복구함(커밋 `fe71f79`). ✅ 재배포 확인됨
- Notion 동기화 6종(주간요약/회원상세/세그먼트/트레이너실적/퍼널전환율/대시보드스냅샷) — 전부 ✅ 정상 실행 중(2026-09-22 전수 확인). 대시보드 스냅샷은 30분 주기로 설정돼 있지만 GitHub이 무료 저장소 예약실행을 자체적으로 늦춰서 실제로는 3~5시간 간격으로 도는 중(버그 아님, Firestore 읽기 비용 오히려 절감)

### 영양앱 ↔ CMS 연동
- (nutrition-cms 쪽 `docs/HANDOFF.md`와 내용 동일, 요약만) HTTPS API 브릿지 방식, 2026-09-22 기준 main에 병합·push 완료
- 미완료: Cloudflare `NUTRITION_LINK_SECRET` 등록, `VITE_FIREBASE_PROJECT_ID` 일치 확인, 실기기 왕복 테스트 — 전부 사용자 액션 필요(Cloudflare 대시보드 접근 권한 필요)

## 작업 로그

### 2026-12-11 · Claude Code · 측정 영상 파일명 통일 + 쉬운 버전 공유 정리 (브랜치 feat/video-name-report-tabs-1211)
- 요청: ① 기기 저장 영상명 = 날짜-시간-측정번호-측정명-세부·회차(예 261211-2118-08-vbt-squat1) ② 모든 측정 영상 저장에 적용 ③ 11·12 심폐·13 시니어·14 PAPS·15 스페셜 테스트 등 상세/쉬운 버전 결과 평가가 같은 리포트는 '쉬운 버전 공유' 제거.
- ① `core/videoNaming.js` 신규: `tagMeasureVideo(blob, {id,test,sub})`가 녹화 종료 시 이름 확정(회차 = 같은 날·같은 번호/측정명/세부로 이 기기에서 몇 번째, localStorage `momga_video_take_counts_v1`, 오늘 것만 보관). `measureVideoFileName(blob, fallback)`은 이름표가 있으면 그대로, 없으면(업로드 영상) fallback으로 만든다. 번호표 `MEASURE_MENU_NO`는 registry.js와 테스트로 일치 확인. 회원 실명은 파일명에서 뺌.
- ② 녹화 종료 이름표: ROM(rom-관절)·보행(gait[-walk/run])·스프린트(sprint-testKey)·점프(jump-세부)/멀리뛰기(broadjump)·VBT(vbt-종목)·1RM(1rm-종목)·한다리서기(slst-좌우+open/closed)·스쿼트(ohs). 저장 경로: `ReportActions.saveVideo`·`shareReportWithVideo`(videoName 인자 추가)·`saveVideoToPhone`(meta.video; 심폐 스텝 cardio-step·PAPS paps-테스트)·18번 일반녹화(record)·16번 비교 영상(compare). 예전 `buildVideoFileName`·`buildRecordingFileName`은 코드에 남기되 사용 안 함.
- ③ `sessionShare.hasDistinctSimpleReport`: 쉬운 버전은 자세·ROM·보행/점프/스프린트(saved-report)·바벨 리프팅만. 심폐·시니어·PAPS·스페셜 세션과 요약만으로 그리는 세션(신체정보·한다리서기·스쿼트 기록 등)은 리포트 목록 카드에서 버튼 숨김(Report.jsx `UnifiedResultCard`). 측정 직후 화면의 쉬운 버전 버튼(전용 대시보드 있는 측정)은 그대로.
- 테스트 `video_name_simple_tab_1211.test.js` 신규, 예전 파일명 단언 2개 갱신. `npm test` 426파일 4916개 통과, 빌드 성공, eslint 새 오류 없음(기존 3개 그대로). 실제 폰 저장 파일명 확인 못 함.

### 2026-12-11 · Claude Code · AI분석 3~8번 실시간 촬영·녹화 60fps 고정 (브랜치 feat/measure-60fps-record-1211)
- 요청: AI분석 3 ROM · 4 보행러닝 · 5 스프린터 · 6 점프 · 7 제자리멀리뛰기 · 8 바벨의 동영상 촬영 fps 60 고정, 실시간 촬영녹화.
- `recordSink.js`: `MEASURE_RECORD_FPS=60`, `createFrameGate`(120Hz 화면에서도 합성은 초당 60장, 60Hz 흔들림에 30으로 안 떨어지게 문턱 0.75프레임), `measureRecordBitrate`(해상도×60fps, 4~12Mbps), `measureRecorderOptions`.
- 적용: `RomMeasure`·`GaitRunningAnalysis`·`SprintLiveAnalysis`·`JumpPrecisionAnalysis`(6·7번 공용)·`VbtMeasure`·`OneRMEstimate` — captureStream 30→60, 합성 루프 60fps 게이트, MediaRecorder 비트레이트 지정. ROM은 카메라 요청에 `preferFps: 60` 추가(나머지는 이미 60 요청). VBT의 30fps 스로틀(31ms) 제거.
- 카메라가 60fps를 지원하지 않는 기기는 기존 단계 폴백(60→30)으로 열림 — 이때 녹화 파일은 60fps 트랙이지만 같은 장면이 2번씩 들어감. 9·10번·18번 일반녹화·16번 비교·미사용 LiftingMeasure는 범위 밖(손대지 않음).
- 테스트 `measure_record_60fps_1211.test.js` 신규. `npm test` 425파일 4898개 통과, 빌드 성공, 변경 파일 eslint OK. 실제 폰(갤럭시 S23) 촬영 확인 못 함.

### 2026-12-10 · Claude Code · 전용 시트 없는 측정의 A4 결과 리포트에 직전 회차 대비 ▲▼ (브랜치 feat/session-report-compare-1210)
- 요청: 원본 값 표에 있던 이전 회차 대비 ▲▼ 비교를 A4 결과 리포트에도 추가.
- `sessionShare.js` `compareTiles(tiles, prevTiles)`: 같은 라벨의 숫자 타일끼리 차이(소수 둘째 자리). 이전 값이 없거나 숫자가 아니면(혈압 "120/80" 등) 비교 안 함. `SessionShareReport`에 `previous` prop(직전 세션) → 타일 아래 ▲(초록)/▼(빨강)+단위, 변한 값이 있을 때만 "▲▼ = 바로 이전 회차 대비 변화" 안내. `Report.jsx` 열람 화면이 `sessionViewer.previous`를 넘긴다(같은 측정 묶음의 바로 이전 기록).
- 카톡 공유용 호출(`Report.jsx` 834행)은 previous 없음 → 표시 없음(그대로).
- 테스트 `session_report_compare_1210.test.jsx` 신규. `npm test` 424파일 4888개 통과, 빌드·린트 OK. 실제 폰 화면 확인 못 함.

### 2026-12-10 · Claude Code · 스페셜 테스트 이상 데이터 오판 수정 + 전용 리포트 아래 원본 값 목록 숨김 (브랜치 fix/result-raw-anomaly-1210)
- 요청(최인영(대표) 측정): ① 종합 리포트에 스페셜 테스트가 "이상 데이터(빈 결과)"로 잡힘 ② 결과데이터 아래 원본 값 목록(kind·version·regionId …)을 숨기기, 다른 측정도 동일.
- ①: `comprehensiveReport.js` `findAnomalies` — 스페셜 테스트(`menu 'special'`/`kind 'special_test'`)는 "빈 결과(점수·지표 없음)" 규칙에서 제외(점수 없이 양성·VAS 로 기록하는 전용 기록). 측정일 없음·미래 날짜 등 다른 규칙은 그대로. 이미 이상 데이터로 표시된 기록은 코드 반영 후 다시 열면 사라진다(저장값은 안 바뀜).
- ②: `Report.jsx` — 원본 값 목록(`SessionDataSheet`)은 어떤 측정에서도 열람 화면에 그리지 않는다(컴포넌트·`sessionRows`는 코드에 남김). 전용 시트가 있는 측정(cardio·paps·special·senior, `hasDedicatedSessionReport`)은 그대로, 없는 측정(신체정보·레거시 1RM/VBT/RSI·SLST·스쿼트 등)은 공유 화면과 같은 A4 결과 리포트(`SessionShareReport` + `sessionViewerItem`, 리포트 저장 버튼 `ReportActions`)로 열고, 바벨 모양 데이터는 `LiftingReportDashboard`. 새 측정 종류도 통합 요약(`buildSummaryData`)만 있으면 자동 적용. 직전 회차 ▲▼ 비교는 이 A4 리포트에 없음(원본 값 표에만 있었음).
- 테스트: `result_raw_anomaly_1210.test.js` 신규(kind 없는 측정이 전용으로 오판되던 버그를 테스트가 잡아 수정), `gait_muscle_map_vo2_raw_1201` 정규식 갱신, 신체정보·1RM 세션이 A4 리포트로 열리고 원본 키가 안 보이는지 렌더 테스트. `npm test` 423파일 4882개 통과, 빌드 성공. 실제 폰 화면 확인 못 함.

### 2026-12-10 · Claude Code · 스페셜 테스트 "질환명 의심" 표기 + VAS 5 이상 전문의 진료 권장 (브랜치 feat/special-ui-vasrefer-1210)
- 요청: 스페셜 테스트의 의학 문구는 그대로 적되 "질환명 의심"으로 기록 / VAS 5 이상이면 "전문의 진료 권장" 표시.
- 의심 표기: 검사의 `target`(의학 문구)을 그대로 쓰고 끝에 "의심"(`suspectText`). 측정 화면 검사 카드(양성 체크 시 "양성 → … 의심")와 리포트 검사 표, 요약 `positives[].suspect`에 남는다. 소견 문구의 "의심 가능성"은 모두 "의심"으로 통일(양성 1개=의심, 2개 이상=의심·복수 양성 태그). 결합 소견 제목도 "~ 의심" 형태로 변경.
- VAS 권장: `VAS_REFER_AT=5`, `vasReferral()` — 지금 통증 또는 검사 중 통증(검사·쪽별 vas) 중 하나라도 5 이상이면 "전문의 진료 권장". "최근 가장 심할 때(vasWorst)"는 과거 값이라 제외(필요하면 포함으로 바꿀 수 있음). 측정 화면 배너(`special-vas-refer`, 슬라이더 아래 `special-vas-now-refer`)와 리포트 상단 경고 상자(`special-report-vas-refer`)에 표시.
- 테스트: `special_suspect_vas_1210.test.jsx` 신규, 기존 문구 단언 갱신. `npm test` 422파일 4876개 통과, `npm run build` 성공.
- 주의: 이 브랜치는 PR #180(자세·신체정보 결합) 위에 쌓여 있어 #180 병합 후 병합해야 한다. 실제 브라우저·폰 화면 확인은 못 함(jsdom 없음).

### 2026-12-10 · Claude Code · 스페셜 테스트 종합 소견에 자세·체형·신체정보 결합 (브랜치 feat/special-posture-body-1210)
- 요청: 부위별 스페셜 테스트 결합 평가에 자세·신체정보도 넣기(앞서 "참고 문구로만" 붙던 것을 결합 규칙으로).
- 자세(`postureCombo`): 현재 부위에 양성이 있고 자세 값이 기존 기준 이상일 때만. 기준은 `romPostureIntegration.js`가 이미 쓰는 값 그대로(어깨 높이차 18mm·전방머리 45mm·골반 높이차 15mm·무게중심 편위 8%, 새 수치 없음). 어깨→어깨 높이차·전방머리, 목·흉추→전방머리·어깨, 팔꿈치·손목→어깨·목 정렬, 허리·골반·무릎·발목→골반 높이차·무게중심. 랜드마크 신뢰도 70% 미만이면 결합 안 함.
- 신체정보(`bodyCombo`): 최근 14일 통증 NRS를 이번 VAS와 높다/낮다/같다만 비교(문턱값 없음). NRS 0인데 VAS>0이면 "특정 동작·부하에서만"으로 표시. 두 값 모두 0~10 눈금.
- 화면 연결: `SpecialTestMeasure.jsx`의 자세·신체정보를 연계 문구와 종합 소견이 같이 씀(`linkSrc`). 저장 기록 `insights.combos`에 kind `posture`·`body`로 함께 저장.
- 검증: `npm test`·빌드 결과는 아래 PR 본문 참고.

### 2026-12-10 · Claude Code · 스페셜 테스트 추가 추천·분석·평가·종합 소견 (브랜치 feat/special-insight-1210)
- 요청: ① 음성 2개 이상이면 다른 스페셜 테스트 추천 ② 리포트에 분석/평가("~ 의심") ③ 부위별 테스트를 다른 부위·ROM과 합쳐 평가.
- ① `recommendMoreTests`(`specialTests.js`): 음성(양성·통증 없이 음성만 체크한 검사) 2개 이상이면 같은 부위 중 아직 안 본 구조(인대·건·신경 등)·민감도/특이도 참고값 순으로 최대 3개 + 인접 부위 안내. 의뢰·위험(caution) 검사 제외. 화면에서 "담기" 버튼.
- ② `specialInsightsBase.js`(데이터 불필요): 검사를 구조별 묶음(`SUSPECT_GROUPS`, 어깨 11·무릎 8·목 2·팔꿈치·손목·허리·골반·발목 등)으로 묶어 양성 2개↑ "의심", 1개 "의심 가능성", 통증만 "참고", 음성 2개↑ "가능성 낮음". 묶음 없는 검사는 자기 target 이름. 민감도·특이도는 점수에 쓰지 않음. 저장 기록 `insights`에 함께 저장, 이전 기록은 리포트에서 다시 계산. 리포트 "분석·평가(참고)" 구역 + 화면 카드(`SpecialInsightList.jsx`).
- ③ `combineSpecialInsights`: 최근 30일 내 다른 부위 스페셜 테스트(`pickRecentOtherRegions`)와 규칙 9개(어깨+손목→팔꿈치, 목+어깨, 이중 압박, 요추+골반, 골반+무릎, 무릎+발목 등, 쪽(좌/우) 불일치면 제외)와 같은 관절 ROM(기존 left/right_restricted·hypermobile 판정, 1년 이내)을 같은 쪽 기준으로 결합. 자세·신체정보는 기존 연계 문구 그대로(결합 규칙 없음).
- 주의: 묶음·결합 규칙의 의학적 연결은 코드 안 문구(검사 target·일반 정형 도수검사 지식 기준)이며 원문 논문·전문가 검수 전. 확정 진단이 아니라 "참고 소견"으로만 표기.

### 2026-12-09 · Claude Code · 스켈레톤 어긋남·바 궤적 불량·18번 스켈레톤 끊김 (브랜치 fix/skeleton-bar-1209)
- 증상(대표님 영상 2개·캡처 1장): 18번 일반영상녹화 스켈레톤이 30초 중 약 3초만 보임 / 8번 바벨리프팅 스켈레톤·원판 고리가 몸과 어긋남 / 빈 바 스쿼트에서 바 궤적이 엉뚱함.
- 원인(오프라인 재현): ① VBT·1RM·리프팅 화면의 오버레이 canvas 가 영상 크기로 맞춰진 적이 없음 — `loadedmetadata` 리스너가 `<video>` 마운트 전(idle)에 등록돼 한 번도 안 불림 → canvas 기본 300×150 이 object-contain 으로 영상과 다르게 늘어나 스켈레톤이 세로로 찌그러지고 원판 고리는 납작한 타원. ② 원판 없는 빈 바 → 랙·배경 큰 원(반지름이 코~발목의 0.33배)을 원판으로 잠금, 잠금 후 놓쳐도 선택기가 영영 'plate' 에 묶여 궤적이 끊김. ③ 18번은 같은 프레임을 화면 갱신마다 재추론(60~120Hz)하고 관절 신뢰도가 한 프레임만 떨어져도 그 관절이 통째로 사라짐. 같은 영상을 제 쪽 포즈 모델(full/lite)로 돌리면 180/180 인식 → 모델 문제 아님.
- 수정: `VbtMeasure/OneRMEstimate/LiftingMeasure.jsx` handleResult 에서 매 프레임 canvas 를 `videoWidth×videoHeight` 로 맞춤. `plateTracker.js` — 원판 반지름 상한 0.42→0.3(하한 0.12), 잠금 뒤 손목이 반지름×0.8 움직였는데 원이 30% 미만이면 가짜 원으로 풀고 4초 금지(`banned`), `createBarSourceSelector` — 잠금 0.3초 유지돼야 원판 전환(`plateConfirmMs`), 원판 2.5초 넘게 분실 시 손목 기록 전체로 복귀·이후 원판 재전환 금지(`plateLostMs`, `demoted()`). `smoothing.js` `holdLowVisibility`(관절별 0.7초 보존) + `RecordMeasure.jsx` 새 카메라 프레임일 때만 검출(`currentTime` 게이트, 90ms 폴백).
- 테스트: `skeleton_bar_1209.test.js` 신규, `plate_tracker_1202b`·`record_measure_skeleton_quality`·`record_trajectory_toggle` 기대값 갱신. 전체 vitest·빌드 통과.
- 확인 못 함(실기기): 오버레이 정렬 육안 확인, 18번 스켈레톤이 영상에서 끊기던 정확한 기기 내 원인(오프라인에선 재현 안 됨 — 위 개선이 효과 있는지 다음 촬영으로 확인 필요), 빈 바 스쿼트 궤적 재촬영.

### 2026-12-09 · Claude Code · 근육 경향 해부도에 상체·하체 구분 + 하체(무릎) 판정 추가 (브랜치 feat/muscle-body-split-1209)
- 요청: 근육 경향 해부도에 상체·하체를 다 알려주고, 문제 없는 쪽은 안 나와도 됨.
- 대표님 결정: 무릎 앞뒤 위치(`knee_plumb`)·무릎 휨(`q_angle`)도 판정에 포함. 기준선은 기존 `POSTURE_THRESHOLDS.ankleKneePlumbMm`·`qAngleDevDeg` 그대로(`postureResultSheet.js` judged:true). 그 결과 자세 결과시트의 종합 단계·먼저 볼 항목에도 이 두 항목이 반영됨.
- `muscleAtlas.js`: ITEM_ATLAS 에 두 항목 추가(발·다리 부위와 같은 연결: 긴장 21·50, 약화 18·49), ITEM_BODY/BODY_LABEL, atlasByItem 에 body. `MuscleBodyMap.jsx`: 상체/하체 구역으로 나눠 문제 있는 쪽만 표시.
- 기준이 없는 항목(굽은 등·몸통 기울기·골반 앞뒤)은 여전히 근육 연결 없음. 걸음 항목은 골반 드롭만 연결(교재 근거).
- 테스트 `muscle_body_split_1209.test.jsx` 추가, `posture_result_sheet.test.js` 기대값 갱신. 전체 4816 통과, 빌드 통과. 실제 기기 확인 못 함.

### 2026-12-09 · Claude Code · 스페셜 테스트 동의 게이트·시행 개수·저장 확인 (브랜치 feat/special-consent-save)
- 요청: ① 건강정보 수집·이용 동의(선택) 시에만 사용 ② 부위당 추천 3개지만 1~3개만 해도 인정 ③ 시행 후 저장유무 확인(성공 데이터 수집).
- ① `hasHealthConsent(member)`(`specialTestsBase.js`): 등록 회원이고 `member.intake.healthConsent === true` 일 때만 통과. 동의 없음·문진 없음·미등록회원·회원 미선택이면 `SpecialTestMeasure.jsx`가 부위 선택 없이 안내만 보여 주고, 저장 직전에도 다시 확인. 이전엔 동의 없어도 부위를 직접 골라 쓸 수 있었음.
- ② 코드는 원래 개수 제한이 없었고 안내 문구만 추가: "1개든 2~3개든 필요한 만큼만", 체크 안 한 검사는 저장 안 됨, `체크 n개 / 담은 m개` 표시.
- ③ 저장 직후 `verifySavedSpecial`로 저장 목록에서 세션 id·종류·부위·검사 건수를 확인해 "저장 확인됨"/"저장 확인 못 함" 표시. 저장 안 한 채 나가려 하면(← 부위, 새 기록) 확인창. 확인은 앱 캐시(aiStore) 기준이며 Firestore 재조회는 아님.
- 미등록회원은 동의 기록이 없어 막힘(의도). 필요하면 정책 변경.

### 2026-12-09 · Claude Code · 스페셜 테스트 VAS 0~100mm → 0~10 변경 (브랜치 feat/special-vas-10)
- 요청: 통증 VAS를 0~100이 아니라 0~10으로. 정수 1점 단위, 0 = 통증 없음, 10 = 상상할 수 있는 최악. 단위 표기는 mm → `/10`.
- 변경: `specialTestsBase.js` clampVas(0~10)·측정이력 단위·신체정보 NRS 안내문, `SpecialTestMeasure.jsx` VasSlider(max 10), `SpecialTestReportSheet.jsx` 안내문·타일 단위, `reportService.js`·`Report.jsx` 단위, `measureHowTo.js` 안내문. 테스트 2개 값 갱신.
- 기존 저장분: 값을 환산하지 않음. 0~100으로 저장된 세션이 있으면 10으로 잘려 보임(PR #174 병합 당일이라 실제 기록은 없을 가능성이 큼 — 확인 못 함).
- 검증: `npm test` 418 파일 / 4807 통과, `npm run build` 통과, eslint 오류 0.

### 2026-12-09 · Claude Code · AI 분석 "스페셜 테스트" 탭 신설 (브랜치 feat/special-test-1209)
- 요청: 스페셜 테스트 가이드(special-test-guide.vercel.app)를 AI 분석에 새 탭으로. 신규등록 문진 통증 부위 연동, S/O, 부위별 추천 3개, VAS 가로 막대, 체크 방식, 회차 비교, 기존 측정 연계.
- 새 탭 `special`(15번, 전용 묶음 '스페셜 테스트'). **번호가 한 칸씩 밀림**: 전/후 비교 15→16, 영상 확인 16→17, 일반 녹화 17→18, 초시계 18→19(1~14번은 그대로). 음성 명령은 이름 기준이라 영향 없음.
- 데이터: `core/specialTestData.js`(생성 파일, 가이드의 11개 부위 179개 검사 — 이름·평가대상·시행 방법·양성 기준·민감도/특이도). 민감도·특이도는 가이드의 "참고 수치"이고 원문 논문 대조 전이라 점수·판정에 쓰지 않는다(예: 일부 수치가 의심스러움 — 어깨 Neer 특이도 6%). 평가대상 분류(`st`)와 의뢰·위험 표시(`caution`)는 우리가 키워드+수동 목록으로 붙인 것이라 검수 필요.
- 로직: `core/specialTestsBase.js`(데이터 불필요 — 부위·S 질문·VAS·요약·회차 비교·연계, 결과리포트·이력이 이것만 불러옴) + `core/specialTests.js`(데이터 필요 — 추천·필터·기록 만들기, 위를 재노출).
- 화면: `menus/SpecialTestMeasure.jsx` — 부위 선택(문진 통증 부위 우선, 없으면 직접) → S(아픈 쪽·시작·기간·경과·증상 칩·밤통증/저림·VAS 2개·질문 직접 추가) → 추천 3개(증상 칩으로 바뀜, 의뢰·위험 검사는 추천 제외) → O(좌/우 음성·통증만·양성·시행불가 + 검사 중 VAS) → 검사 더 찾기(부위·평가대상·목적·검색) → 연계·회차 비교 → 저장. 녹화 없음(실시간은 추후).
- 저장: 기존 세션(`aiStore.addSession`, menu `special`, `data.kind` `special_test`). 새 컬렉션 없음, 통합 리포트 미러링·측정 추천에는 섞이지 않음(기존 테스트와 별개). 허브는 시니어·PAPS와 같은 방식(alert 없이 세션 반환·실패 전파).
- 연계(참고용, 새 판정 기준 없음): 신체정보 최근 14일 통증 NRS, 자세 저장값(어깨 높이차·머리 전방·골반 높이차 등), ROM의 기존 '제한' 판정(증상 쪽 일치 여부), 영상 확인 안내.
- 결과리포트: `components/report/SpecialTestReportSheet.jsx`(A4). `Report.jsx`(공유 캡처·열람·추이), `reportService.menuGroupKey`(부위별 묶음 `special_<부위>`), `measureHistoryService`(이력 라벨·핵심 값), 측정 방법 팝업(`measureHowTo.js`), 음성 키워드(`voiceCommandService`, `functions/api/voice-command.js` enum).
- 테스트: `special_tests_1209.test.js`(로직 28), `special_tests_ui_1209.test.jsx`(화면·리포트·배선 14). 번호가 밀려 `measure_menu_groups`, `senior_tests_1124` 기대값 갱신. `npx vitest run` 417 파일 4796 통과, `npm run build` 성공.
- 확인 못 함: 클릭·슬라이더 동작은 이 환경에 DOM 테스트 도구(jsdom)가 없어 렌더·로직 테스트까지만 했고 실제 브라우저·폰에서는 보지 못함. 실제 문진 데이터로 부위 연동 왕복, 저장 후 결과리포트 열람도 실기기 확인 필요.
- 후속 후보: 검사 데이터 원문 논문 대조·수치 검수, 목적 분류 기준 검토, 실시간 카메라 보조(추후), 부위별 추천 세트의 트레이너 검수.

### 2026-12-08 · Claude Code · 측정·결과 리포트 보완 6건 (브랜치 fix/measure-report-1208)
- 요청: ①스쿼트 안내 1번→2번 ②한발서기 종료 시 녹화 미종료 ③리포트 이미지 여백·싱크·통일성·시인성 ④ROM 촬영 방향 표시 ⑤카운터 소리 ⑥측정·리포트 오류 점검.
- ① `core/measureHowTo.js`, `CaptureGuideStrip.jsx`: 정면 2번 + 측면 2번(총 4번)으로 문구 통일(실제 `SQUAT_LIVE_MAX_TRIALS_PER_VIEW = 2`와 일치).
- ② `menus/StanceLiveAnalysis.jsx`: `uiPhase === 'finished'`가 되면 `finishAndSubmit` 자동 실행(1회만), `CameraStage recording`이 finished/제출 중엔 꺼짐.
- ④ `core/romMovementGuide.js` `romFacingHint()` 신규 → `RomMeasure.jsx` 라이브 화면 상단에 옆모습/정면/위에서 촬영 + 어느 쪽 몸이 카메라 쪽인지 배너(양쪽 측정은 먼저/반대쪽 단계 구분).
- ⑤ `CameraStage.jsx`가 카운트다운 숫자마다 틱, 끝나면 시작음(`countdownSound={false}`로 끔). ROM의 중복 `beepGo` 제거. 횟수 소리(`beepRep`): 시니어·리프팅·스쿼트·한발서기. 휴대폰 자동재생 제한 때문에 화면을 처음 누를 때 `primeAudio()` 호출.
- ③ `core/reportShare.js` `captureNodeToA4Files` 재작성(저장·카카오 공유 공통 경로):
  - 자를 위치: 글자·이미지·테두리/배경 카드의 '사이 빈틈'만(`computeSafeBreaks`), 장수를 먼저 정해 균등 분배(`planCutPoints`) → 카드 중간 절단·꼬리 페이지(로고만 있는 장) 방지.
  - 캡처 복제본에서 버튼·빈 입력창(그 칸째)·접힌 details(제목줄까지)·`data-no-capture` 제거. 모미 패널은 답변이 없을 때만 제외.
  - 푸터 로고는 DOM(`data-report-footer`)을 숨기고 캔버스로 매 장 맨 아래에 고정(밝은 배경=검정 로고, 어두운 배경=흰 로고, `public/brand/`), 여러 장이면 "n / N" 표시. 기존엔 밝은 배경에서 흰 로고가 안 보였음.
  - 밝은 배경에서 연한 회색 글자(slate-300~500)를 진하게, 9·10px 글자는 11px로.
- ⑥ 확인·수정: `unifiedReport.js formatMetricValue`가 EUR 0.95를 "1"로 표시 → 속도(m/s)·단위 없는 비율값은 소수 2자리. 1분 회복 심박이 음수면 경고 문구(`CardioReportSheet`, `CardioTestMeasure`). 착지 좌우 차이 ≥25%면 촬영·인식 확인 안내(`JumpReportDashboard`).
- 확인 못 함/미수정(의도): 측정 품질 '낮음'인데 종합 점수 100·정상인 표시(품질 배너로 다시 측정 권장만 표시, 점수 체계는 그대로), 교차검증 불일치(참고용 표시 설계), 착지 대칭 45% 원인(실제 영상 필요), VO2max '확인 필요' 배지 의미. 실제 폰에서의 이미지 저장·소리·한발서기 종료는 이 환경에서 확인 못 함.
- 테스트: `npx vitest run` 410 파일 4676 통과, `npm run build` 성공. 새 테스트 `src/__tests__/measure_report_fixes_1208.test.js`.


### 2026-12-08 · Claude Code · 보행↔자세·ROM 연계 + 트레이너 항목별 확인 + 휘틀 표 5-1·표 1 (브랜치 feat/gait-link-review-1208)
- 요청: "번거로운 보정 대신 AI분석의 각 측정이 연계·보완되어 작동", "실측 영상 검증을 AI분석 안에서 진행", 휘틀 표 5-1(p.128)·표 1 사진 업로드.
- 연계(`core/gaitLinkContext.js` 신규, 순수 함수): 교재 평가 항목에 같은 회원의 최신 자세·ROM 결과를 붙인다. 새 판정 기준 없음 — ROM `diagnosis.flags`(`left/right_restricted`)와 자세 골반 높이차(기존 15mm, romPostureIntegration.js:132)만 사용. 단위가 다른 값은 크기 비교 없이 "있음·어느 쪽"만 비교. 1년 넘은 측정·무효/측정부족 ROM은 제외.
  - 골반 처짐(후면) ↔ 자세 골반 높이차: 일치/쪽 다름/동작 중에만/신뢰도 낮음. 발목 움직임 폭 ↔ ROM 발목 발등굽힘. 체간 ↔ ROM 발목·고관절 폄. 보폭 ↔ ROM 고관절 굽힘(짧은 쪽)·발목(반대쪽).
- 트레이너 확인: `GaitTextbookEvalCard.jsx` 항목마다 "영상과 일치/다름/모르겠음" → `gait_reports.textbookReview{항목키:{v,at}}`(updateGaitReport, 분석 갱신 시각은 바꾸지 않음 — demoData.js touchesAnalysis 예외). 이 회원 누적 건수 표시. 저장 필드는 이것 하나만 추가.
- 휘틀 표 5-1(p.128) 7개 비정상 보행의 원인·입증 근거와 표 1(성별·연령별 정상 범위, 쪽 번호 사진에 안 보임)을 `gaitTextbookRef.js`에 `GAIT_WHITTLE_T51*`, `GAIT_WHITTLE_T1_*`, `whittleNormRow(sex, age)`로 추가, 가이드 카드에 표시. 골반·보폭 평가 원인에 표 5-1 한 줄 추가(근전도 입증은 못 한다고 명시). 표 5-1 인쇄 오류 의심 2곳("모멘터", 트렌델렌부르그 근전도 줄의 "모음근")은 그대로 옮기고 표시. 여자 분속수 열은 사진이 흐려 주기시간과 대조(분속수 ≈ 120 ÷ 주기시간, 테스트로 검증).
- 기존 테스트 1건 수정: gait_textbook_eval_1208.test.js 카드 연결 문자열(memberId prop 추가).
- 테스트: 407파일 4638건 통과(신규 gait_link_review_1208 22건, gait_whittle_t51_t1_1208 11건). `npx vite build` 성공.
- 확인 못 함: 실제 화면·카메라·실측 영상 검증. 연계 문장이 실제 회원 데이터에서 의도대로 뜨는지는 실측 필요. 누적 건수는 회원별이며 전체 회원 일치율 집계는 아직 없음.

### 2026-12-08 · Claude Code · 교재 5.5 골반(p.168~173) + 5.6 체간(p.173~179) 반영 (브랜치 feat/gait-pelvis-trunk-1208)
- 요청: 사진 12장(p.168~179) 업로드. 5.5 골반의 나머지 6가지와 5.6 체간 5가지 전부 포함.
- 추가(기존에 얹음): `core/gaitTextbookRef.js` `GAIT_OBSP_*`(5.5 정의 7개, 5.5.1~5.5.9 원인·영향, 주목/임상 힌트), `GAIT_OBST_*`(5.6 정의, 5.6.1~5.6.5, 푸셔 증후군 주목·임상 힌트), `GaitPhaseGuideCard.jsx` `gait-obs-pelvis`·`gait-obs-trunk` 섹션.
- 평가 반영(`core/gaitTextbookEval.js`): 골반 낙하에 5.5.8~5.5.9 근거(MMT 3+ 미만, 뒤시엔느 보상, 측만증, 의도적 운동), 체간 기울기에 5.6.1·5.6.2 원인·영향·확인 방법 보강. 미평가 안내를 갱신(5.5.1~5.5.7, 5.6.3~5.6.5는 측정하지 않음).
- 인쇄 오타로 보이는 곳("후인", "골의")과 배치가 어색한 5.5.7 영향 항목은 글자 그대로 옮기고 표시함.
- 테스트: `__tests__/gait_obs_pelvis_trunk_1208.test.js` 신규. 실제 화면·카메라 확인은 못 함.

### 2026-12-08 · Claude Code · 교재 5.4 고관절 7가지(p.157~167) + 5.5 골반 시작 반영 (브랜치 feat/gait-hip-1208)
- 요청: 사진 11장(p.157~167) 업로드, "대충보지 말고". 사진 11장을 쪽마다 다시 열어 옮긴 글과 대조함.
- 추가(기존에 얹음): `core/gaitTextbookRef.js` `GAIT_OBSH_*`(굴곡제한·과도한 굴곡·되돌림·내회전·외회전·내전·외전·5.5 앞 3가지 정의, 주목/임상 힌트/보충설명), `GAIT_OBSK_HIP_PRE`의 p.157 정의 미완 문구를 p.158 내용으로 완성, `GaitPhaseGuideCard.jsx` `data-testid="gait-obs-hip"` 섹션.
- 평가 반영(`core/gaitTextbookEval.js`): 신규 항목 `tb_adduction`(가위걸음·교차 → 과도한 고관절 내전, 거짓내전 구분), `tb_abduction`(보행 폭 → 과도한 외전), `tb_toe_rotation`(발 방향 → 내회전/외회전, 정상 5° 이내 근거), 골반 낙하에 5.4.6 근거(반대측 처짐·MMT 3 이하·30분 걷기 후 지구력 확인) 보강, 보폭에 굴곡제한·되돌림 원인 추가. 후면·정면 전용 항목은 측면에서 제외. 판정 수준은 기존 앱 임계만 사용, 새 규준 수치 없음.
- 미평가(안내문에 명시): 단계별 고관절 굴곡제한·과도한 굴곡·되돌림·내/외회전 정도, 5.5 골반 들어 올림·기울어짐(p.167 앞 3가지 정의만 받음, 나머지 6가지 미수신).
- 테스트: `__tests__/gait_obs_hip_1208.test.js` 신규. 전체 404파일 / 4596 테스트 통과, `vite build` 성공. 실제 화면·카메라 확인은 못 함.

### 2026-12-08 · Claude Code · 교재 5.3 슬관절 7가지(p.147~157) + 5.4 고관절 시작 반영 (브랜치 feat/gait-knee-1208)
- 요청: 사진 11장(p.147~157) 업로드. 올린 내용이 실제 평가에 반영되길 원함.
- 추가(기존에 얹음): `core/gaitTextbookRef.js` `GAIT_OBSK_*`(굴곡제한 부하반응기·유각기, 과도한 굴곡, 동요, 과신전·급격한 신전, 외반·내반, 반대측 굴곡, 5.4 시작), `GaitPhaseGuideCard.jsx` "슬관절 7가지 (5.3)" 구역(`data-testid="gait-obs-knee"`).
- 평가 반영(`core/gaitTextbookEval.js`): 무릎 대칭 항목을 유각기 굴곡제한(toe drag·과도한 배굴 확인) 중심으로 보강하고 부하 반응기와 구분, 정면 무릎 외반/내반 항목에 고관절 외전근 약화+과도한 회내, 내측붕괴, 체간 측굴 등 5.3.5 원인·영향 추가(중둔근·소둔근 도감). 정렬 값이 입각기만이 아님을 문구에 정정. 과도한 굴곡·과신전·급격한 신전·동요·반대측 굴곡은 단계별 각도가 없어 미평가로 명시.
- 사진 재확인 결과: 말기 유각기 문장은 인쇄상 "불충분한 슬관절 굴곡"이 맞음(뒤바뀐 것 아님, 소제목과 어긋나게 인쇄됨을 표시), p.155 맨 위 한 줄은 p.154 맨 아래 "유각기 영향" 소제목의 본문, p.150·153 목록은 단을 넘어 이어지는 같은 원인 목록(p.153은 대표님 확인). p.155 "양쪽 모두…" 한 줄의 "양쪽"은 유각기 과신전·갑작스런 신전 두 가지(대표님 확인).
- 테스트: `gait_obs_knee_1208.test.js` 8건, 403파일 4582/4582, 빌드 성공.

### 2026-12-08 · Claude Code · 보행·스프린트 교재 기반 직접 평가 카드 (브랜치 feat/gait-eval-1208)
- 요청: 올린 교재(3장 관찰보행분석, 5.1~5.3)가 실제 측정 평가에 반영되길 원함. "확인해 보세요" 식 제안보다 직접 평가.
- 추가(기존 리포트에 얹음, 새 저장 없음): `core/gaitTextbookEval.js`(순수 `buildTextbookEvaluation(m, orientation)` — 골반 낙하→반대쪽 외전근, 체간 기울기, 보폭 좌우, 무릎 대칭→굴곡제한 쪽, 발목 ROM 좌우→족관절 제한 쪽, 정면 무릎 외반/내반→발 회내/회외 확인), `menus/GaitTextbookEvalCard.jsx`(원인 후보·영향·확인 방법·출처·근육 도감), `GaitReportDashboard.jsx`·`SprintReportDashboard.jsx`에 `GaitPhaseGuideCard` 앞에 연결. 판정 수준은 앱에 이미 있는 임계값(`GAIT_TUNING`, `GAIT_RANGES`)만 사용, 새 수치 규준 없음.
- 한계: 현재 측정값은 세션 요약이라 단계별(초기접지·입각중기 등) 각도는 없음 → 낮은 발꿈치·발바닥 닿기·단계별 저굴/배굴은 평가 불가("평가하지 못한 항목"으로 카드에 명시). 고관절 ROM 좌우는 3점 각도에 체간이 섞여 제외. 단계별 각도 수집은 실제 카메라 검증이 필요해 다음 단계.
- 테스트: `gait_textbook_eval_1208.test.js` 8건.

### 2026-12-07 20:47 · Claude Code · 문진 작업 패턴에 운동선수 항목 추가 (브랜치 claude/intake-athlete-option-20261207)
- 요청: 문진 2번 "하루 중 가장 오래 취하는 자세·작업 패턴"에 운동선수에게 해당하는 보기가 없음.
- 수정: `core/memberIntake.js` `WORK_PATTERN_OPTIONS`에 `athlete_training`("운동선수·체육 입시생 (종목 훈련·경기를 하루 수 시간 반복)") 추가. 저장은 기존 배열 그대로(새 필드 없음), "해당 없음"과는 기존처럼 같이 선택되지 않음. 추천 규칙은 추가하지 않음(근거 없는 규칙 금지 — 종목·움직임 문항이 이미 선수 추천을 결정). 화면은 옵션 목록으로 그려지므로 `MemberIntakeForm.jsx` 변경 없음.
- 테스트·빌드: 399파일 4555/4555 통과, 빌드·eslint 이상 없음(`member_intake.test.js` 1건 추가). 실기기 화면은 확인 못 함.

### 2026-12-07 · Claude Code · 목적별 측정 조합(프로토콜) — 탭 안 조합 + TEST별 조합 + 근거 등급 (브랜치 claude/test-protocols-20261207)
- 요청: 점프를 예로, 모든 측정 탭의 테스트를 운동 목적에 맞게 다양한 조합으로 묶고 근거·연구·데이터 기반으로 분석.
- 추가(기존 기록·허브에 얹음, 새 저장 없음): `core/testProtocols.js`(조합 29개·근거 레지스트리 17건·`protocolsForTest`·`testIndex`), `core/protocolAnalysis.js`(순수: 진행 상태 + 교차 분석 EUR·DJ 접지·좌우 LSI·내 기준선·왕복 차이·국민체력100·PAPS·ROM 좌우·낙상), `components/ai/MeasureProtocolPanel.jsx`(홈: 목적별/탭별/테스트별 보기, 측정 탭 안: 그 탭 조합 띠), `AiMeasureHub.jsx`(패널 연결·측정 기록 재조회·단계 클릭 시 해당 탭 열기), `JumpAnalysisHub.jsx`(`initialSubType`·`initialLeg`, 마운트 시 1회).
- 추가 반영(같은 날 15:50 요청): ① 화면에서 근거 등급 배지·근거 보기·"안전 보장 아님" 문구 제거(데이터 `EVIDENCE`는 내부에 유지). ② 결과리포트(`pages/Report.jsx`)에 "조합리포트" 섹션 추가 — `components/ai/ProtocolReportSection.jsx`, `protocolAnalysis.protocolHistory/buildProtocolReport`: 측정일마다 단계 값과 교차 분석, 과거 날짜 기준 평가(그날 이후 기록은 제외). 새 저장 없음. 테스트 398파일 4451/4451, build 성공.
- 추가 수정(16:54, 심폐 화면 혼동): 사진 속 화면은 스키에르고미터 1000m(`cardioTest.js:72`)인데 위쪽 조합 띠에 "로잉머신 … 2000m" 조합이 같이 떠 서로 다른 장비의 문구가 섞여 보였음. 코드의 로잉 2000m(`:48`)·스키 1000m는 정상. 수정: 조합 띠는 심폐 준비 화면 안에서 선택한 장비의 조합만 표시(`CardioTestMeasure.jsx` `protocolStripFor`), 진행 화면 제목에 장비 이름 추가("스키에르고미터 · 1000m 기록 테스트"), 조합 단계 클릭 시 해당 장비·테스트 선택(`initialMachineId/initialProtocolId`). 점검 테스트 `test_text_consistency.test.js` 신설(심폐 이름·설명 숫자=목표값, 조합 단계 이름=실제 테스트 이름, 스프린트·시니어·PAPS 숫자) — 다른 테스트에서 추가 불일치는 발견되지 않음(조합 단계 이름 `TUG` 표기만 통일). 테스트 399파일 4550/4550.
- 추가 수정(17:10, 패널이 너무 길다): `MeasureProtocolPanel.jsx` — 홈 패널은 접힘이 기본(제목+요약 "전체 N개"/"이 회원 맞춤 N개", `defaultOpen` prop), 목적별·탭별·테스트별 묶음은 아코디언(한 번에 하나만 펼침). 회원을 고르면 "맞춤" 보기가 먼저 열리고(최근 측정한 조합 최대 4개 + 문진 목적에 맞는 조합, 5개 초과는 "더 보기"), 목적·기록이 없으면 "맞춤 없음" 안내 후 탭별로 시작. 회원이 바뀌면 보기·펼침 초기화. 측정 탭 안의 조합 띠도 접힘이 기본. 실기기·실제 회원 화면은 확인 못 함. 테스트 399파일 4554/4554, 빌드·eslint 이상 없음.
- 근거 원칙: A 교재·공식(앱에 이미 반영) / B 연구(식별자 기록) / C 현장 설계. 출처 없는 규준 수치는 판정에 쓰지 않음(활동수준별 점프 높이표, RSI 등급표, 피로 5~10%, EUR 처방 구간 등). 좌우 90%는 Grindem 2016 계열 기준임을 밝히고 "통과가 안전 보장 아님"을 함께 표시.
- 비교는 같은 날(EUR·DJ) 또는 14일 이내(좌우), 기준선은 최근 90일 이전 CMJ 3회 이상일 때만. 무효·재확인 필요 기록 제외.
- 테스트: 신규 `test_protocols_integrity`·`protocol_analysis`·`measure_protocol_panel`. 전체 `npx vitest run` 397파일 4442/4442 통과(착수 전 394/4389), `npm run build` 성공, 변경 파일 eslint 경고 0.
- 미확인: 실기기·실제 회원 데이터로 화면 확인 못 함. 6m 타임드 홉 없음. 조합 구성 자체의 효과는 직접 검증한 연구 없음(C 표기). 측정 탭 안 띠가 화면을 얼마나 차지하는지 폰에서 확인 필요.

### 2026-12-07 · Claude Code · 회원 이름 수정 시 스케줄·리포트 이름 함께 변경 (브랜치 claude/member-rename-cascade-20261207)
- 증상: 회원 이름을 고쳤는데 스케줄에는 옛 이름이 그대로 남음.
- 원인: 스케줄(`schedules.memberName`)과 측정 리포트(`ai`·`gait/posture/rom_reports`의 `memberName`·`member.name`, `users/{id}/reports` 미러)가 저장 시점의 이름을 복사해 둠. 수납·정산은 회원 이름을 그때그때 읽어 해당 없음(확인함).
- 수정: `services/memberRename.js`(순수 함수) + `demoData.js` `__syncMemberNameCopies`, `store.updateMember`가 이름 변경 시(또는 옛 이름이 남은 스케줄 발견 시) 전파. 멱등. 실패하면 회원 `nameSyncPending` 표시 + 안내, 다음 저장 때 이어서 반영. `MemberDetail.jsx` 저장 실패 문구에 안내 반영.
- 이미 이름만 고친 회원: 회원 기본정보 수정 → 저장을 한 번 누르면 옛 이름이 남은 스케줄·리포트가 복구됨(이름이 같아도 stale 스케줄이 있으면 전파).
- 하지 않은 것: 트레이너 이름 복사본(`trainerName`) 전파는 이번 범위 아님. 음성 임시 캐시는 재시작 시 사라져 제외.
- 검증: `npx vitest run` 394파일 4389 통과(신규 2파일 13건), `npm run build` 성공. 실기기·실 Firestore는 확인 못 함.

### 2026-12-07 · Claude Code · 측정 추천 세부 권장 + 회원 측정이력 진단·보강 (브랜치 claude/recommend-detail-history-20261207)
- 배경: 문진(intake)·추천 엔진 v2·안전 해제는 #152, 문진 체크박스 UI는 #153 으로 이미 병합됨.
- 추천: `core/recommendationDetail.js` 신설 — 상위 3개 추천마다 문진에 맞춘 "세부 권장"(세부 종목·관절·촬영 면, 최대 3줄)을 `candidate.details` 로 붙이고 `MemberTestRecommendationPanel.jsx` 에 표시. 점수는 문진 근거가 여러 개여도 과대 가산되지 않게 체감 적용(추가분 최대 +8), 동점이면 기록이 없거나 오래된 측정을 먼저.
- 측정이력(회원관리): 원인은 재현·확인 못 함(앱을 Firebase 없이 못 돌림, 비정상 데이터 퍼징은 통과). 대신 진단·복구 보강 — `aiStore._loadErrors`(컬렉션별 읽기 실패 기록), `loadMeasureEntriesDetailed`(건수·오류), `MemberMeasureHistory.jsx` 에 불러온 기록 건수 줄·일부 실패 안내·"다시 불러오기"·1회 자동 재시도·카드별 오류 격리.
- 검증: `npx vitest run` 392파일 4377 통과(기준선 390/4354 대비 신규 2파일), `npm run build` 성공, 변경 파일 eslint 오류 없음. 실기기는 확인 못 함.
- 남은 일: 측정이력이 여전히 비면 화면의 "불러온 기록 · 세션/보행·점프/자세/ROM" 건수와 빨간 안내를 확인해 알려주세요(배포 후 PC는 Ctrl+F5).

### 2026-12-04 · Claude Code · 자세·체형 측정 저장 팝업/저장 상태 보강 (브랜치 fix/posture-save-1204)
- 증상: 측정 후 '저장하시겠습니까?' 창이 안 뜨고 리포트에 저장 안 됨(화면엔 '리포트 저장' 버튼만 보임).
- 확인: jsdom 재현(PostureMeasure 단독 + 허브 안)에서는 리포트 생성 즉시 onSave 호출 → 팝업 표시 → '저장' 시 세션 저장까지 정상. 실제 기기 원인은 재현 못 함(확인 못 함).
- 보강: `AiMeasureHub.jsx` askSaveConfirm 의 품질 계산을 try/catch 로 감싸 예외가 나도 팝업은 항상 표시. `PostureMeasure.jsx` 저장 중(saving) 상태 문구 추가(예전엔 아무 표시 없음). 테스트 `posture_save_visible_1204.test.js`.
- 기기 확인 필요: 최신 배포 반영 여부(PWA 캐시 새로고침) 후 재측정.

### 2026-12-03 · Claude Code · 바벨 리프팅(8번 VBT·1RM) 화면 경량화 (브랜치 perf/barbell-light-1203, #143 위에 쌓음)
- 요청: 8번 한정으로 1RM·VBT·바 궤적 인식만 잘 되게 두고 나머지는 가벼워도 됨(프레임 확보).
- 수정: 자세 모델 lite(`core/barbellLight.js` BARBELL_MODEL_TIER), 카메라 1280×720 우선(`cameraSelect.js` light 옵션 → `usePoseEngine` light), 녹화 캔버스 720×960 / 720×720(`recordAspect.js` outputSize(aspect, true)). `VbtMeasure.jsx`·`OneRMEstimate.jsx` 에만 적용, 다른 측정 화면은 기존 그대로.
- 하지 않은 것: 자세 인식을 2프레임마다 건너뛰기 — 오프라인 비교에서 추적 프레임이 약 10% 줄어(추적기가 지난 힌트 보관 안 함) 제외.
- 검증: `npx vitest run` 380파일 4259 통과(신규 2파일·기존 2건 기대값 갱신), `npm run build` 성공. 실기기 fps 향상폭은 확인 못 함 — 같은 영상으로 전/후 fps 를 화면 표시값으로 비교 필요.

### 2026-12-03 · Claude Code · VBT·1RM 원판 찾기를 사람 기준으로 + 처리 부담 축소 + 스켈레톤·터치 (브랜치 fix/vbt-pose-anchor-1203)
- 증상(대표님 녹화 5개: 데드리프트 2·스쿼트 1·클린 2, 모두 약 4.4fps): 궤적이 머리·손·허리에 그려짐, 원판 고리 안 잡힘, 터치 안 됨, 스켈레톤 없음, 프레임 낮음.
- 원인: ① 원판 추적이 "움직이는 원"이면 다 후보 → 머리(흰 벽 대비 뚜렷)·몸통 곡선·배경 메디신볼·작은 허브 원으로 옮겨붙음. ② 잠금 전 후보 4개 동시 추적+전체 탐색이 무거움(서버 216px 기준 프레임당 중앙 5~17ms, 최대 140ms → 폰은 수 배). 녹화 합성이 rAF 라 메인 스레드가 막히면 녹화도 4fps. ③ 터치는 전체 화면 원 검출에 의존 → 어두운·흔들린 원판에서 실패. ④ VBT 화면엔 원래 스켈레톤을 안 그림.
- 수정: `plateTracker.js` — `plateHintFromPose`(손목 중점·코~발목 px), `detectPlateNear`(손목 1.8r 안·반지름 = 코~발목의 0.13~0.42·정중앙 슬리브 원 `hubCheck`/`HUB_OK`), 추적기 `update(…, hint)` 사람 기준 모드(150ms마다 손목 근처 탐색 → 같은 자리 2번이면 잠금, 예측 = 손목 이동량, 손목에서 3프레임 멀어지거나 슬리브 3프레임 안 보이면 풀고 재탐색, 사람 인식이 끊기면 1.5초간 마지막 손목·원판 위치 기준), `pickPlateAt`(터치: 누른 점 근처·사람 키 범위, 실패 시 누른 점에서 반지름 재추정). `VbtMeasure.jsx`/`OneRMEstimate.jsx` — scan() 제거·힌트 전달, VBT 화면 스켈레톤(`drawLiveSkeleton`, 스켈레톤 설정 따름, 녹화엔 안 남김), `usePoseEngine` 에 `maxPoses` 옵션(VBT·1RM = 1명).
- 검증(오프라인, 녹화 영상에 MediaPipe 포즈 실행 → 216×288): 프레임당 처리 중앙 1~4ms(이전 5~17ms). 잠금·추적 프레임 05 92/114, 06 110/140, 07 82/106, 08 64/87, 09 42/109. 머리·몸통 오인 사라짐(오버레이 확인). 남은 오류: 4fps 빠른 구간 몇 프레임(원판이 한 프레임에 반지름 이상 이동), 09는 사람 인식 자체가 자주 끊김.
- 미확인: 실기기 fps(numPoses 1의 효과 포함), 실제 렙 수·속도 정확도(4fps 영상이라 판단 불가), 고속영상(업로드) 경로는 손대지 않음.
- 테스트 4255 통과, 빌드 정상.

### 2026-12-03 · Claude Code · 신체정보(1번) 일부만 입력해도 '이상 데이터'로 뜨던 문제 수정 (브랜치 fix/bodyinfo-no-anomaly-1203)
- 증상: 신체정보에서 필요한 항목만 입력하면 리포트에 '이상 데이터'로 표시. 대표님 요청: 신체정보는 이상 데이터로 볼 필요 없고 회차별 비교만 되면 됨.
- 원인: 신체정보는 `data.weight`처럼 평평하게 저장되는데 `bodyInfoMetrics`는 `data.measurements`만 읽어 지표 0개 → '빈 결과(점수·지표 없음)'로 오판. 또한 체중 없이 키·혈압만 입력하면 저장 화면이 막히고 `weight: Number('')`=0 으로 분석됨.
- 수정: `comprehensiveReport.js` — `findAnomalies`가 신체정보(`menu==='body'`) 기록은 모든 이상 규칙에서 제외(`isBodyInfoRecord`), `bodyInfoMetrics`가 평평한 저장 모양도 읽음(회차별 비교에 키·체중·혈압 반영). `BodyInfoMeasure.jsx` — 체중/키/혈압 중 하나만 있어도 분석·저장, 체중 미입력은 0이 아니라 null.
- 검증: `npx vitest run` 379파일 4251 통과(신규 3건), `npm run build` 성공. 실기기 확인 못 함.

### 2026-12-03 · Claude Code · 원판 잠금 오인(몸통)·저fps 이탈 수정 + '시작' 사진 (브랜치 fix/vbt-plate-lock-1203)
- 증상(대표님 화면녹화, 데드리프트 약 4fps): 원판 링이 엉뚱한 곳, 궤적 점이 원판 중심이 아니라 발 쪽에 멈춤, 결과 '시작' 사진이 랙 장면.
- 원인 ① 같이 위아래로 움직이는 몸통(약한 원)이 먼저 '움직이는 원'으로 잠김. ② 4fps에서 원판이 한 프레임에 반지름 가까이 이동해 예측·탐색 범위를 벗어나고, 기준(cov≥0.22)이 낮아 배경 잡동사니에 붙음. ③ 시작 사진 = 세션에서 처음 사람이 인식된 프레임(`captureQuality.js` snaps[0], 첫 장은 삭제 안 됨).
- 수정: `plateTracker.js` — 트랙별 covEma/pkEma(테두리 뚜렷함), 여러 후보가 움직이면 가장 뚜렷한 원 잠금, 잠금 중에도 도전자 후보(전체 탐색 0.4~1.5초마다)를 따라가다 훨씬 뚜렷(1.6배)하고 움직이면 갈아타기, 속도 예측 0.6·상한 0.8r, 이미 뚜렷하던 원판은 cov가 절반 아래면 놓침. `captureQuality.js` — 전신이 잡힌(ok) 사진만 우선 보관·시작으로 사용, `resetCaptureSnapshots()` 를 녹화 시작에 호출(`VbtMeasure.jsx`).
- 검증: 해당 영상 오프라인 재현(216px 크롭) — 수정 전 프레임 20~45 내내 원판 왼쪽 랙(x39)에 붙음 → 수정 후 원판(x75,y139) 추적, 빠른 구간 몇 프레임만 놓침(스캔으로 복구). 이전 영상 a/e: 놓침 22→9 / 4→5. 새 추적 테스트 2건은 합성 장면이라 구 코드에서도 통과(회귀 방지용), 시작 사진 테스트는 구 코드에서 실패 확인.
- 미확인: 실기기 재촬영, 매우 빠른 구간(블러)의 궤적 끊김, 이미 저장된 기록은 재계산 안 됨.
- 테스트 4244 통과, 빌드 정상.

### 2026-12-02 · Claude Code · VBT·1RM·고속영상 궤적·속도: 원판 원형 추적으로 교체 + 녹화 HUD 시인성 (브랜치 fix/vbt-plate-track-1202)
- 현장 영상(밤) 원인: ① 색 원판 덩어리 자동 인식(#135)이 랙에 세워 둔 노랑·초록 원판(정지)을 골라 거리 기준·슬리브 자동 지정이 틀어짐 → ROM 175~255cm, 속도 4~7m/s, 28초에 24렙. ② 슬리브 색 추적이 원본 해상도로 매 프레임 픽셀을 읽어 처리 7~8fps.
- 새 `core/plateTracker.js`: 축소 흑백(긴 변 288px) 1장/프레임 → 그래디언트 허프로 원 후보 → 위아래로 움직이는 원만 잠금(랙 원판 탈락) → 같은 반지름으로 국소 추적(반지름은 "가장 바깥 뚜렷한 테두리" 중앙값 — 검정 원판의 흰 글자 링에 걸리지 않게, 링 밝기 지문으로 다른 원 옮겨붙음 방지). `createBarSourceSelector`: 세트마다 원판/손목 중 하나만(원판 확정 시 녹화 시작부터 원판 기록 재생, 후보 없이 2초·확정 없이 6초면 손목).
- VbtMeasure: 원판 중심 = 바 위치, 지름 450mm = 거리 기준(`autoTag:'track'`, 신뢰도 90, 키 환산과 비교 안 함 — 원판이 몸통보다 카메라에 가까워 원래 30~40% 차이). 화면 누르면 그 원판으로 고정(`forceLock`). 색 추적(endcapTracker)·plateDisc 자동 지정 제거. 결과에 `barSource` 저장. 녹화 합성 30fps 제한.
- OneRMEstimate: 같은 원판 추적(자동만, 탭 없음).
- 녹화 HUD: 게이지 우상단(가운데 바 궤적 비움), 속도 구간 칩, 렙 카드 '저하 N%', 숫자 기준 3줄. 궤적 어두운 외곽선. 실시간 게이지에도 구간 칩·기준 한 줄.
- 오프라인 확인(업로드 영상 2개, 저장소에 넣지 않음): 검정 5kg·초록 10kg 원판 모두 잠금·추적, 렙 5개·ROM 31~38cm. 실기기 처리 fps·속도 정확도는 미확인. 이미 저장된 기록은 재계산 안 함.
- 고속영상(`LiftingUploadAnalysis.jsx`)도 같은 원판 추적으로 교체(탭 불필요, 눌러서 고정 가능): `videoAnalyzer` 에 `onAnyFrame`(사람 인식 실패 프레임 포함) 추가, 축소 384px, 같은 프레임 중복 제거(`frameDiff`), 시간 기준 영위상 2차 평활(±max(25ms, 1.6프레임)) 후 15ms 간격 솎기(`decimateTrack` — 240fps 떨림이 최고속도를 부풀리지 않게), 거리 기준 = 추적 전체로 고른 원판 반지름. 원판을 못 잡으면 손목 중점. 저장: `barSource`, `plateRadiusPx`, `precision.distinctFrames/duplicateFrames/smoothingHalfWindowMs`.
- 추적기 보강: 반지름은 원판이 움직인 위치들의 "방향×반지름" 지지도를 배경 바닥 빼고 누적해 고름(`rimFromSectors` — 랙 기둥·뒤 원판 호에 끌려가 커지던 문제), 가장 센 원이 지문 불일치면 2·3순위 후보 확인, 놓치면 탐색 범위 확대.
- 오프라인(업로드 영상, 384px): 초록 원판 반지름 48.0(눈대중 47.7), 검정 원판 45.8(눈대중 약 48, -4~6%). 합성 240fps 사인 궤적에서 최고속도 오차 중앙 약 2%·최대 약 6%. 실제 고속영상·실기기 미확인.
- 테스트 4240 통과, 빌드 통과.

### 2026-12-02 · Claude Code · 여러 명 인식 시 맨 앞 1명 우선 (브랜치 feat/front-person-1202)
- `core/frontPerson.js` 신설: 포즈 엔진 3곳(`poseBackend.js`·`usePoseEngine.js`·`poseImageBackend.js`)이 최대 3명까지 검출(`numPoses` 1→3)하고, 보이는 관절 박스 대각선이 가장 큰(=카메라에 가장 가까운) 사람을 선택. 한 번 고른 사람은 이전 위치 기준으로 유지(sticky), 다른 사람이 1.3배 넘게 커지면 전환. 한 명이면 기존과 동일.
- 주의: numPoses 증가로 처리 fps가 떨어질 수 있음 → VBT 화면 fps 칩(카메라/처리)으로 현장 확인. 실기기 미확인.

### 2026-12-02 · Claude Code · SLST 유지시간 7단계 등급·점수 (브랜치 feat/slst-stages-1202)
- 대표님 지정(눈뜨고 45초 기준): 정상 45↑ / 안전 34~45 / 양호 24.3~34 / 주의 16.7~24.3 / 경계 10~16.7 / 심각 5~10 / 재평가 필요함 5 미만. 점수 100/90/80/70/60/40/20.
- `singleLegStance.js`: `holdStage`, `STANCE_STAGE_KO/SCORE`; 레그·시행에 `stage`. status 매핑 정상·안전·양호=normal, 주의·경계=caution, 심각·재평가=risk(10초 미만 즉시확정, 값은 기록). 점수는 min(등급 점수, status 상한 100/70/40).
- 기준 변경: 목표 30→45초, 주의선 20→24.3초. 눈감고·70대 이상은 목표 대비 같은 비율(눈감고 최소=목표×10/45). 평균 40초 이상 연령대는 45초 유지, 60대는 평균 32.1초 비율. 중간 종료(발닿음)는 시간 등급으로만 판정(early_end 플래그 제거).
- `StanceReportDashboard.jsx`: 등급별 라벨, 지표는 '기록만(판정 제외)'. 이미 저장된 리포트는 재계산 안 함. 실기기 미확인. 테스트 4216 통과.

### 2026-12-02 · Claude Code · 한발 서기(SLST) 목표 시간 이후 종료를 '위험'으로 판정하던 문제 (브랜치 fix/slst-1202)
- 증상: 눈뜨고 43.9/42초·눈감고 59.3/56초를 버텼는데 4개 전부 '위험'(35점). 원인: 발을 내리는 정상 종료가 `stepOut`(foot_down)·`balanceLoss`(내릴 때 골반 급이동)로 기록 → `judgeTrial`이 즉시확정 위험으로 처리. 점수 35는 위험 등급 고정 점수(정상100/주의65/위험35의 평균, `computeStanceScore`).
- 수정: `singleLegStance.js judgeTrial` — 유지시간이 연령별 목표(`th.targetMs`) 이상이면 stepOut·balanceLoss를 즉시확정 사유에서 제외(목표 전 발닿음·휘청임은 그대로 즉시 위험). `singleLegStanceTracker.js` — `targetMs` 이후 발내림·휘청임·회전은 정상 종료(`manual_stop`), 45초 상한에서 자동 정상 종료. 라이브/업로드 화면이 `targetMs` 전달.
- 단계별 판정(대표님 요청): 중간 종료(발닿음·휘청임)를 무조건 위험으로 보지 않고 버틴 시간으로 나눔 — 최소 유지(눈뜨고 10초) 미만=위험, 최소~목표=주의(`early_end_step_out`/`early_end_balance_loss`, 1회로 확정), 목표 이상=정상. `stanceMetricStatus`는 단일 시행도 소프트 플래그로 항목 상태 표시. 기존 테스트 2건은 의도된 변경에 맞춰 입력값(12초→8초, 눈감고 4초→2초) 조정. 리포트 안내 문구 갱신.
- 미해결: 품질 칩 '전신이 화면에 다 들어온 시간 0% · 카메라가 너무 멂'(captureQuality.js:211)은 이번에 안 건드림(영상으로 확인 필요). 실기기 미확인.

### 2026-12-02 · Claude Code · VBT·1RM 원판 자동 인식(거리 기준·슬리브 자동 지정) (브랜치 feat/vbt-auto-1202)
- `core/plateDisc.js` 신설: 대기 중 ~3회/초 프레임을 축소해 색 원판(빨강·파랑·노랑·초록) 덩어리를 찾고(원형도·채움률, 가장자리 접촉 제외), 6회 안정되면 지름 450mm → 거리 기준 자동 적용(`referenceScale.auto`). 색 원판이 없으면 검정(5kg)을 손목(hint) 35% 이내 원형 덩어리로 시도(더 엄격, 키 환산과 25% 넘게 다르면 거부).
- VBT(`VbtMeasure.jsx`): 원판 중심을 슬리브로 자동 지정. 직접 찍은 기준·슬리브가 항상 우선, 슬리브 해제 버튼이면 자동 지정 중단. 신뢰도 자동 84(검정 78)/직접 88.
- 1RM(`OneRMEstimate.jsx`): 원판 자동 기준으로 cm 환산(없으면 키 환산 — 선 자세 상위 분위수×0.89, 벤치는 코~발목 직선거리). 1RM은 탭 색 추적 금지 정책(기존 테스트)이라 슬리브 추적은 넣지 않음(손목 중점 유지).
- 한계: 가려진 원판은 인식 불가 → 키 환산(VBT는 탭 지정 가능). 실기기 미확인.

### 2026-12-02 · Claude Code · VBT 후속: 손목 없는 튐 방지·60→30fps 폴백·키 환산 신뢰도 (브랜치 fix/vbt-fallback-1202)
- `barTrail.js createSleeveAnchor`: 손목이 없어도 직전 채택 위치에서 0.10 넘게 튄 슬리브 점 거부(12프레임 지속 시 수용).
- `cameraSelect.js`: preferFps≥50이면 min(≈50) 하드 제약 → ideal 60 → min24/ideal30 → 기존 후보 순 폴백.
- `calibration.js`: 선 자세 상위 90% 키 비율(`uprightHeightRatio`, 스쿼트·데드리프트 앉은 구간 과대 환산 방지), 코~발목=키×0.89 보정(`NOSE_ANKLE_FRACTION`), `scaleConfidence`(기준물·표본·기준물↔키 일치도). VbtMeasure 상단 '거리 신뢰도 %' 칩, 저장 필드 `scaleConfidence`.
- 실기기 미확인. 0.89·임계값은 인체측정 평균 기반 추정치.

### 2026-12-02 · Claude Code · VBT/1RM 현장 영상 점검 반영 (브랜치 fix/vbt-color-trail-1202)
- 슬리브 표시: 상단 칩에 슬리브 지정/추적 상태 표시, 손목 미검출·전신 미검출이어도 슬리브가 잡히면 바 위치·궤적 기록(`VbtMeasure.jsx useSleeve`).
- 폰 주의 문구: 프레이밍 칩 접기(탭 펼침), 허브 amber 안내는 `sm:` 이상에서만(`BarbellLiftingHub.jsx`).
- 거리 기준: 폰에서 touch+click 이중 발화로 같은 점이 2번 찍혀 기준 길이=0이던 문제 → `CameraStage.jsx handleTap` 800ms 중복 차단. `calibration.js`에 화면비 보정·최소 거리(0.03) 추가, 기준선·상태 칩 표시, ROM>100cm 경고.
- fps: `core/fpsMeter.js` 신설, `usePoseEngine`이 카메라 fps(track settings)와 처리 fps를 노출, 칩 표시 + 저장 필드 `captureFps`·`processedFps`. 60fps는 `ideal` 요청일 뿐 보장 아님.
- 색 인식: 현장 Podium 원판 실측(노랑 H34 S.71 V.63, 파랑 H226 S.14~.28 V.24~.48, 초록 정상)이 IWF 규칙 밖이라 인식 0이었음 → `plates.js` 범위 확장(밝은 회청색은 파랑 제외). 5kg은 검정이라 자동 인식 불가 → 수동 버튼 라벨 '검정·흰색'.
- 테스트 4185 통과, 빌드 통과. 실기기 미확인. 한발 들기(SLST) 즉시/저장 판정 통일은 캡처 대기.

### 2026-12-01 · Claude Code · VBT 벤치 거리 환산 수정 (브랜치 fix/vbt-bench-scale-1201, 미푸시)
- 증상: 벤치 VBT에서 렙은 잡히나 수직이동 100cm대·렙별 속도 들쭉날쭉. 원인=누우면 세로 키비율(코~발목 Δy)이 ~0이 되어 cm 환산 폭증. → 벤치는 코~발목 직선거리(`barbell.js bodyLengthRatio`, `VbtMeasure.jsx` ph 계산)로 환산.
- 슬리브 탭·궤적 토글은 이미 main에 있음. 영상에서 궤적선이 천장 흰색 LED 띠로 튐 → 원인: 무채색(밝은 회색) 슬리브 색 추적이 흰 조명으로 드리프트(색 허용치 안). 수정: `barTrail.js createSleeveAnchor`가 손목+오프셋에서 0.12 이상 벗어난 슬리브 점을 거부하고 손목 기준으로 잇고, 8프레임 연속 거부 시 `endcapTracker.relocate`로 추적점을 되돌림(표시 전용, 속도·렙 판정 불변). 실영상 재생 검증은 못 함(영상에 UI가 구워져 있음).
- 테스트 전체 통과(4156), 빌드 통과. 실기기 미확인.

### 2026-11-30 · Claude Code · 4·5번 보행 리포트에 교재 목차 기반 "걸음 단계 읽는 법" 카드 (feat/gait-textbook-ref-1130)
- 12-01 Perry 3장 '기본 기능'(p.19~45) 반영(`gaitTextbookRef.js` GAIT_PERRY_*, 카드 `data-testid=gait-perry-ch3`): 전달/이동 단위(11관절), 4가지 기능, 락커 4개(뒤꿈치·발목·전족·발가락), 충격 흡수, 안정, 에너지, 단계별 선택적 근 조절. 책이 근육 이름을 적은 곳(앞정강근 48, 대퇴사두근 25~27, 가자미근 35, 장딴지근 34)만 근육 도감 칩으로 연결. 수치 판정 기준 변경 없음(코드 임계값 그대로). 흐려서 제외: p.27 힘측정판 수치, p.28 속도별 근 활동 강도, p.43~44 본문 일부. 확인 필요 표시: 중력중심 4.6cm, 에너지 38%. 골반 회전각(Michaud 3°)과 Perry 값 비교는 미적용.
- 12-01 관찰을 통한 보행분석 2판 제2장 p.19~53 반영(`GAIT_OBS_*`, 카드 `data-testid=gait-obs-ch2`): 표 2.8~2.15 단계별 관절 각도·근 활동(8단계), 표 2.7 보행속도, 보행 파라미터·나이별·달리기, 패신저(HAT)·보행의 결정요인·중력중심 동요. 책이 적은 근육은 도감 번호(48·49·50·35·34·52·53·26/27·33·18·19·29~31·23~25)로 칩 연결. 판정 기준·코드 임계값 변경 없음. 확인 필요 표시: 말기 입각기 족관절·거골하 근활동, 전유각기 고관절/족관절/발가락, 1세·7세 분당 보폭수, 결정요인 마지막 2항, 중력중심 2.3/4.6cm. 제외: HAT 측방 속도, 지면반발력 위치(p.29). p.18 표 2.6·2.7은 기존 `GAIT_OPPOSITE_LEG` 등과 중복 없이 표 2.7만 추가.
- 12-01 Perry 보행분석 18장 달리기(p.395·398~408) 반영(`GAIT_RUN_*`, 카드 `data-testid=gait-run-ch18`): 달리기 4시기(입각기·초기부양기·중간유각기·말기부양기), 무릎·엉덩관절·발목 움직임, 단계별 근 조절(앞정강근 48·뒤정강근 49·짧은종아리근 50·비복근 34·가자미근 35·넙다리네갈래근 25~27·햄스트링 33 등 도감 칩), 발 압력, 속도 효과, 임상적 의미. 판정 기준·코드 임계값 변경 없음. 미반영: p.396~397, 그래프 속 %값.
- 12-01 휘틀의 보행분석 제2장 p.52~66 반영(`GAIT_WHITTLE_GRF/MOMENT/ENERGY/SIX/START_STOP/AGE`, 카드 `data-testid=gait-whittle-p52`): 지면반발력 3요소·COP, 지점모멘트 MS=MH+MK+MA(Hof 수정식), 에너지 Ew·Em 공식(70 kg 1.4 m/s 약 330 W), 보행의 6요소(수직 약 50%·수평 약 40% 감소), 개시·정지(왼발 닿을 때 몸통 약 85%, 한두 발짝에 정상속도), 어린이·노인 보행(소아 평균 0.70 s/171보/분, 7세 0.85 s/141). 판정 기준·코드 임계값 변경 없음. F1~F3는 그래프 눈금에서 읽은 대략값. 미반영: 표 1 정상범위 숫자(해상도), 그림 눈금값.
- 12-01 걸음 리포트 수정: ① 저장(JPG)할 때 접힌 `<details>` 안쪽이 다른 카드 위에 겹치던 문제 — `reportShare.js hideClosedDetails`로 캡처 복제본에서만 숨김. ② 걷기 접지 시간에 "실제보다 짧게 나옴" 안내. ③ 분당 걸음수 카드에 확인용(걸음수 기준·주기 기준·구간 초) 표시, 새 측정부터 `cadenceSource·stepCountCadenceSpm·frequencyCadenceSpm·stepSpanSec` 저장(구버전 리포트는 표시 없음). ④ 입각기 비율은 발 이동 방향 프레임 비율이라 구조상 50% 근처 → `stanceRangeFor`가 항상 null(판정·점수 제외, 참고값). 종합 점수 계산에서 입각기 항목이 빠지므로 점수가 달라질 수 있음. 미확인: 실제 기기 저장 이미지, 접지 판정 기반 입각기 비율(영상 검증 필요).
- 12-01 결과 리포트 사진 칸 고정: 전/후 사진이 세로로 길어 A4 글자를 밀어내던 문제 — `QuickResultSheet.jsx SnapshotStrip`을 120×160px 고정 칸(사진은 contain)·이전/현재 한 줄 배치·묶음당 최대 2장으로 변경(`SNAPSHOT_SLOT`). 미확인: 실제 저장 A4 이미지에서의 쪽 나눔.
- 12-01 달리기의 과학(Chris Napier) p.14~15·18~19·46~49 반영(`GAIT_NAP_CYCLE/PHASES/CONTRACTION/MUSCLES/GRF/MOMENT/DIAGONAL`, 카드 `data-testid=gait-napier-run`): 달리기 4단계, 입각기 약 40%·유각기 약 40~100%(그림 눈금 대략값), 동심·편심·등척수축, 지면반력·에너지 저장, 모멘트(무릎·발 뒷/앞부분 접촉). 판정 기준·코드 임계값 변경 없음. 확인 필요: 18~19쪽 쪽수(사진에 쪽번호 없음), 48~49쪽 문장 요지, 근섬유·힘의 최소화·역학적 연속체 상자 미반영.
- 12-01 Perry 18장 재촬영(p.404·405·407) 확인: 무릎 13° 굴곡, 발목 말기부양기 5° 배측굴곡, 8.7 mph 부양기 약 3배, 과도한 회내 뒤정강근 4배(체중수용기 기준) 모두 확정.
- 12-01 위 p.19~53 재촬영 확인(p.23·38·39·49·50): 표 2.11(말기 입각기)·1세 170/7세 140 보/분·중력중심 2.3/4.6cm는 확정. 보행 결정요인 6가지는 앞서 잘못 적은 부분을 바로잡음(③ 골반 측방 이동+무릎 생리적 외반 ⑤ 중간 입각기 제어된 발 배굴 ⑥ 말기 입각기 발꿈치 들기·초기 닿기 발꿈치 닿기), 골반 측방경사는 4~7°. 표 2.12(전유각기)의 슬관절 칸 "15° 굴곡"과 거골하 칸 "60° 신전"은 책 표 배치가 어색해 인쇄된 대로 기록. 남은 확인 필요: 표 2.11~2.15 중 초기 닿기 거골하·발가락 근, 말기 유각기 발가락 신전 근.
- 12-01 p.46 표 2.8·p.53 표 2.15 재촬영으로 초기 닿기 거골하·발가락(앞정강근·장지신근·장무지신근)과 말기 유각기 발가락 0~25° 신전(앞정강근군) 확정. 표 2.8~2.15 확인 필요 칸은 표 2.12 배치 의문 2곳만 남음.
- 12-01 p.50 표 2.12·p.51 표 2.13 재촬영 확인: 표 2.13(초기 유각기) 전부 일치, 표 2.12는 이전 기록과 동일(15° 굴곡·60° 신전 배치는 책 인쇄 그대로).
- 12-01 근육 도감 47→53개: 앞정강근(48)·뒤정강근(49)·종아리근(50)·오금근(51)·발가락굽힘근(52)·발가락폄근(53) 추가. 원본 `D:\교육&공부\PNG 근육 파일`(빨강·파랑) → 520px 투명 webp(`public/muscles/m48~m53(b).webp`). 걸음 카드 근육 칩에 연결, '도감에 없음' 문구 제거. 앞·뒤 해부도 SVG(`MuscleAnatomyFigure`)는 변경 없음. 파일 존재 테스트 추가.
- 12-01 자세 foot_leg 근육 연결 교체(`muscleAtlas.js` REGION_ATLAS): 긴장 [21,34]→[21,50](종아리근=비골근), 약화 [18,35]→[18,49](후경골근=뒤정강근). 대표님 확인 반영. 자세 쪽 남은 그림 요청: 후두하근, 심부 경추 굴곡근(현재 41·38·37번으로 대신 표시).
- 12-01 도감 53→58개: 후두하근(54)·심부경추 굴곡근(55)·상부(56)/중부(57)/하부(58) 승모근 추가(1번 승모근 전체는 유지). 연결 교체: head_neck 긴장 [56,54,4,41]·약화 [55](38·37 대용 제거), shoulder_back 약화 [57,58,5,14], ITEM_ATLAS forward_head 동일·shoulder_height 긴장 [56,4]. 기존 테스트 2곳 기대값 갱신.
- 근육 연결(대표님 요청): 걸음 카드에 '걸음에 쓰이는 근육' 칩 추가 — 자세 체형 근육 경향 해부도와 같은 근육 도감(`core/muscleAtlas.js`, `MuscleAtlas.jsx`)을 재사용, 새 근육 시스템 없음. 단계별 근육 배정은 교재 쪽을 읽은 뒤 추가(미적용). 도감에 없는 근육(앞·뒤정강근, 종아리근, 오금근, 발가락근)은 미연결.
- 보행 교재 8권 목차(사진 16장) 확인. 본문·수치 기준은 못 봄 → 숫자 기준은 추가하지 않음.
- `core/gaitTextbookRef.js`(Perry/RLA 8단계·3과제·수치↔단계 대응·관찰 순서·교재 목록), `menus/GaitPhaseGuideCard.jsx`(접이식, 계산 없음). `GaitReportDashboard`(4번)·`SprintReportDashboard`(5번)에 삽입.
- 이미 있던 것(접지·체공·오버스트라이드·팔 스윙·입각/유각 비율·골반·몸통·무릎)은 그대로. 보행속도·보폭(m)은 보정 없이 단일 카메라로 못 구해 미추가.
- 테스트 `gait_textbook_ref_1130.test.js` 3건. 실기기 확인 못 함.
- Perry 2판 제2장(p.9~16) 사진 확인 → 8주기 용어·간격(%)·3동작(WA/SLS/SLA)을 책 그대로 반영: 0~2, 2~12, 12~31, 31~50, 50~62, 62~75, 75~87, 87~100. 입각기 0~62%·유각기 62~100%(p.10 그림 2-1). 기존 입각 기준(`GAIT_STANCE_RANGE_WALK` 55~65%)과 모순 없어 코드 값은 그대로.
- 휘틀 5판 2장(p.36~52) 사진 확인 → 용어(걸음 길이 step / 한걸음 길이 stride / 보폭 너비 / 겹버팀 등)·속도 공식(속도 = 한걸음 길이 × 분당 걸음수 ÷ 120)·책 그림 예시 타이밍(디딤 ~60/흔들 ~40, 겹버팀 각 ~10, 뒤꿈치 올림 32%, 반대 닿기 50%, 발가락 들기 ~60%, 양발 접근 ~77%, 정강뼈 수직 ~86%)을 카드에 추가. 1인 예시라 판정 기준으로 쓰지 않음. 코드의 '보폭 비율'(발목 간격/신장)은 책 용어로 step length에 가까워 용어 정리 후보(미수정).
- 관찰을 통한 보행분석 2판 2장(p.9~18) 사진 확인 → 8단계 구간이 코드값과 같음(0, 0~12, 12~31, 31~50, 50~62, 62~75, 75~87, 87~100). 다만 책은 초기 닿기를 0%의 한 순간, 부하 반응기를 0~12%로 적어서 코드의 `ic 0~2 / lr 2~12`를 `ic 0~0 / lr 0~12`로 바로잡음(앞서 'Perry 2판'으로 표기했던 구간표의 출처는 이 책 쪽 표기가 맞음 — Perry 원서 수치는 미확인).
- 추가: 단계별 역할(표 2.4)·시작/끝 사건(p.12~13), 양다리 지지 10+한쪽 40+양다리 10 = 입각 60%(p.16~18), 속도에 따른 비율 변화(80m/분: 입각 62·유각 38 / 느리면 양다리 지지↑ / 달리기는 없음), 관찰 다리↔반대쪽 다리 대응(표 2.6), 말기 입각기(족관절 10° 배굴·고관절 20° 신전·골반 후방회전 ~5°)·말기 유각기(고관절 굴곡 ≤20°·무릎 ≤5°·골반 정방회전 ≤5°) 서술, 예전 용어(heel strike 등)↔8단계 표(표 2.1). 모두 눈 관찰 참고용이며 판정 기준으로 쓰지 않음.
- 용어 정리 후보 갱신: 이 책 한글 용어는 보폭=STEP(걸음 길이), 한걸음의 폭=stride(거리), 보행간격=step width. 앱의 '보폭 비율'(발목 간격/신장)은 이 책 용어와 일치하므로 이름 변경 불필요로 판단(결정은 대표님).
- 못 읽음: p.10 보행간격 평균치(5~13cm로 보이나 사진이 흐려 미확인, 미반영), p.18 '7개 요인'의 개별 항목 나열은 말기 유각 3·말기 입각 4와 맞춰 적었으나 책이 명시적으로 번호를 붙인 목록은 못 봄.
- 인간의 보행(Michaud) 제3장(p.87~123, 사진 19장) 확인 → 입각기 3구간(착지·중간기립·추진)과 그림 3.1 사건 %(HS 0, FFL 18, HL 42, TO 62, HS 100)·구간 비율(걷기 27/40/33, 달리기 0~20/20~45/마지막 55)·시간(입각 0.6초, 유각 0.4초=38%, 중간기립 ~0.24초, 추진 ~0.2초)·평균 분당 걸음수 ~115·한걸음 길이 ≈ 키 0.8배·착지 패턴 비율(뒤꿈치 75/중족 ~24/전족 1.4)·골반 회전 ~3°를 카드에 추가(판정 기준 아님).
- 기존 코드와 대조: 입각 62%는 `GAIT_STANCE_RANGE_WALK` 55~65%, 115걸음/분은 걷기 100~130 범위 안, `RANGES.stride`(보폭/신장 good 0.7~1.1×)는 책의 stride≈0.8×키와 모순 없음 → 값 수정 없음.
- 용어 주의: 이 번역서는 **stride를 '보폭'**이라 부름(휘틀·관찰 보행분석 번역서는 보폭=step). 앱 '보폭/신장'은 값 범위(0.7~1.1)상 stride 쪽 의미라 화면 문구에 'stride(같은 발 두 번 닿는 거리)' 설명을 붙이는 것이 안전. 이름 변경은 미결정.
- 못 읽음/미반영: p.87 본문의 중간기립 비율 표기(26~27% 같이 보임 — 그림 27→67%·p.105의 '40%'와 맞추어 27~67% 채택), p.93 전환속도 약 2m/초(글씨 작음), 94p 중족 착지 선수군 일부 %, p.104 요추·골반 각도 세부, 아킬레스건 하중 배수 등은 사진 해상도 부족으로 제외. 근육 요약(p.120~123: 대둔근·중둔근·장요근·햄스트링 등 기능)은 4·5번 화면 용도가 없어 미반영.
- 인간의 보행 p.124~135 추가 확인: 그림 3.50~3.52(시상·관상·수평면 관절 그래프, HS→FFL→HL→TO→HS)는 모양(방향·시기)만 카드에 정리(`GAIT_JOINT_PATTERN`). 눈금에서 읽은 각도는 추정이라 코드·판정에 넣지 않음. p.128 주석: 걸음이 빨라지면 착지 때 골반 내회전이 커져 한걸음 길이 증가.
- p.130~132 근육 활동(EMG) 그래프, p.133~134 달리기 경제성(장거리/단거리 선수 비교)은 4·5번 화면에서 쓸 곳이 없어 미반영. 단, 수직 이동(무게중심 상하 이동) 비교 수치(숙련 선수 약 6cm vs 약 10cm로 읽힘)는 누가 어느 쪽인지 사진으로 확정 못 해 제외 — 기존 `verticalOscillation` 기준은 그대로.
- 대표님이 보내신 선명한 p.10·p.18 확인: 보행간격(step width) 표준치 5~13cm(Whittle 2001, 진행방향 직각 측정)·서 있을 때 발 장축 각 7° 외회전 → 용어 설명에 반영. p.18 '7개 요인'은 말기 유각기 3(고관절 굴곡 ≤20°, 슬관절 ≤5°, 골반 정방회전 ≤5°) + 말기 입각기 4(족관절 10° 배굴, 발꿈치 떨어짐, 고관절 20° 신전, 골반 후방회전 ~5°)로 확정(앞서 '번호 목록 못 봄' 표기 정정).
- 코드 대조: `stepWidthWarnPct 10% / FlagPct 16%`(신장 대비) — 신장 170cm 기준 약 17cm / 27cm로 책 표준치 상한 13cm보다 넉넉한 보수적 시작값. 값 변경 없음(실측 쌓이면 조정이라는 기존 주석 유지).
- 인간의 보행 p.87·93·105 선명한 사진 확인: 전환 속도 '약 2m/초 부근에서 발생하는 경향'(사람마다 다름) 확정. p.87 본문은 실제로 '중간기립 … 26-27%'로 인쇄돼 있으나 같은 책 착지 27% + 추진 33%(합 100)·p.105 '중간기립 40%, 약 0.24초'와 모순 → 인쇄 오류로 보고 27~67%(40%) 채택. p.105 추가: 걸을 때 착지 기간 무릎 10~20° 굴곡, 달릴 때 중간기립은 보행주기의 25%.

### 2026-11-30 · Claude Code · 심폐 리포트 평균 속도·페이스·다음 목표 (feat/cardio-pace-recommend-1130)
- `cardioTest.js cardioPaceRecommendation`: 거리·시간에서 평균 속도(km/h)·페이스(분/km, 로잉·스키 /500m). 전력(maximal) 테스트만 다음 목표(거리 고정=시간 2% 단축, 시간 고정=거리 2% 증가, `NEXT_GOAL_PCT`).
- `CardioReportSheet` 에 "속도·페이스" 섹션(11·12번 공통, 같은 시트). 2% 는 대표값이며 근거 문헌 확인 못 함 → "참고"로 표기.
- 테스트 `cardio_recalc_1126.test.js` 3건 추가.

### 2026-11-26 · Claude Code · VBT 궤적·푸시업 카운터·쉬운 해석·촬영 위치 (fix/vbt-trail-pushup-1126)
- 궤적(`VbtMeasure.jsx`, `barbell.js pushTrailPoint`): 클린·스내치는 5초간 경로 유지, 손목 튐(랙·캐치) 프레임 건너뛰기+평활. 일반 종목은 기존 0.9초.
- 푸시업 카운터(`papsAutoCounter.js`): 고정 문턱(펴짐≥150/접힘≤100) → 극점 폭(22°) 방식, 두 팔 평균. 영상(6~7회)이 4회로 세어지던 것 대응. 깊이 상한 125°(기존 테스트 '120°는 안 센다'는 145°로 수정). 턱걸이·윗몸·사이드스텝은 그대로.
- VBT 쉬운 해석(`vbtPlainSummary.js`, `LiftingReportDashboard.jsx`): 결론/숫자의 뜻/잘한 점/부족한 점/다음에 할 일.
- 촬영 위치: 선택 없이 자동 인식(`cameraViewGuide.js detectView`: 측면/대각선/정면/후면, 5프레임 연속 일치). 화면 안내 문구에 '촬영 위치 …' 표시, 저장에 cameraView 포함(VBT·역도). 종목 선택 시 허브(`BarbellLiftingHub.jsx`)에서 권장 위치 팝업.
- 테스트 4069 통과·빌드 성공. 실기기·실영상 재검증은 못 함(영상은 프레임 육안 확인만).
### 2026-11-26 · Claude Code · ROM 측정 후 저장 팝업·횟수별 각도·종합 기준 (fix/rom-save-reps-1126)
- 라이브 측정 종료 시 `persistReport` 자동 호출 → 허브 공통 '저장하시겠습니까?' 팝업(`RomMeasure.jsx` finalizeReport). 센서 경로는 기존부터 자동.
- 촬영 중 횟수별 최고각을 0.6초마다 갱신(`liveRepsRef`) → 라이브 칩(`RomRepChips.jsx`)·영상 HUD 카드(`recordingOverlay.js` tone max=황금/min=분홍).
- 리포트(`RomReport.jsx`): 좌·우 횟수별 각도+평균+대표값, 종합 점수 기준(90/65/35)·정상범위·좌우차 기준 표시. 헬퍼 `romMovementGuide.js` repSummary/repCards/GRADE_RULES.
- PAPS 저장 팝업은 손대지 않음(저장 버튼 → 허브 팝업은 기존 동작). 테스트 4061 통과·빌드 성공. 실기기 확인 못 함.

### 2026-11-26 · Claude Code · ROM 선택 화면 움직임 중심 개편 + 발목 계산 수정 (feat/rom-movement-select-1126)
- 선택 화면: ①관절 ②움직임(탭 이름=움직임) ③측정 쪽 ④방식. 움직임별 설명 카드(무엇을 재나/촬영 방향/자세/단계/2~3회/참고 정상치) — `src/ai-measure/core/romMovementGuide.js`, `RomMeasure.jsx` 선택 화면.
- 팔꿈치·발목은 서서/앉아서가 계산 동일 → 탭 1개로 통합, 어깨 앉아서도 숨김. poseMode 키는 그대로(리포트 pairKey 호환).
- 버그 수정: 발목 카메라 각도가 정강이-발 사잇각(중립 90°) 그대로 기록되던 것 → 배측굴곡 = 90 − 사잇각 (`bodyMechanics.js` ANKLE). 테스트 `ankle_camera_dorsiflexion.test.js`.
- 추가 수정: 최대값 정상범위 필터가 하한(정상 min−40) 미만을 버려, 가동범위가 작은 회원(어깨 100° 등)은 결과가 null 이 되던 것 → 하한 제거(`_sanityRange`). 테스트 `rom_limited_range_kept.test.js`.
- 라이브 화면: 촬영 시작 전부터 각도 표시, 측정각(하늘색) vs 기준 정상각(초록) 비교 막대 `RomAngleBar.jsx`; 무릎·팔꿈치는 내각 대신 굽힘각으로 표시(`romDisplayAngle`). 반복 안내 3~5회.
- PAPS(`PapsTestMeasure.jsx`): 촬영 중 횟수를 화면 가운데 크게 표시 + 횟수 증가 시 `beepRep` 소리. 영상에 굽는 HUD는 기존 그대로.
- 한계: 반복 대표값(rep_median)은 반복 3회 이상일 때만 적용, 2회면 지속 피크 + 경고.
- 테스트 4052 통과·빌드 성공. 실기기 화면 확인은 못 함.

### 2026-11-26 · Claude Code · 심폐 기록 VO2max 재계산 (feat/cardio-vo2max-recalc-1126)
- `cardioTest.js recomputeCardioRecord(payload,{subject,allSessions})`: 저장된 1초 series 로 `computeCardioResult` 재실행 → 계산 필드만 patch 로 반환(series·RPE·메모·확인값 유지, `recalculatedAt` 기록).
- `CardioReportSheet` 에 `onRecalc` prop + `RecalcPanel`(성별·체중·나이 입력 → "다시 계산해서 저장"). VO2max 가 비고 체중/성별이 빠진 기록에만, 저장 후 리포트 열람(`Report.jsx` sessionViewer) 화면에서 표시. `aiStore.updateSession` 으로 같은 세션에 병합 저장.
- 한계: workEndSec 는 저장돼 있지 않아 `result.durationSec` 을 사용. 실기기 확인 못 함.
- 테스트 `cardio_recalc_1126.test.js` 3건, 전체 4047 통과·빌드 성공.

### 2026-11-26 · Claude Code · 회차비교 범위 축소 (fix/history-compare-scope-1126)
- PR #107 보정: 에어바이크 Åstrand 등 VO2max 를 내는 테스트에서 VO2max 없는 회차가 거리(m)로 바뀌어 한 그래프에 단위가 섞임 → **커브드 트레드밀(basis curved)만** 시간/거리로 비교, 나머지 심폐는 VO2max 만.
- 스프린트·한다리서기·스쿼트 이력 값 추출은 원복(각자 전용 리포트의 전/후 비교가 있어 그대로 유지).

### 2026-11-26 · Claude Code · 리포트 이력 회차비교 대체 지표 (fix/history-compare-cardio-1126)
- 원인: `Report.jsx extractSessionMetric` 이 심폐를 VO2max 로만 뽑아, VO2max 없는 커브드 트레드밀은 값이 null → "회차 비교는 2회차부터" 표시.
- 수정: 심폐는 VO2max → (거리목표) 기록 시간 → (시간목표) 이동 거리 → 평균 출력 순 대체. 시간은 낮을수록 좋음(`lowerBetter`, 변화 색상 반전). 스프린트(총 시간)·한다리서기(눈뜸 최고 유지)·스쿼트(FMS 점수)도 값 추출 추가. `reportService menuSummaries` 에 cardio·sprint 요약 줄 추가.
- 테스트: `ai_menu_grouping.test.js` 5건 추가. 전체 통과 + 빌드 성공. 실기기·배포 화면은 확인 못 함.

### 2026-11-25 · Claude Code · 리포트 이력 1RM 종목 분리 (fix/lifting-group-by-exercise-1125)
- 문제: 리포트 'AI 측정 이력'이 1RM을 종목 구분 없이 한 묶음(`lifting_onerm`)으로 묶어 스쿼트·데드리프트 회차·추이 그래프가 섞임.
- 확장(같은 PR): ROM(관절·자세)·보행(걷기/달리기·방향)·스프린트(종목)·심폐(장비·테스트)도 `measureSubtype.subtypeOf` 기준으로 그룹 분리(`rom:SHOULDER:STANDING` 형태, 제목에 세부 이름). 점프·보행 다지표 추세 그래프는 전체가 아니라 해당 묶음 회차만으로 계산(`Report.jsx`). 세부 정보 없는 과거 기록은 예전 키. 자세·신체정보·한다리서기·스쿼트는 세부 테스트가 없어 그대로.
- 수정: `reportService.menuGroupKey`가 `exerciseType`이 있으면 `lifting_onerm:squat`처럼 종목별 그룹 키, 제목은 '1RM · 스쿼트'. 종목 정보 없는 과거 기록은 예전 키 유지. VBT도 동일.
### 2026-11-25 · Claude Code · 배포 게이트 메모 (chore/deploy-release-1125)
- Cloudflare Production 배포는 "완료된 PR의 병합 커밋"만 허용한다(`Deploy to Cloudflare Pages`의 Require a merged pull request 단계). `main`에 직접 push한 `1efe1d6`·`e52e2e6`은 배포가 거부돼(실패) 화면에 반영되지 않았다. 이 PR 병합으로 두 커밋 내용이 함께 배포된다. 앞으로는 브랜치 → PR → 병합으로 올릴 것.

### 2026-11-25 · Claude Code · 모미 토큰 절감 (main)
- 원인: `MomiAutoNote`가 리포트를 열 때마다 자동으로 유료 호출했고, 빈 응답 버그 때문에 노트가 저장되지 않아 열 때마다 반복 호출 + 빈 응답 재시도 이중 과금.
- 조치: ①자동 호출 끔(`MOMI_AUTO_NOTE_ON_OPEN=false`, 버튼 '모미 노트 만들기'로만 생성, 저장 노트 재사용) ②`askMomi` 첫 답변 localStorage 캐시(60건·30일, `fresh:true`면 새로 호출, 패널 버튼은 '다시 분석') ③후속 질문(history 있음)은 `functions/api/momi.js`에서 Haiku(`MOMI_FOLLOWUP_MODEL`로 변경 가능) ④후속 질문 근거 데이터 압축은 '두 번째 질문부터 수치 소실' 이력이 있어 하지 않음.
- 음성 모미(`voice-command.js`)는 이미 Haiku·256토큰·캐싱·무료 분류 사용 중이라 변경 없음.
- 일일 상한은 Cloudflare 환경변수 `MOMI_DAILY_CLAUDE_CALL_LIMIT`(기본 100)·`MOMI_DAILY_CLAUDE_BUDGET_USD`(기본 1)로 조정(사용자 액션).

### 2026-11-25 · Claude Code · 리포트 사진 누움·썸네일·근육도·모미 빈 응답·사진 비교 (main)
- 사진 누움: `captureQuality.js grabThumb`이 카메라 회전 보정(localStorage `momi.cameraRotationDeg`)을 적용(한다리서기 등 시작/중간 썸네일).
- 자세 스켈레톤 시트·Before&After: `PostureMeasure.jsx`가 면별 작은 사진(`thumbUrl`, 240px)을 `report.viewThumbs`로 저장 → `PostureResultSheet`(photoMap)·`PostureReport`(GhostingViewer)가 저장 기록을 다시 열어도 사진 표시. 예전 기록은 viewThumbs가 없어 뼈대만 보임.
- 근육 해부도: `muscleAtlas.atlasByItem`으로 부위·자세(항목)별 묶음 표시, '근육 도감 열기' 버튼 제거(MuscleAtlas.jsx는 미사용으로 남김).
- 모미 빈 응답: `functions/api/momi.js` thinking 비활성(`thinking:{type:'disabled'}`, 400이면 옵션 빼고 재시도) + max_tokens 4096, 빈 응답(max_tokens) 시 8192로 재시도.
- 사진 비교: `capture.deviceKey`(브라우저·해상도 지문)를 저장 → 같은 기기면 `QuickResultSheet`가 직전 기록 사진과 자동 나란히 표시. `VideoCompareUpload`는 기본 접힘(영상은 클라우드 저장 안 하므로 자동 불러오기 불가, 썸네일로 대체).
- 테스트 3913 예상(신규 `report_photo_compare_1125.test.js`), 빌드 통과. 실기기 확인 못 함.

### 2026-11-24 · Claude Code · 측정 안의 세부 테스트별 개별 평가·종합 해설 (브랜치 feat/comprehensive-link-1124, #79 포함)
- 문제: 종합 분석·교차 참고·기간 종합이 측정 종류(kind/reportType)별 최신 1건만 써서, 같은 측정 안 세부 테스트(1RM 벤치·VBT 스내치, CMJ·SJ, 관절별 ROM, 스프린트 종목, 심폐 장비·테스트, 걷기/달리기·방향)가 사라지거나 값이 한 평균에 섞임.
- `core/measureSubtype.js`(단일 소스): `subtypeOf(kind, report)` → {key,label}, `latestPerSubtype`, `subtypeEntryKey`('kind|세부키').
- 적용: `momiService.loadLatestReportsByKind`(세부 테스트별 최신 1건씩), `buildCombinedAssessment`(세부 테스트마다 따로 평가, `combinedItems`), `buildCrossMeasureIntegration`(세부 테스트별 참고, 같은 종류의 다른 세부 테스트도 참고), `comprehensiveReport`(기간 통계를 세부 테스트별로, typeLabel에 세부 이름), `CombinedAssessmentPanel`(칩 라벨·"테스트별 평가"), `GaitAnalysisHub` 직전 비교(걷기/달리기·방향 일치).
- 개별 리포트 직전 비교는 이미 세부 테스트 기준이었음(바벨 mode+종목, 점프 subType·발, 스프린트 testKey, ROM 관절+자세, 심폐 장비+테스트). 보행만 보완.
- 테스트: 3815/3816(기존 `momi_voice.test.js:119`), 빌드 통과. 실데이터 확인 못 함.

### 2026-11-24 · Claude Code · 새 지표를 결과리포트 종합·종합 해설에 연결 (브랜치 feat/comprehensive-link-1124)
- 점검 결과 빠져 있던 곳: ①스프린트 수평 파워·역도 구간 분석이 요약 지표(`METRIC_DEFINITIONS`)·해설(GUIDE)에 없음 ②종합 해설(`buildProblemFocus`)에 점프 EUR·연속점프·영상 이륙속도, 스프린트 수평 파워, 역도 구간 분석, 심폐지구력 분기 없음 ③종합 분석 화면 불러오기(`loadLatestReportsByKind`)에 스프린트·심폐지구력이 없고 스프린트가 보행으로 섞일 수 있었음 ④기간 종합 유형 이름에 스프린트·심폐·한다리서기·스쿼트 없어 '신체 정보·기타'로 표시.
- 연결: 위 4곳 모두 수정. 등급 없는 참고값은 위험/주의로 올리지 않고 사실로만 옮김(신뢰 낮음은 normal 안내, 연속점프 60초 미달은 caution). 심폐지구력은 판정 없이 VO2max·회복만.
- ⚠ 스프린트 수평 파워 값(`report.horizontalPower`)을 만드는 코드는 PR #79에 있음 — #79 병합 전에는 이 브랜치의 스프린트 연결이 빈 값.
- 테스트: 기존 실패 `momi_voice.test.js:119` 외 신규 실패 없음. 실기기·실데이터 확인 못 함.
### 2026-11-24 · Claude Code · 5번 스프린트 수평 파워 + 신체정보(체중·키) 연동 확대 (브랜치 feat/sprint-horizontal-power-1124)
- 수평 파워(책 p.307, 체중×거리÷시간, kg·m/s): `sprintMetrics.js sprintHorizontalPower` — 직선 스프린트만, 0~5m·0~10m 누적 시간 기준. 라이브·업로드가 `report.horizontalPower`로 저장, `SprintReportDashboard`에 표시. 체중 없으면 안 보임. 체중×평균속도와 같은 값이라 새 정보는 아니고 회원 간 비교용. 영상 시간에는 책의 스톱워치 환산식 미적용. 7번 제자리멀리뛰기는 시간 개념이 없어 제외.
- 신체정보 연동: 회원 신체기록(body 탭)의 키·체중을 `resolveBodyMetrics`로 읽도록 확대 — 스프린트(라이브·업로드), 점프 실시간·업로드 키 게이트, 리프팅 업로드, VBT 키, 자세 키, 심폐지구력 체중. 이전에는 member.height/weight만 봐서 재입력을 요구함.
- 테스트: 3795/3796(실패 1개는 기존 `momi_voice.test.js:119`), 빌드 통과. 실기기 확인 못 함.

### 2026-11-24 · Claude Code · VBT 바 궤적선 + 스내치·클린&저크 구간/자세 각도 (브랜치 feat/vbt-trail-olylift-1124)
- 1) `VbtMeasure.jsx`: 측정 중 화면과 녹화 영상에 바 궤적 잔상(`drawFadingBarPath`) 표시, [✨ 궤적] 토글. 표시 전용 raw 궤적(`trailRef`)을 따로 둠 — 판정·속도 계산은 그대로.
- 3) `core/olyLiftAnalysis.js`(순수 함수): 스내치/클린은 출발→무릎 통과→최고속도→캐치, 클린&저크는 랙 정지로 클린/저크 분리. 시점별 무릎·고관절·몸통 기울기 각도(좌/우 중 인식 좋은 쪽, 2D). 판정하지 않고 참고값+신뢰도(정면 촬영·인식 낮음·저fps·구간 분리 실패 이유 표시). `components/report/OlyLiftSection.jsx`로 리포트 표시, `report.oly`로 저장(`BarbellLiftingHub.jsx` extra).
- 한계: 바 위치는 양 손목 중점 근사. 합성 데이터 테스트만 했고 **실제 영상 검증 안 함**(구간 기준값은 시작값). 업로드(고속영상) 모드(`LiftingUploadAnalysis`)에는 아직 미적용. 실기기 확인 못 함.
- 테스트: 3787/3788(실패 1개는 기존 `momi_voice.test.js:119`), 빌드 통과.

### 2026-11-24 · Claude Code · 8번 바벨 리프팅 1RM에 교재 RM 테스트 적용 (브랜치 feat/1rm-textbook-rm-test-1124)
- 교재(Haff & Dumke 실험 11.6·11.7) 반영: `strength.js`에 `rmTestPlan`(테스트 세트=1RM 87%, 준비 3세트=50/70/90%×6회, 3분 휴식)·`rmNextStep`(10회 이내 종료, 초과 시 2.5~5% 증량), 화면 `RmTestGuide`(접이식)·결과 아래 다음 행동 안내.
- 식 비교: 기존 Epley·Brzycki·Adams·Brown·Mayhew·O'Conner·Reynolds에 Berger·Cummings&Finn을 `refOnly`(참고·평균 제외)로 추가 → 저장되는 평균 1RM은 기존과 동일.
- 교재 인쇄 불일치: Brown 기록지 9.849(→본문 0.9849, 기존 코드 그대로), Cummings&Finn 본문엔 1.175 계수 없음·기록지엔 있음(기록지 사용), Berger 표기대로면 10회 미만에서 든 무게보다 작아 '제외'(원문 확인 못 함). 실기기 확인 못 함.

### 2026-11-23 · Claude Code · 11번 준비 화면 실내용/필드용 탭 분리 (브랜치 feat/cardio-indoor-field-tabs-1123)
- 준비 화면 맨 위에 [실내용|필드용] 탭. 실내용=장비 5종+테스트, 필드용=장비 선택 없이 필드 테스트만. 메뉴 번호는 그대로. 실기기 확인 못 함.

### 2026-11-23 · Claude Code · RPE 필드는 종료 직후 1번만 (브랜치 feat/rpe-field-end-only-1123)
- 필드 테스트(`field_*`)는 뛰는 중 입력이 불가해 3분 알림·버튼을 끄고 운동 끝 직후 1번만 받음(`rpeCheckpoints`가 빈 배열). 실내는 그대로 3분마다. 실기기 확인 못 함.

### 2026-11-23 · Claude Code · 11번 심폐지구력에 교재 필드 테스트 추가 (브랜치 feat/cardio-field-tests-1123)
- 새 장비 '트랙·평지(필드)'에 테스트 4개: 쿠퍼 1.5마일(남녀 식 + 표 8.2 백분위), 쿠퍼 12분(Cooper 1968 식), 록포트 1마일 걷기(18~29/30~79세 식, 종료 직후 심박 입력·밴드 자동), 브루스(모터 트레드밀, 총 시간 → VO2max, 단계 안내). `core/cardioTest.js`, `core/norms.js`(표 8.2), `menus/CardioTestMeasure.jsx`, `components/report/CardioReportSheet.jsx`.
- 추정값마다 오차 범위(SEE)·설명력(r²) 표시, 최대심박 Tanaka(208−0.7×나이) 값 병기 저장(기본 최대심박은 220−나이 그대로), 용어에 중단 기준 추가.
- ⚠ 교재 인쇄 오류 2곳 교정: ①12분 식 계수 0.0268 → Cooper 1968 (m−504.9)/44.73 유지 ②록포트 30~79세 체중 계수 0.1692 는 kg 기준(교재는 lbs로 표기) → kg에 곱함.
- 커브드는 기존 방침 그대로(평지 표 비교 안 함). `cardio_curved_1117` 테스트는 평지(fieldRank)만 예외로 허용하도록 범위 조정.
- 대표님 결정(2026-11-23): 기본 최대심박을 208−0.7×나이로 변경(`heartRateBle.js maxHeartRateFromAge`, 15번 초시계 구간에도 적용). 실제 기록 최고 심박은 실내(장비)·필드를 나눠 모음(`cardioTest.js cardioContext`, `personalMaxHr({context})`). 40세는 180으로 같고 나이가 어릴수록 높아짐(20세 194).
- 테스트: 3719/3720 통과, 실패 1개는 기존 `momi_voice.test.js:119`. 빌드 통과. 실기기 확인 못 함. 브루스 경사(%) 값은 교재 그림이 불명확해 화면에 넣지 않음.

- 추가(같은 브랜치): 결과리포트 비교를 실내/필드·장비·테스트 묶음별로 분리(`cardioGroupKey`/`cardioGroupHistory`, CardioReportSheet 추이 표·"가장 처음 기록 대비", Report.jsx 같은 묶음 이전기록, 이력 제목에 실내/필드 표기). 다른 묶음끼리는 비교하지 않음.
- 추가: RPE(Borg 6~20) 기록 — 운동 중 3분마다 + 운동 끝 직후(피크) 버튼 입력(`RpePanel`), `record.rpe`에 저장, 리포트에 표시. **저장 전용, VO2max 계산 미사용.** 피크 17 미만이면 "최대 노력 아닐 수 있음" 안내. 실기기 확인 못 함. 기존 실패 `momi_voice.test.js:119` 외 신규 실패 없음.

### 2026-11-23 · Claude Code · AI분석 현장 점검 7건 중 6건 수정 (브랜치 fix/ai-measure-1123, 미푸시)
- 2번(점프): 6번 탭 칩에서 수평(SBJ·한발멀리뛰기) 제거 → `jumpTypes.js` `VERTICAL_JUMP_SUBTYPES`, `AiMeasureHub.jsx`에서 'jump' 탭에 `allowedSubTypes` 전달. 수평은 7번 탭 전용.
- 3번(RUN 녹화): `GaitRunningAnalysis.jsx` 자동 종료 15초 → 60초(`GAIT_MAX_RECORD_SEC`), 진행바 연동.
- 1번(벤치 카운팅): 원인 = 렙 카운팅이 `fullBody`(머리+발목 보임)일 때만 쌓였는데 누운 벤치에선 발목이 안 보임. `framingGuide.js` `assessFraming({upperOnly})` 추가, `OneRMEstimate.jsx`(lift==='bench')·`VbtMeasure.jsx`(bench_press)에서 어깨+손목 기준 사용. 카메라 안내 문구도 수정(옆 90°, 바 높이, 수평, 2~3m).
- 5번(사진): `captureQuality.js` 트래커가 2초마다 240px JPEG 썸네일을 모아 저장 시 `snapshots`(시작·중간 2장)로 리포트에 포함, `QuickResultSheet`에 표시. 영상은 로컬 보관 원칙 그대로. 업로드(고속영상) 모드는 카메라 프레임이 없어 해당 없음.
- 6번(전후 비교): 심폐지구력 일반 테스트에 `cardioChangeSummary`(직전 같은 장비·테스트 대비) + `ChangeSummaryPanel`. 저장 직후 자기 자신이 직전으로 뽑히지 않게 시각으로 거름.
- 4번(RUN 분석): `core/runMechanics.js`(접지·체공 시간, 오버스트라이드·팔 스윙은 측면 전용, 쉬운 말 피드백) + `menus/RunMechanicsCard.jsx`, 라이브·업로드 모두 `metrics.runMechanics` 저장. 기준값은 현장 보정용 시작값. 합성 데이터 테스트만 했고 **실제 영상 검증은 안 함**(접지 시간은 프레임 간격만큼 오차).
- 7번(한발 들기 위험/점수 불일치): 원인 미확정 — 직후 화면과 결과가 같은 판정 함수를 씀. 대표님이 직후·결과 캡처를 주시면 이어서.
- 테스트: 전체 통과, 실패 1개는 기존 `momi_voice.test.js:119`. 빌드 통과. 실기기(갤럭시 S23) 확인 못 함.

### 2026-11-16 · Claude Code · 금~일 측정 작업(33개 파일) main 반영
- 다른 채팅에서 만든 변경(zip, 기준 277fa29)을 최신 main(고니오메타 수정 포함) 위에 3방향 병합. 겹친 파일은 `RomMeasure.jsx` 하나, 충돌 없음(고니오메타 글자색 보정 유지).
- 내용: 자세체형 결과지(`PostureResultSheet`·근육 해부도), 측정별 간단 결과지(`QuickResultSheet`), 결과리포트 공통 UI 정리, 측정 준비 신호등(`CaptureReadinessBar`·`captureQuality.js`), 촬영 기준 안내(`CaptureGuideStrip`), 저장 전 품질 등급, 계산 안 된 항목 이유 표시, 자세·ROM 정밀 모델(CPU면 full로 하향), `usePoseEngine` 인식률 집계.
- 테스트 3487/3488(실패 1개는 기존 `momi_voice.test.js:119`), 빌드 통과.
- 미확인: 갤럭시 S23 실기기(신호등 위치, 정밀 모델 속도, 품질 등급 표시).

### 2026-11-14 · Claude Code · 고니오메타 화면이 안 뜨던 오류 수정 + 원형 다이얼
- 원인: `RomSensorGoniometer.jsx`에서 `autoMode`를 선언보다 앞줄의 `useEffect(..., [autoMode])`에서 읽어, ROM(3번) → 고니오메타를 누르는 즉시 렌더 예외("Cannot access 'autoMode' before initialization")로 화면이 죽었다. 기존 테스트는 소스 문자열만 검사해 못 잡았다.
- 수정: 해당 `useEffect`를 `autoMode`·`autoModeRef` 선언 뒤로 이동. 측정 화면을 큰 원형 다이얼로 변경(다이얼을 눌러 0점 잡기 / 측정완료, 바깥 초록 링 = 자동 확정 진행). 센서 계산·0점·자동 확정·저장 흐름은 그대로. 밝은 화면에서 안 보이던 글자색 보정(`RomMeasure.jsx` 측정 방식 버튼의 '영상 업로드'·'고니오메타' 제목 포함).
- 테스트: `goniometer_render.test.jsx` 추가(화면을 실제로 그려 예외 없음 확인). 전체 3443/3444 — 실패 1개는 `momi_voice.test.js:119`로 이번 변경과 무관한 기존 실패. 빌드 통과. 폰 크기 브라우저에서 가짜 센서 신호로 0점→이동→자동 확정→움직임 기록 화면까지 확인.
- 미확인: 실제 폰 센서(안드로이드·아이폰)에서의 동작.

### 2026-11-13 · Claude Code · AI분석 홈: 15개 측정을 비슷한 것끼리 묶음 + 번호 재정렬
- `registry.js`에 `MEASURE_GROUPS`·메뉴별 `group`·`groupMeasureMenus()` 추가, `AiMeasureHub.jsx` 홈 그리드를 묶음 제목+카드로 표시. 대표님 요청으로 번호(no)도 묶음 순서대로 다시 매김(id·음성 명령·추천 로직은 이름/ID 기준이라 그대로).
- 새 번호: 1 신체정보 · 2 자세·체형 · 3 ROM / 4 보행·러닝(트레드밀) · 5 보행&스프린터(필드) / 6 점프&RSI · 7 제자리멀리뛰기 / 8 바벨 · 9 한다리서기 · 10 오버헤드 딥 스쿼트 / 11 심폐지구력 / 12 전·후 비교 · 13 영상 확인 · 14 일반 녹화 · 15 초시계. (예전: 스프린터 7→5, 점프 5→6, 제자리멀리뛰기 6→7, 심폐지구력 15→11, 전후비교 11→12, 영상확인 12→13, 녹화 13→14, 초시계 14→15)
- 주의: 이 파일의 이전 작업 로그에 적힌 '14번 초시계', '15번 심폐지구력' 등은 옛 번호다. 저장된 측정 기록은 번호가 아니라 메뉴 id/제목으로 저장돼 영향 없음.
- 테스트: `measure_menu_groups.test.js` 추가, 번호 순서를 가정한 기존 테스트 4개(`ai_measure_2607b`, `overlay_compare_registry`, `cardio_test`, `broadjump_tab`) 기대값 갱신. 미확인: 실제 화면(폰·태블릿).

### 2026-11-13 · Claude Code · 15번 결과 리포트 저장 + A4 JPG 저장·전송 + 저장 확인 팝업
- 원인: 15번(심폐지구력)은 측정 이력(`ai`)에만 저장되고 전용 결과 리포트·통합 리포트 연결이 없었다(`inferReportType`이 'general' → 미러링 제외, 리포트 화면은 일반 카드).
- 15번: `unifiedReport.js`에 `cardio` 유형 추가(통합 리포트 미러링·핵심 지표·제목), `src/components/report/CardioReportSheet.jsx`(A4 한 장, 심박·와트 그래프) 신설 → 저장 직후 `CardioTestMeasure.jsx`와 `Report.jsx` 세션 상세에서 같은 화면. 회차 비교 지표(`extractSessionMetric`)·유형 배지 추가.
- A4 JPG 저장·전송: `reportShare.js` `captureNodeToA4Files`(정확한 A4 비율, 짧으면 채움·6%까지 줄임·길면 여러 장)로 리포트 저장/공유가 같은 이미지를 쓴다. 프린트 버튼은 두지 않는다(대표님 판단: 저장한 JPG를 그대로 출력). 기존 `measure_fixes_batch.test.js` 기대 함수명 변경.
- 저장 확인 팝업: `AiMeasureHub.jsx` handleSave 앞에서 '저장하시겠습니까?'(거절 시 저장 안 하고 오류로 반환). 신체정보(1번)는 `onConfirmSave`로 저장 전에 한 번만 묻는다.
- 테스트: `cardio_test.test.js` 분류 기대값을 'cardio'로 변경, `measure_save_print_cardio.test.js` 추가. 전체 통과, 빌드·린트 통과.
- 미확인: 실기기 저장 왕복·팝업 표시(이 저장소 테스트 환경엔 DOM이 없어 소스·렌더 문자열 수준만 확인).

### 2026-11-11 · Claude Code · 트레이너 본인 기록 1단계(신체정보·체력측정·분석·비교)
- 요청: 등록된 트레이너도 CMS의 건강정보·체력측정·영양 기록을 본인용으로 사용. 대표님 결정: 열람은 본인 + 대표, 순서는 측정·건강정보 먼저(영양은 영양앱 연결 완료 후).
- 방식: members 문서를 만들지 않고 대상 ID `trself_<트레이너ID>`로 기존 컬렉션(body/ai/gait·posture·rom_reports/users.reports)에 저장(`src/utils/trainerSelf.js`). 회원 수·매출·대시보드·Notion 집계 스크립트는 members 기준이라 섞이지 않는다. firestore.rules 변경 없음.
- 화면: 메뉴 '내 기록'(`/my-records`, `src/pages/MyRecords.jsx`, 트레이너·관리자만) → 회원 상세(MemberDetail)의 신체정보·측정이력 탭만 재사용(`isTrainerSelf` 분기 3곳). 측정 허브·리포트의 대상 선택에 "이름 (트레이너)" 추가. 트레이너 관리 폼에 성별(선택) 추가 — 생년월일·성별은 trainers 문서에서 읽는다(규칙상 관리자만 수정).
- 한계: 열람 범위는 화면 단 구분(규칙은 기존 측정 기록처럼 로그인 사용자 공통). 영양 기록 탭은 미포함(`functions/api/nutrition-link.js`가 members 문서를 확인하므로 2단계에서 서버 함수 확장 필요). 모미 음성 명령의 이름 검색에는 트레이너 대상이 없다.
- 테스트·빌드 통과(3328 → 3341, 신규 trainer_self_records.test.js 13개). 모의 로그인·모의 데이터로 트레이너/대표/직원별 화면 확인. ⚠️ 실서버 계정으로 측정 저장 → 내 기록 표시는 확인 못 함.

### 2026-11-11 · Claude Code · 심박 기록 저장(개인 모드) + 측정 이력 표시
- 추가: 14번 심박 패널 개인 모드에 `● 기록 시작 → ■ 기록 종료 → [회원 기록에 저장]`. 종료 시 평균·최고·최저·시간·구간별 시간을 요약(`heartRateBle.js` `summarizeHeartRateSamples`/`buildHeartRateRecord`)하고, 트레이너가 결과를 본 뒤 저장을 눌러야 저장된다.
- 저장 경로: 기존 `onSave` → `AiMeasureHub.handleSave` → `aiStore.addSession`(ai 컬렉션, `menu:'timer'`, `data.kind:'heart_rate'`). 허브에는 `isHeartRate` 분기 3줄만 추가(alert 없이 세션 반환, 실패는 throw). 초 단위 원본은 저장 안 함 — 5초 이상 간격 평균 최대 360개(`bpmSeries`)만.
- 이력: `measureHistoryService.js`가 `data.kind==='heart_rate'` 세션을 '심박 측정'으로 묶고 평균·최고·시간 칩 표시(판정·신뢰도 없음). `inferReportType`은 general 그대로라 통합 리포트 미러링은 안 탄다.
- 트레이너: `/ai` 라우트와 firestore.rules `ai` 쓰기가 원래 trainer 허용이라 권한 변경 없음. 회원 목록은 기존대로 담당 회원만.
- 제한: 회원 미선택(단순 측정)은 결과만 보여주고 저장 안 함. 10초 미만 기록 저장 불가. 그룹 모드 기록 저장은 미구현(밴드별 회원 지정 필요).
- 실기기: 가슴 밴드 연결·그룹 4개 동시 연결은 대표님 확인(2026-11-11, 5번째는 기기 한도 추정으로 미연결).
- 테스트·빌드 통과(3328 → 3343). 가짜 밴드(모의 블루투스)로 기록·저장·실패 후 재저장·단순 측정·그룹 화면 동작 확인. ⚠️ 실제 밴드로 기록 저장 → 회원 측정 이력 표시는 확인 못 함.

### 2026-11-11 · Claude Code · 측정 14번(초시계·메트로놈)에 실시간 심박 패널
- 추가: `src/ai-measure/core/heartRateBle.js`(블루투스 표준 심박 0x180D 연결·해석), `src/ai-measure/menus/HeartRatePanel.jsx`(화면), `TimerTool.jsx`에는 import 1줄 + 패널 1줄 + `member` prop만.
- 동작: 개인(1명)/그룹(최대 5명), 밴드 이름표·나이(이 기기 localStorage), 5단계 강도 색, 자동 재연결, 배터리 20% 이하 경고. 허브에서 회원을 고르면 개인 모드에서 생년월일로 나이 자동 적용, 회원 없이도 단순 측정.
- 위치: 대표님 요청으로 탭 줄 위 → 도구(초시계 등) 아래로 이동(`TimerTool.jsx` 맨 끝).
- 보완: 대표님 실기기에서 4개 연결 후 다음 밴드가 "찾는 중…"에서 멈춤 → 연결 단계에 12초 제한(`withTimeout`) 추가, 실패 시 반쯤 열린 연결 해제 + 안내 문구. 멈춘 원인(기기 동시 연결 한도 추정)은 확인 못 함.
- 저장 없음: 심박 값은 Firestore·로컬 어디에도 저장하지 않는다. 회원 기록 저장 연동은 동의 절차와 함께 추후.
- 제약: 안드로이드/윈도우 크롬 전용(아이폰·아이패드 미지원), 밴드마다 첫 연결은 화면에서 직접 선택.
- 테스트·빌드 통과(기준 3310 → 3325, 신규 heart_rate_ble.test.js 15개). 실기기: 안드로이드 폰 크롬 미리보기에서 HW702A 손목 밴드 개인 모드 표시 확인(2026-11-11). ⚠️ 키오스크 PC 그룹 5개 동시 연결, 가슴 밴드는 확인 못 함.

### 2026-11-06 · Claude Code · 대시보드 활성회원 오류 수정 + 1주·1달 보기
- 원인: `scripts/dashboard-snapshot/sync.mjs`가 `members.isActive`(가입 시 true, 이후 안 바뀜)를 세어 만료·횟수마감 회원까지 활성으로 집계.
- 수정: CMS 회원 목록과 같은 기준(`memberStatus.mjs`, dates.js/memberList.js 인라인 복사본)으로 집계. 전체/만료/횟수마감 수도 스냅샷에 추가.
- 추가: `dashboardDaily/{날짜}` 일 요약 컬렉션(매 실행 덮어쓰기 + 빠진 31일 백필), `Dashboard.jsx` 오늘/1주/1달 탭, `src/utils/dashboardRollup.js`.
- 읽기 절감: 수집은 KST 07시 이후만, 화면 새로고침 10분 + 숨김 탭 제외, 1주·1달은 탭 열 때만 일 요약 읽기.
- ⚠️ 배포 후 수동 작업: Firebase 콘솔에서 firestore.rules 게시(dashboardDaily 읽기 권한), Actions에서 'Dashboard Snapshot Sync' 수동 실행 1회(백필).
- 테스트·빌드 통과(신규 dashboard_week_month.test.js). 실서버 데이터 확인 못 함.

### 2026-11-05 · Claude Code · 1RM 녹화 후 결과·영상 저장 안 됨 수정
- 원인: `OneRMEstimate.jsx` 카운트 정지 시 `result`가 만들어지지 않고(별도 '계산' 버튼 필요), 카메라 화면에 저장 버튼도 없어 카메라를 닫으면 데이터·영상이 그냥 사라짐.
- 수정: 정지(수동/60초 자동) 시 `autoCalc`로 1RM 자동 계산, 정지 시 반복 인식되면 바로 기록확인(영상 포함)→리포트로 자동 이동, 미인식이면 카메라 안 결과 카드+저장 버튼, 저장 시 녹화 Blob 확정(`recorderDoneRef`)까지 대기해 영상 누락 방지.
- 테스트 3300/3300(신규 `onerm_autocalc_save.test.js` 3개), 빌드 통과. 실기기 검증 못 함.

### 2026-10-19 · Claude Code · 스프린트 개편 + 자세 mm·% 병행
- 대표 종목 3개: 10m 스프린트 / 5m 왕복 / 10m 왕복(`core/sprintTests.js`). 촬영 기본값은 가로(lateral), 콘 2개 = 화면 가로 길이.
- 10m 파생 지표(`core/sprintMetrics.js`): 미터별 구간, 0.2초 평균 최고속도, 최대 가속, 0~5/5~10m, 속도 유지율(마지막 2m), 왕복 구간 시간.
- 출발 반응: 등급 기준 삭제(프레임 ~33ms·인식 지연·소리 지연 포함). 값만 표시, 같은 조건 회차 비교만. 주제후보·주의 문구에서도 제외.
- 라이브 자동 종료: 왕복은 '회전 후 출발선 복귀'로 판정(기존 편도×2 기준은 도달 불가). 실기기 검증 못 함.
- 자세: 코~발목 길이를 키 전체로 보던 오류 수정(코 0.88H, 어깨 0.78H; Drillis&Contini 평균 비례). mm와 키 대비 % 병행(`*Pct` 필드, 키 없어도 % 표시). 기존 저장 mm 기록은 그대로 호환(재계산 안 함).
- 미해결: 자세 판정 임계값(mm) 출처 미검증, `unifiedReport.js` peakVelocity 키 중복(이전부터 존재, strength 라벨이 sprint 라벨로 덮임).
- 테스트 3255/3255, 빌드 통과.

### 2026-10-19 · Claude Code · 출처 재확인 결과
- 확인됨: 걷기↔달리기 전환 케이던스 성인 약 140 spm(Diedrich&Warren 142.8, Hansen 141.6; 전환 연구 인용) → 140 구분 근거 확보.
- 확인됨(2차 자료): Contini 비례 눈 0.936H·어깨 0.819H·발목 0.043~0.048H. 코끝 0.90H는 내 추정 → 코~발목 0.86H, 어깨~발목 0.77H로 수정(기존 0.88/0.78).
- 근거 약함 확인: 좌우 비대칭 10~15% 컷오프는 문헌에서 '근거 부족'으로 평가(리뷰: 18편 중 15편이 사용, 근거 미비) → ROM 기준 '참고'로 유지. 거북목 CVA 컷오프도 연구마다 최대 약 10° 차이.
- MediaPipe 한계: 측면 머리 각도 편향 약 21°(파킨슨 40명, Kinect 대비), 엉덩이 폭 5~7cm 차이 → 거북목 mm는 특히 오차 큼. 어깨·골반 수평각 MAE 약 2°.
- 미확인: 자세 mm 임계값 전부, 상하움직임 범위(걷기/달리기 %), ROM 컷오프. 화면에 '참고 기준' 문구 추가.
- 회차 비교 원칙: 같은 거리·같은 자세·같은 기기, 자세는 % 기준.

### 2026-10-19 · Claude Code · 근거 2차 조사(일반인 기준)
- 뒷받침됨: 달리기 케이던스·상하움직임 — Garmin 러너 백분위(cm): 상하움직임 6.4~11.5cm(상위 95%~하위 5%), 케이던스 153~183. 앱 달리기 범위(케이던스 160~180, 상하 4.5~7.5% ≈ 6~10cm)와 일치. 단 기기 제조사 자료(비동료심사)이고 골반 위치 기준이라 참고 수준.
- 부분 근거: ROM 좌우차 — 건강인 105명 좌우 평균차 -0.3~+0.4°(Acta Orthop, 유의차 없음) → 큰 차이는 드묾. 개인 컷오프(8/15%)는 여전히 근거 없음. 비대칭 컷오프 리뷰도 '표본 기반 개별 기준' 권고.
- 부분 근거: 거북목 — 무증상 CVA 48.6±2.0°, 정상 55±3.3°(측정법 다름). 앱은 귀-어깨 수평거리(mm)라 직접 비교 불가.
- 부분 근거: 다리길이 차이는 일반인 대부분에 존재(59%가 5mm 이상, 출처 미표기 2차 자료) → 골반 높이차 소량은 정상 범위.
- 확인 못 함(접속 차단·본문 미열람): 어깨·골반 높이차 mm 정상 분포(독일 래스터스테레오 n=800 표 미열람), 걷기 상하움직임 cm, 입각기 비율 수치.
- 결론: 자세 mm 컷오프·ROM 컷오프는 문헌 근거 불충분. 근거를 '만들' 수는 없음 → 센터 측정 데이터로 백분위 기준 산출(제안, 승인 필요).

### 2026-10-20 · Claude Code · 서적 2차(Kendall·교정운동·정형도수 진단학)
- Kendall '자세와 통증치료에 있어서 근육의 기능과 검사'(OCR 텍스트): 플럼라인 편위는 cm·각도가 아니라 경미/보통/심각으로 기술, 정밀 측정은 무모하다고 명시 → 어깨·거북목·플럼 mm는 문헌 컷오프 자체가 없음(참고 기준 유지가 정직).
- 골반: Kendall은 증상 환자에서 3~5mm 보조 굽 사용, Magee는 정상 1~1.3cm → 출처 간 불일치. 카메라 오차 감안해 13/20mm 유지(선별용).
- Janda 근육 불균형: 이미지 PDF(텍스트 없음) → OCR 필요, 미열람. 부정렬증후군.pdf: 파일명 인코딩 문제로 열지 못함. 교정운동 솔루션·정형도수치료 진단학: 자세 mm 기준 없음.

### 2026-10-20 · Claude Code · 서적 근거 반영(D:\교육&공부 서적)
- 열람: Magee 'Orthopedic Physical Assessment'(영문), 근골격계 물리치료 진단 및 평가(OCR), NASM 교정운동 외. 텍스트 추출 후 검색.
- 확인(Magee Ch.14): 걷기 입각기 60~65%, 유각기 35~40% → 입각기 범위 근거 확보.
- 확인(Magee Ch.10): 줄자로 잰 다리 길이 차이 1~1.3cm는 정상 → 골반 높이차 주의 8mm→13mm, 위험 15→20mm(위험값은 근거 없는 보수 값). 성별 +1mm는 기존 설계 유지(근거 없음).
- 서적에 수치 없음(정성 기술만): 어깨 높이차(우세측 어깨가 약간 낮은 것은 정상), 거북목 거리, 플럼라인 편차(이상적 중력선 개념만). 해당 mm 컷오프는 여전히 미검증 → 센터 데이터 백분위 기준 제안 유지.
- 테스트 3255/3255.

### 2026-10-19 걷기/달리기 분리 · 착지 무릎 기준 · 무효 측정 저장 차단 (Claude Code)
- 걷기/달리기: 케이던스 140 기준으로 구분(`core/gaitMode.js`). 걷기 100~130(경고 85~140), 달리기 160~180(경고 150~190). 입각기 55~65%는 걷기 전용, 달리기는 판정 없음. 적용: unifiedReport, GaitReportDashboard, crossMeasureContext, measureCompareService(걷기↔달리기 케이던스 비교 제외, 입각기는 방향 판정 없음), measure-topics(cadenceWalk/cadenceRun/stanceWalk 분리)
- 근거: 대표님 GAIT 발표자료(보행 4~5km/h, 한 걸음 72cm → 약 93~116 spm), CADENCE-adults(100/130 spm), 러닝 서적(트랙 선수 입각기 약 26.6%)
- 점프 착지 무릎 각도: 검증된 정상범위가 없어(Krosshaug 2016, 개인 선별 AUC 0.6) 등급·점수·변화방향 판정에서 제외, 값만 표시
- 저장 차단: 보행 `metrics.valid !== true`, 스프린트 반응시간 50ms 미만/2초 초과는 저장하지 않음(`core/saveGuards.js`, AiMeasureHub). 기존 저장 데이터는 지우지 않음
- 케이던스: 영상 전체 길이가 아니라 '첫 스텝~마지막 스텝' 구간으로 계산((스텝수-1)/간격). 서 있는 앞뒤 구간 영향 제거
- 입각기: 프레임이 없으면 60%로 채우지 않고 null, 40~70% 강제 클램프 제거. ⚠️ 입각기 값 자체가 '발 위치 절대값이 줄어드는 프레임 비율'이라는 근사치임(실제 접지 검출 아님) — 정밀도 개선은 별도 과제
- ROM 좌우 비대칭: `core/romThresholds.js` 한 곳으로 통일(8% 이하 양호, 15% 이하 주의, 초과 위험 — romClinical 기존 기준). 검증된 절단값은 확인 못 함(참고 기준). 도(°) 단위 leftRightDiffDeg 경로는 % 지표에서 제외
- 착지 대칭: 힘이 아니라 두 발 착지 위치 차이를 10%=0점으로 환산한 자체 점수라 문헌(힘 기준 10~15%)과 비교 불가 → 판정·점수·주의 문구에서 제외, 값만 표시
- 측정 인식률: 처음 또렷하게 인식된 프레임부터 집계(준비 구간은 setupFrames로만 기록)
- 보행 수직 진폭: 걷기(양호 2.5~5.0%) / 달리기(4.5~7.5%) 분리(`gaitMode.js`), 단위는 어깨~발목 길이 대비 %, 5~95 백분위 범위 사용. 수직 진폭·보폭 비율·무릎 대칭은 계산 못 하면 0이 아니라 null. 근거: 대표님 보행 발표자료(걷기 약 5cm), 러닝 코칭 가이드(6~9cm) — 임상 절단값 아님
- 점프 높이·RSI·SBJ 거리: 연령/성별/측정방식 규준을 확인하지 못해 등급·점수에서 제외(값과 회차 변화만). 참고: 드롭점프 RSI 구간표는 집단별로 달라 실무 경험 기준이며 동료검토 규준 아님
- 스프린트 반응시간: 기준(220ms/300ms)은 유지하되 30fps 영상 해상도 약 33ms + 움직임 감지 지연이 들어가는 한계가 있음(미해결, 정밀도 개선 필요)
- 기존 실패 11개 해결: ① 점프 허브 저장 실패 시에도 report로 넘어가고 회차가 지워지던 실제 버그 수정(JumpAnalysisHub persist/confirmRecord/finishTrials) ② 낡은 테스트 갱신 — 저장실패 회귀 4개(정규식이 무관한 catch를 집던 것), 세로 고정 1개(가로 전용 메뉴 예외로 조건부 호출), ROM 관절 선택 2개(09-10에 설정화면으로 옮긴 설계), 회원 양도 import 1개
- 테스트: 3246 통과 / 0 실패, 빌드 통과. `.github/test-baseline.json` 갱신

최신 항목이 위. 형식을 그대로 복사해서 쓴다.
### 2026-10-19 · Claude Code · 정확성 점검: 무효 측정 제외 + 미해결 정확성 이슈 목록
- 수정: 보행 리포트는 유효 여부를 `metrics.valid`에 담는데(최상위 `valid` 없음) 집계·비교가 최상위만 봐서 무효 보행 측정이 섞일 수 있었음 → 주제후보 집계, 회차 비교·상담 전 요약, 데이터 충족도에서 `metrics.valid===false` 제외(이력 목록에는 그대로 표시).
- 미해결(측정 엔진·기준 — 트레이너 확인 필요, 코드 임의 변경 안 함):
  1. 보행 케이던스 `gaitBiomechanics.js` summary(): 걸음 수 ÷ (마지막 프레임 시각 − 첫 프레임 시각). 영상 앞뒤의 멈춘 구간이 포함되면 값이 낮게 나옴. 기준 160~180은 달리기 기준인데 걷기에도 동일 적용(데이터에 걷기/달리기 구분 없음) → 중앙값 116.5.
  2. 보행 입각기 `stancePct`: 프레임이 없으면 60(정상값)으로 채우고 40~70으로 잘라 저장 → 값이 '정상'으로 보일 수 있음(유효 측정 판정과 함께 봐야 함).
  3. 보행·스프린트는 수동 저장 시 무효 측정도 저장될 수 있음(점프는 차단). 스프린트는 `valid` 개념 자체가 없어 반응 시간 6.5초 같은 값이 저장됨.
  4. 점프 착지 무릎각(착지 중 최소 무릎각)과 기준 110~150, 착지 대칭(발 위치 차이 10% → 0점)과 기준 85~100, 반응 점프 지수 기준 2~10은 센터 회원 데이터(중앙값 75°/18.5/0.69)와 크게 어긋남. 개별 회원 리포트도 같은 기준이라 영향 있음.
  5. ROM 좌우 비대칭: `RomReport.jsx`는 15% 이상을 주의, `unifiedReport.js` 기준은 10% 초과 주의 → 판정 불일치. 지표 경로에 `leftRightDiffDeg`(단위 도)가 % 지표로 섞여 있음.
  6. 측정 인식률은 메뉴를 연 뒤 카메라가 돈 전체 구간(준비 자세 포함) 기준.
- 검증: 테스트 38건 통과(관련 4개 파일).
### 2026-10-19 · Claude Code · 주제후보 2차 시험 실행 결과 분석 + 기준 재확인 표시
- 2차 시험 실행 중앙값 vs 권장범위: 점프 착지 무릎각 75°(범위 110~150, 코드상 착지 중 최소 무릎각이라 깊게 굽히면 작게 나옴), 착지 대칭 18.5(범위 85~100, 10% 차이면 0점인 엄격한 척도), 반응 점프 지수 0.69(2~10), 바벨 속도 저하 34.7%(0~15), 보행 케이던스 116.5(160~180 — 달리기 기준을 걷기에도 적용, 데이터에 걷기/달리기 구분 필드 없음), 스프린트 반응 6530ms(1명, 불가능한 값=테스트·오류 추정).
- 중요: 개별 점프 리포트(`JumpReportDashboard.jsx` RANGE)와 보행 리포트(`GaitReportDashboard.jsx` RANGES)가 같은 범위를 쓴다 → 회원 개별 리포트에서도 같은 항목이 대부분 '범위 밖'으로 나올 수 있음. 기준 자체는 트레이너 판단 사항이라 코드에서 임의로 바꾸지 않음.
- 한 일: (1) 반응 시간 50~2000ms 밖은 측정 오류로 보고 집계 제외 (2) 3명 이상 중 90% 이상이 범위 밖이면 `needsReview`로 표시, Notion에는 쓰지 않고 로그에만 남김.
- 검증: 테스트 11건 통과.
### 2026-10-19 · Claude Code · 주제후보 시험 실행 결과 반영(점검용 로그)
- 시험 실행 #1(수동, write 꺼짐) 결과: 회원 159명, 읽은 문서 361건(ai 121/gait 69/posture 1/rom 11), 측정 기록 있는 활성 회원 37명, 후보 19개. 읽기량은 하루 무료 한도의 약 0.7% 수준.
- 의심점: 점프 착지 무릎 각도·좌우 착지 대칭(10/10), 반응 점프 지수(7/7), 바벨 속도 저하(5/5)가 100% 범위 밖 → 실제 현상이 아니라 기준범위·단위 불일치일 가능성. Notion 쓰기 전에 권장범위와 중앙값을 로그로 대조해 확인 필요.
- 한 일: 로그에 권장범위·중앙값(개별 값 아님) 추가, 범위 밖 0명인 후보는 제외. 저장소가 public이라 Actions 로그도 공개 — 개별 값·회원 정보는 찍지 않음.
- 검증: 테스트 9건 통과.
### 2026-10-19 · Claude Code · 3단계-2 측정 집계 → Notion 주제후보 (시험 실행 단계)
- 한 일: `scripts/measure-topics/` 신규 — `core.mjs`(회원×종류별 최신 유효 기록 1건, 권장 범위 밖 인원·비율을 정확히 집계, 최소 인원 기본 1명·`MIN_MEMBERS`로 조절, 결과에 회원 id·이름·날짜·개별 수치 없음), `aggregate.mjs`(Firestore 읽기, 기본 시험 실행·`--write`일 때만 Notion 콘텐츠 캘린더에 '[주제후보] … N명 중 M명(P%)…' 행을 검수 상태·제작 상태 '아이디어'로 생성, 같은 제목은 건너뜀, '승인'은 절대 만들지 않음). `.github/workflows/notion-measure-topics.yml`은 수동 실행 전용(`write` 입력 기본 false). 대표님 결정: 내부 용도라 인원 제한·반올림 없이 정확하게.
- 기준범위는 core.mjs에 인라인(Actions 순수 Node 제약) — `measure_topics_core.test.js`가 `METRIC_DEFINITIONS`와 일치하는지 검사.
- 필요한 Secrets: 시험 실행은 `FIREBASE_SERVICE_ACCOUNT`(기존), 쓰기는 `NOTION_CONTENT_CALENDAR_TOKEN`, `NOTION_CONTENT_CALENDAR_DATA_SOURCE_ID`(content-video 스크립트가 쓰는 이름 — 저장소 Secrets 등록 여부는 확인 못 함).
- 미해결: 실제 Firestore 읽기량·회원 수는 시험 실행 로그로 확인해야 함. Notion 쓰기 경로(`/v1/pages`, data_source_id parent, API 2026-03-11)는 실행해 보지 못함. 3단계-3(예약 작업이 승인 후보를 참고)은 쓰기 확인 후.
- 검증: 새 테스트 8건 통과.
### 2026-10-19 · Claude Code · 3단계-1 상담 전 요약
- 한 일: `src/services/preConsultSummary.js` 신규(`buildPreConsultSummary`) — 이전 회차 대비 개선/주의(기준범위 기반 방향 재사용, 새 판정 없음), 트레이너 확인 전 항목, 인식률·충족도 60% 미만 기록, 종류별 마지막 측정 60일 이상 공백. 이력 탭 맨 위 `PreConsultCard`로 표시. 회원 한 명 기준이라 개인정보 이동 없음.
- 미해결: 3단계-2(Notion 주제 풀)·3(쇼츠 소재)은 센터 전체 읽기량 확인 후 설계 승인 필요.
- 검증: 새 테스트 5건 통과, 빌드·전체 테스트 결과는 아래 PR 본문 참고. 실제 화면 확인 못 함.
### 2026-10-19 · Claude Code · 측정 인식률(2단계 보완)
- 한 일: `src/ai-measure/core/recognitionStats.js` 신규 — 포즈 검출 프레임마다 주요 관절(어깨·엉덩이·무릎·발목) 평균 visibility ≥ 0.5 인 프레임 비율을 집계. `poseBackend.detectPoseFrame`(실시간·영상 업로드 공통)과 `poseImageBackend.detectPoseImage`(정지이미지)가 기록. `AiMeasureHub.handleSave`가 저장 시 `recognition`({frames,detectedFrames,goodFrames,ratio,detectionRatio,avgVisibility})을 리포트에 함께 저장, 메뉴 전환·저장 성공 시 집계 초기화(실패 시 유지). 이력 화면에 "측정 인식률 N%" 표시(`normalizeConfidence`가 `recognition.ratio`를 읽음). 판정에는 쓰지 않음.
- 한계: 집계는 메뉴를 연 뒤 카메라가 돈 전체 구간(준비 자세 포함) 기준이라 실제 측정 구간만의 값이 아님. 2026-10-19 이전 기록엔 없음(그 경우 "데이터 충족도"). 실카메라 확인 못 함.
- 검증: 새 테스트 4건 포함 31건 통과, 빌드 성공, `npm test` 실패 11건은 main과 동일.
### 2026-10-19 · Claude Code · 측정 저장 오류 수정 + 신뢰도 미기록 보완
- 한 일: (1) 무효 점프(valid!==true)는 세션도 저장하지 않도록 `AiMeasureHub.jsx`에서 차단. (2) 세션 저장 후 전용 리포트 저장이 실패하면 세션을 되돌리는 `withRollback` 추가(gait/jump/sprint/posture/rom). (3) 신뢰도가 저장되지 않는 메뉴는 `deriveCoverage`(핵심 지표 충족 비율)를 "데이터 충족도"로 표시 — 카메라 인식 품질이 아님.
- 미해결: 엔진 단위의 실제 신뢰도(프레임 가시성 등) 산출은 실카메라 검증이 필요해 보류.
- 검증: 새 테스트 포함 20건 통과, 빌드 성공, `npm test` 실패 11건은 main과 동일. 롤백 동작은 실제 실행 확인 못 함.
### 2026-10-19 · Claude Code · 측정 이력 2단계(회차별 비교 + 익명 집계 함수)
- 한 일: `src/services/measureCompareService.js` 신규. `buildMemberTimelines`(종류·지표별 회차 추이, 이전/처음 대비 변화, 좋은 방향은 `METRIC_DEFINITIONS` 기준범위로만 판단·기준 없으면 변화량만), `aggregateAnonymous`(회원 id·날짜 없이 종류별 인원·중앙값, 5명 미만은 숨김). 이력 탭에 "회차별 비교" 섹션(`TrendChart` 재사용) 추가.
- 미해결: 센터 전체 익명 집계는 함수만 있고 화면·전체 회원 읽기는 없음(Firestore 읽기 비용 때문에 3단계 설계 후 결정). 1단계 브랜치 위에서 작업(PR #14 포함).
- 검증: 새 테스트 7건 통과(1단계 10건 포함 17건), 빌드 성공, `npm test` 실패 11건은 main과 동일.
- 변경 파일: `src/services/measureCompareService.js`(신규), `src/__tests__/measure_compare.test.js`(신규), `src/components/ai/MemberMeasureHistory.jsx`, `docs/HANDOFF.md`.
### 2026-10-19 · Claude Code · 측정 이력 통합 1단계(저장 점검 + 이력 탭 통합)
- 한 일: 이력 탭이 `ai` 컬렉션만 읽어 전용 컬렉션(gait/posture/rom_reports)에만 있는 과거 기록이 안 보일 수 있던 점을 보완. `src/services/measureHistoryService.js` 신규(네 컬렉션 병합, `linkedSessionId`로 세션·전용 리포트 묶음, 신뢰도 0~100 정규화). `MemberMeasureHistory.jsx`는 병합 목록 + 대표 지표 + 신뢰도 + 트레이너 확인 표시로 교체. `aiStore.setTrainerReview` 추가(세션과 연결 리포트에 `trainerReview` 저장, `analysisUpdatedAt` 미변경).
- 점검 결과(저장 현황): 신규 측정은 모두 `ai`에 세션 저장, 보행·점프·스프린트·자세·ROM은 전용 컬렉션에 추가 저장. 한다리서기·스쿼트·바벨은 `ai`만. 신뢰도는 VBT/1RM/ROM만 저장(0~1 또는 0~100), 자세는 `analysis.reliability`, 보행·점프·스프린트·한다리서기·스쿼트는 신뢰도 필드 없음(화면에 "미기록"). 트레이너 확인값은 저장 코드 자체가 없었음 → 이번에 추가.
- 미해결: 보행·점프·스쿼트 등의 신뢰도 산출(측정 엔진 수정 필요, 이번 범위 밖). 점프 `valid!==true`는 세션만 저장되고 전용 리포트는 저장 안 됨.
- 검증: 새 테스트 10건 통과, `npm run build` 성공, `npm test` 실패 11건은 변경 전 main과 동일(기존 실패 목록 참고).
- 변경 파일: `src/services/measureHistoryService.js`(신규), `src/components/ai/MemberMeasureHistory.jsx`, `src/demoData.js`(`setTrainerReview`), `src/__tests__/measure_history.test.js`(신규), `docs/HANDOFF.md`.
### 2026-10-09 · Codex · 보행 글 미디어 중복 교체 및 426px 재편집
- 한 일: 10월 8일·9일 로컬 선택 기록을 대조해 원본 클립이 반복된 원인을 확인. 이전에 사용한 클립과 겹치지 않는 이미지 5개 원본·영상 4개 원본으로 다시 제작했고, 이미지·영상 원본을 서로 분리.
- 결과: 이미지 5장 426×426, H.264 무음 영상 1개 426×758·약 16초. 현재 보행 글 문구를 반영하고 `publishAllowed:false` 확인. 이전 고해상도 결과는 로컬 백업에 보존, 회원 원본은 수정하지 않음.
- 티스토리: 새 산출물은 로컬 최종 폴더에 반영. 현재 Codex 브라우저는 파일 선택 입력을 제어하지 못해 기존 비공개 초안의 미디어 교체·재저장은 미완료. 새 산출물 경로와 비공개 교체 지시를 Notion 협업 댓글로 Claude에 전달.
- 검증: 이미지 크기 5/5, 해시 기록 확인. 영상 H.264·426×758·16초, `publishAllowed:false`; 기존 선택 세트와 원본 중복 0.
- 테스트/빌드: 저장소 코드는 수정하지 않아 실행하지 않음.
- 남은 위험: 자동 선택기는 과거 게시물의 사용 이력을 저장하지 않아, 다음 일일 작업에서 별도 제외 기록 없이 실행하면 기존 원본을 다시 선택할 수 있음.

### 2026-10-09 · Codex · 보행 좌우 차이 글 이미지·숏폼 제작
- 한 일: Notion 콘텐츠 캘린더에서 티스토리 글 「걸을 때 한쪽 신발만 더 닳는다면, 보행의 좌우 차이를 먼저 살펴보세요」와 본문을 확인하고, 로컬 자세 분석으로 후보 장면을 선정.
- 결과: 정사각 이미지 5장(1200×1200, SHA-256 확인), 무음 세로 영상 1개(1080×1920, 약 16초, `publishAllowed:false`), 선택 장면 컨택트 시트를 로컬에 생성. 회원명·원본 파일명·경로는 결과물과 로그에 기록하지 않음.
- 보안: 승인된 원본 영상은 읽기만 했고 편집본만 별도 생성. 원본 영상/프레임을 외부 AI, 클라우드, 저장소, Notion으로 보내지 않음.
- 티스토리: 편집기 경로를 열었으나 현재 브라우저 세션이 Kakao 로그인 화면으로 이동하여 이미지·영상 삽입과 임시저장은 미완료. 로그인 후 이 단계를 이어야 함.
- 검증: Python 콘텐츠 미디어 더미 테스트 8/8 통과. `npm test -- --run` 3174/3186(기존 11개 실패 및 `session_share` 시간 초과 1개). `npm run build` 성공(기존 Firebase 중복 import·큰 청크 경고).
- 다음에 할 일: 사용자가 현재 티스토리 브라우저에 로그인하면 본문에 이미지 5장·영상 1개를 넣고 비공개 임시저장 후 확인.
- 커밋: `d17b4b9` (작업 로그와 검토 대기열).

### 2026-10-08 · Codex · 승인 회원 영상에서 주제별 이미지·숏폼 로컬 제작
- 한 일: 사용자 승인에 따라 무료 로컬 도구를 준비하고, 승인된 회원 수업 영상의 최근 후보를 읽기 전용으로 분석. OpenCV 4.13.0.92, Gowun Dodum, OpenCV Zoo MP Pose/Person DNN 모델 사용. HOG·자세 랜드마크·무릎 굽힘·측면 겹침·프레임 변화로 서로 다른 클립 5개를 주제별 자동 선택.
- 결과: 이미지 5장(각 1200×1200)과 SHA-256 색인 검증. H.264 무음 영상 1개(1080×1920, 16초) 생성, 검수 JSON `publishAllowed:false`. 기존 휴리스틱 초안은 로컬 백업으로 보존하고 자세 기반 결과를 기본 결과로 이동. 컨택트 시트와 선택 기록은 로컬 후보 폴더에 저장.
- 보안: 원본 영상은 읽기만 함. 회원 영상/프레임은 외부 AI·클라우드·저장소·Notion으로 보내지 않음. 이름/경로는 출력·로그·공개 문서에 남기지 않음. 티스토리 본문 삽입·Notion 기록·게시·예약 등록은 하지 않음.
- 변경 파일: `scripts/content-media/extract_candidates.py`, `auto_select_frames.py`, `build_article_media.py`, `README.md`, `requirements-content-media.txt`, `tests/content-media/test_local_member_media.py`, `docs/VIDEO_AUTOMATION_MVP.md`, `docs/REVIEW_QUEUE.md`.
- 검증: Python 더미 테스트 8/8, `compileall`, `git diff --check` 통과. 최종 산출물 개수·크기·해시·영상 코덱/해상도/길이·무음·게시 차단 확인. 전체 Vitest 병렬 3171/3186(기존 11개 실패 + 시간 초과 4개); 단일 worker 전체 3173/3186(기존 11개 실패 + 시간 초과 2개); 느린 두 파일 단독 재실행 34/34. `npm run build` 성공(기존 Firebase import·큰 청크 경고).
- 남은 위험: 자세 모델은 ROM 측정기구를 식별하지 않아 측면 관절 자세를 대리 기준으로 선택. 얼굴 자동 제외는 큰 정면 얼굴만 일부 걸러내므로 사람/제3자 노출 최종 검수 필요. 전체 테스트는 기준선 3175에 2개 못 미쳤지만 해당 두 시간 초과 파일 단독 재실행은 통과.
- 다음에 할 일: R16 독립 교차 검토. 사람 검수 후 티스토리 삽입과 Notion 기록은 별도 실행.
- 커밋: `63b82ed` (코드·문서 작업).

### 2026-10-08 · Codex · 로컬 회원 영상 후보·이미지·숏폼 도구
- 한 일: 회원 수업 원본을 외부로 보내지 않는 로컬 전용 도구 추가. 번호가 붙은 강사 폴더만 탐색하고 2025-01-01 이후 MP4/MOV를 3초 간격 샘플링하도록 구현. OpenCV Haar 정면 얼굴 임계치, 번호만 보이는 로컬 HTML 컨택트 시트, 선택 프레임 5장의 1200×1200 후처리/해시, 선택 구간 3~4개·15~20초의 무음 1080×1920 렌더/`publishAllowed:false` 메타데이터를 추가.
- 변경 파일: `scripts/content-media/media_common.py`, `extract_candidates.py`, `build_post_images.py`, `build_short_video.py`, `tests/content-media/test_local_member_media.py`, `docs/VIDEO_AUTOMATION_MVP.md`, `docs/REVIEW_QUEUE.md`.
- 검증: 더미 소재 Python 단위 테스트 6/6, compileall, `git diff --check` 통과. 전체 Vitest 3170/3186(16 실패): 기존 알려진 11개 외 5개가 병렬 실행 시간 초과. 해당 4개 파일 단독 실행은 171/171 통과. `npm run build` 성공(기존 Firebase import 및 500KB 초과 청크 경고). 실제 회원 영상·프레임은 열지 않음.
- 미확인: 이 PC 실행 환경에서 OpenCV·FFmpeg/ffprobe·Gowun Dodum을 찾지 못함. 따라서 실제 후보 추출·컨택트 시트·최종 이미지·영상 파일은 만들지 못함. Haar는 큰 정면 얼굴 일부만 제외하므로 최종 검수는 사람이 해야 함.
- 보안: 성공 출력은 생성 수/길이만 표시하며 오류는 허용 코드만 출력. 매니페스트·해시에는 입력 경로·원본 이름 대신 해시 ID만 기록. 네트워크 전송·Notion 쓰기·업로드·공개 게시 없음.
- 다음에 할 일: `docs/REVIEW_QUEUE.md` R16 독립 검토, 사용자 PC에서 로컬 도구·글꼴 준비 후 후보 컨택트 시트를 생성하고 대표님이 선택.
- 커밋: 미생성. 푸시하지 않음.

### 2026-10-07 10:00 · Codex · R15 이미지 자동화 보완분 교차 검토 및 보완
- 한 일: 사용자가 전달한 Claude 변경을 검토하고 승인된 두 결함을 수정. R15 기능을 커밋한 뒤 발견별로 독립 보완 커밋 생성.
- 발견 및 보완:
  - 🟠 `scripts/content-image/finalize_images.py` `find_target_page`/`run` — 자동 article ID에 오늘 날짜와 Notion page ID 앞 8자리만 사용. 같은 Notion 행이 다음 날에도 미게시 조건이면 새 폴더 ID가 생겨 `OUTPUT_EXISTS`를 우회하고 같은 글을 재처리할 수 있음. 페이지 기준 지속 중복 방지 필요.
  - 🟠 `scripts/content-image/finalize_images.py` `_post_json` — 요청 URL은 정확히 허용된 data source query로 제한하지만 `urlopen`의 리다이렉트를 허용하고 최종 URL은 호스트만 검사. 같은 호스트 내 리다이렉트가 다른 경로로 향하면 POST가 허용 목록 밖 경로까지 전달될 수 있으므로, 리다이렉트 거부 또는 최종 URL 전체 비교가 필요.
  - 보완 커밋 `f18c73d`: Notion 조회 POST 전용 리다이렉트 차단 및 응답 URL 전체 일치 확인. `5bdfc6c`: 페이지 ID 해시 로컬 처리 기록과 이전 날짜 형식 결과 폴더 확인으로 같은 글 재처리 차단.
  - 추가 발견(수정 전 기록): 🟠 `find_target_page` — Notion 조회가 `page_size: 1`로 가장 오래된 승인·미게시 행만 가져온다. 초안 저장 후에도 `게시후링크`가 비어 있으면 이 행을 매일 다시 골라 `OUTPUT_EXISTS`로 멈추고 뒤의 승인 글은 처리하지 못한다. 조회 결과에서 로컬 처리 완료 페이지를 건너뛰고 다음 미처리 행을 찾아야 함.
  - 보완 커밋 `2d9da65`: 조회 페이지네이션을 지원하고 로컬에서 이미 처리한 행을 건너뛰어 다음 승인 글을 선택. 처리 완료 ID는 해시 기반 로컬 표식으로 유지.
  - 🟡 Notion의 data source ID/속성명·타입은 현재 자격정보 없는 상태에서 검증하지 않음. `게시후링크` URL 속성 및 필터 이름 불일치 시 조회는 `NOTION` 오류로 중단될 수 있음.
- POST 판단: Notion 공식 문서는 data source query를 POST로 정의하고 `read content` capability만 요구하므로 읽기 전용 예외로 허용. 코드에는 해당 query 외 POST/PATCH/PUT/DELETE가 없음.
- 테스트: Python 새 테스트 17/17(Windows 맑은 고딕 시험 폰트; Gowun Dodum 실환경 검증은 아님). 전체 `npm test -- --run` 3175/3186(기존 11개 실패만; 추가로 관측된 `ai_menu_grouping` 일시 시간초과는 단독 20/20 및 전체 재실행에서 해소). `npm run build` 성공(기존 Firebase 동적/정적 import·대형 청크 경고). `git diff --check` 통과.
- 실제 Notion/다운로드 폴더 접근은 하지 않음. 속성명·타입은 미확인.
- 남은 일: Claude 예약 댓글에 `IMAGE_PLAN_JSON` 형식을 넣기 전에는 `PHRASE_PLAN`으로 중단함. 실제 Notion 속성/Integration, Gowun Dodum, 다운로드 및 예약 작업 실행은 사용자 PC에서 별도 검증 필요.
- 커밋: `1550e76` R15 자동 타깃 선택, `f18c73d` POST 리다이렉트 차단, `5bdfc6c` 같은 글 재처리 차단, `2d9da65` 완료한 글을 건너뛰고 다음 행 선택. 문서 커밋 후 원격 브랜치로 푸시함.

### 2026-10-07 09:45 · Codex · 매일 Gemini 이미지 로컬 최종화
- 한 일: 로컬 모드에서 지정한 이미지 5개를 처리하고, 자동 모드에서는 Notion 캘린더의 승인된 티스토리 행 및 최근 Gemini 다운로드 5개를 선택하도록 구현. data source 조회는 읽기 전용 POST, 댓글은 GET. 오류 코드를 출력하고 원본 다운로드를 유지.
- 변경 파일: `scripts/content-image/finalize_images.py`, `scripts/content-image/register-finalizer-task.ps1`, `tests/content-image/test_finalize_images.py`, `scripts/content-video/postprocess_images.py`(payload 검증 함수 추출), `.gitignore`, `docs/VIDEO_AUTOMATION_MVP.md`, `docs/REVIEW_QUEUE.md`, `docs/HANDOFF.md`.
- 스케줄: 매일 07:30 PowerShell 등록 스크립트 작성. 기본은 미리보기이고 `-Register` 사용 전까지 등록하지 않음. 현재 태스크는 등록하지 않았음.
- 테스트: 새 Python 더미 테스트 8/8, 기존 이미지 후처리 테스트 5/5(운영 Gowun Dodum 대신 시험용 맑은 고딕), PowerShell 문법 파싱·Python compile·`git diff --check` 통과. `npm test -- --run` 3175/3186(기존 알려진 11개 실패만). `npm run build` 성공(기존 Firebase import·청크 경고).
- 미검증: 실제 Notion 토큰/댓글 조회, Gemini 다운로드 폴더 입력, 운영 글꼴 사용, Windows 작업 등록·실행, 실제 티스토리 삽입은 확인하지 않음. 08:47 이미지 생성과 07:30 처리 시각 때문에 첫 생성일 당일 삽입은 불가하고 다음 날 처리 흐름임.
- 교차 검토: `docs/REVIEW_QUEUE.md`의 R15에 독립 검토 요청 기록. 이 세션에서 Claude 교차 검토는 수행하지 않음.
- 다음에 할 일: Claude가 R15를 독립 검토한 뒤, 사용자 PC에서 필요한 로컬 경로·글꼴·읽기 토큰을 설정하고 등록 스크립트 미리보기 결과를 확인.

### 2026-10-07 09:20 · Codex · Production 배포 경로 충돌 방지
- 한 일: Cloudflare 화면의 `Production ec548ed`와 `Preview 6874b45`를 대조. `6874b45`는 `ec548ed`의 조상 커밋이므로 해당 변경은 Production에 포함됨. Preview는 작업 브랜치 검토 배포이고 Production은 병합된 `main` 배포임을 문서화.
- 변경 파일: `.github/workflows/cloudflare-pages.yml`, `docs/DEPLOYMENT.md`, `docs/HANDOFF.md`.
- 발견: 🟠 `.github/workflows/cloudflare-pages.yml` — `main` push만 확인하고 PR 병합 커밋인지 검증하지 않았음. 또 로컬 `main`은 원격보다 10커밋 뒤처졌고, `codex/video-input-guard-pr1`은 최신 `origin/main`보다 10커밋 뒤처진 채 2개 문서 커밋이 추가돼 있어 후속 작업 시 혼선·충돌 위험이 있었음. 해당 브랜치들은 보존하고 최신 `origin/main`에서 새 브랜치를 시작함.
- 보완: Production 배포 전에 대상 SHA가 `main`으로 병합 완료된 PR의 merge commit인지 GitHub API로 확인. PR 누락·권한 오류·조회 실패는 fail-closed 처리. Preview/Production 구분, PR 배포 순서, 오래된 브랜치 재사용 금지를 `docs/DEPLOYMENT.md`에 기록.
- 교차 검토 발견(수정 전 기록): 🟠 `.github/workflows/cloudflare-pages.yml` — 오래된 성공 run 재실행 또는 과거 main SHA 수동 실행 시 PR 검증만으로는 통과해 이전 빌드를 Production에 다시 게시할 수 있음. 업로드 직전 최신 main SHA 일치 확인이 필요.
- 보완: 배포 직전과 배포 후 최신 `main` SHA를 비교하도록 추가. 오래된 run 재실행·과거 SHA 수동 배포는 막고, 배포 중 main이 전진하면 해당 실행을 실패 처리해 최신 run 결과를 기다림.
- 교차 검토: 독립 읽기 전용 리뷰에서 stale rerun 위험을 발견해 수정함. Claude 전용 연결은 이 세션에 제공되지 않음.
- 테스트: `npm test -- --run` → 3175/3186 통과(기준선 3175 충족, 기존 알려진 11개 실패). 배포 workflow와 같은 JSON 회귀 검사 → 3175/3186, 통과. `session_share.test.js` 단독 14/14 통과(전체 테스트+빌드 동시 실행 때만 나타난 1개 시간초과). `npm run build` 성공(기존 Firebase import 및 큰 청크 경고). workflow YAML과 필수 guard 단계 파싱, `git diff --check` 통과.
- 남은 위험: 저장소 밖 Cloudflare 수동 배포와 GitHub branch protection 설정은 대시보드 권한 없이 변경·강제할 수 없음. 로그인 후 CMS 실사용 기능 검증은 별도임.
- 배포 확인: PR #6 병합 커밋 `0bb7231`에서 GitHub Actions Production run #412 성공. PR 출처 확인, 테스트 회귀 게이트, 빌드, 최신 main 사전·사후 확인을 통과했고 Wrangler 배포 주소 `https://162a7bac.momgagym-cms2.pages.dev`를 생성함. 운영 별칭 `https://momgagym-cms2.pages.dev`가 이번 빌드 번들 `/assets/index-CaRIug2c.js`를 제공함.
- 현재 상태: 로컬 `main`을 `origin/main`의 `0bb7231`까지 fast-forward. 기존 `codex/video-input-guard-pr1`의 별도 문서 커밋은 보존했으며, 새 작업은 최신 `origin/main`에서 시작.
- 다음에 할 일: CMS 내부 로그인 후 기능 검증은 별도 업무 변경을 배포할 때 수행. Claude 전용 연결은 이 세션에 제공되지 않아 독립 리뷰 결과를 기록함.

### 2026-10-06 · Codex · Cloudflare Production 배포 검증 강화
- 한 일: PR4 배포는 성공했지만 기존 배포 workflow가 테스트 실패를 무조건 무시하는 점을 확인. 회귀 기준선 검사 통과 후에만 배포하도록 하고, 수동 실행도 main에서만 허용. Pages 배포 브랜치를 main으로 고정하고 Production URL이 현재 빌드의 JS 자산을 제공하는지 확인하도록 변경.
- 변경 파일: `.github/workflows/cloudflare-pages.yml`
- 테스트: `npm run build` 성공(기존 Firebase import/대형 청크 경고); `git diff --check` 및 YAML 파싱 통과. 전체 Vitest 로컬 실행은 sandbox의 상위 경로 접근 거부로 설정 파일을 읽지 못함.
- 남은 위험: CI 회귀 기준선과 배포 후 HTML/JS 자산 응답은 검증하지만 로그인 후 Firebase/개별 업무 화면의 실제 동작까지 보증하지는 않음.
- 다음에 할 일: PR CI에서 회귀 게이트와 Production smoke check 확인. 특정 화면의 런타임 오류는 해당 오류를 재현해 별도 보완.

### 2026-10-06 · Codex · 사용자 제공 Claude 검토 로그 반영
- 한 일: 사용자가 전달한 Claude의 PR2 교차 검토 및 보완 기록을 이 작업 로그 맨 위에 추가. 현재 브랜치에 반영된 보완·검증 기록은 이어지는 최신 Codex 로그를 기준으로 확인.
- 다음에 할 일: Claude가 현재 원격 브랜치와 최신 Codex 검증 기록을 기준으로 후속 검토.
### 2026-10-06 · Claude · 교차 검토 PR2 (c61e3b0) Notion 연동·이미지 후처리

- 한 일: `c61e3b0`(및 이후 문서 커밋)의 notionClient / notionWorkflow / run-notion-review / prepare-review diff / postprocess_images.py / 테스트 2개 / VIDEO_AUTOMATION_MVP.md 추가분을 읽기 전용으로 검토. 코드 수정·커밋 없음.
- 실제 실행한 명령: git show/grep/sed(읽기 전용)뿐. `npm test`, `npm run build`, Python 단위 테스트는 **실행하지 않음**. Codex가 적은 3172/3183 등 결과는 보고만 받았고 독립 확인 못 함.
- 실제 검증 미통과(확인 못 함): 실제 Notion 왕복(Integration·속성·환경변수 없음), 실제 이미지 5장 후처리(원본 PNG·Gowun Dodum 글꼴 없음), 실제 영상 렌더(승인 자산·동의 스냅샷 없음). Pillow 테스트는 글꼴이 없으면 skip 되므로 통과로 세지 않음.
- 발견:
  - 🟠 `scripts/content-video/notionWorkflow.mjs:50-62` + `notionClient.mjs:162-165` — `편집 중`인데 `마지막 처리 시각`이 비어 있으면 stale 판정이 false라 영원히 복구되지 않음(수동 입력·속성 신설 직후 행). 테스트도 시각이 있는 경우만 확인.
  - 🟠 `notionWorkflow.mjs:101-110` — 선점(편집 중 기록) 전에 재조회·재확인이 없어 06:00 작업이 겹쳐 돌면 같은 행을 둘 다 처리할 수 있음(단일 PC면 낮은 위험).
  - 🟠 `notionClient.mjs:142` — `채널`이 단일 선택이면 행 1개 = 채널 1개. 계획(하루 1개를 4채널 동시)과 동의 허용 채널 대조가 맞는지 사용자 결정 필요.
  - 🟠 `postprocess_images.py:54-75` — 문구 상자가 항상 하단(68% 이후)에 고정. 프롬프트상 1·2번은 상단, 5번은 중앙에 여백을 남기므로 피사체를 가릴 수 있음. 실제 이미지로 확인 못 함.
  - 🟡 `postprocess_images.py:71` — 흰 반투명 둥근 상자는 "PPT/템플릿 느낌 금지" 규칙과 충돌 가능. 실제 결과물을 보고 판단 필요.
  - 🟡 `notionClient.mjs:36` — `request()`가 public이라 허용 목록 검사(`updatePage`)를 거치지 않고 호출 가능. 현재 호출자는 없음.
  - 🟡 `notionClient.mjs:123,140` — `클립 ID`·`동의 참조값`을 rich_text로만 읽음. 동의 DB의 실제 속성 유형은 확인 못 함(title이면 빈 값 → NO_CONSENT/필터 오류 → fail-closed).
  - 🟡 `notionWorkflow.mjs:86-98` — 검증 실패 행은 `영상 제작 대기`로 되돌려져 매 실행마다 재시도·재기록됨(허용 상태에 반려/수정 요청이 없어서). 의도라면 문서화 필요.
  - 🟡 `postprocess_images.py:161-162` — 파일 6개를 하나씩 교체하므로 도중 중단 시 구/신 파일이 섞일 수 있음.
  - 🟡 `content-video/image-phrases.example.json` 예시 문구가 Notion 이미지 계획 문구와 다름(실행 전 교체 필요).
  - 🟡 테스트 공백(`src/__tests__/content_video_notion.test.js`): SKIPPED 경로, 쓰기 실패 경로, 페이지네이션, 로그에 경로 미노출(run-notion-review), Notion 외 호스트 거부, `publishAllowed:false` 확인이 PR2 테스트에는 없음(마지막은 PR1 테스트에 있을 수 있음 — 확인 못 함).
  - ✅ 잠금 확인됨(테스트 존재): 동의 조회/파싱 실패 시 전체 차단(98행), 쓰기 허용 목록·게시 상태 거부(80·86행), 읽기 전용 클라이언트 쓰기 거부(86행), 429 재시도 3회·토큰 미노출(53·66행), stale 복구(시각 있을 때, 135행).
- 남은 위험: 위 미검증 3건. `Notion-Version: 2026-03-11` 값은 실제 호출로 확인 못 함.
- 다음에 할 일: 사용자가 "진행"을 지시하면 🟠 항목부터 1건 1커밋으로 보완(회귀 테스트 포함). 그 전에는 코드 수정 없음. 업로드는 사용자가 `1_GITHUB_UPLOAD.bat`.

### 2026-10-06 · Claude · PR2 보완 (사용자 "진행" 지시 후)

- 한 일: 🟠 3건 보완, 건당 1커밋(로컬 clone `codex/notion-content-pr2` 위, push 안 함).
  - `6ee26c7` 처리 시각 없는 `편집 중` 행도 복구(`notionClient.mjs isStaleEdit`) + 테스트 2개
  - `d13151b` 선점 직전 대기열 재조회(`notionWorkflow.mjs`) + 테스트 1개
  - `5ccaa2a` 이미지 문구 위치 `positions`(top/center/bottom ×5, 생략 시 전부 bottom) `postprocess_images.py` + 테스트 2개
- 테스트: `npx vitest run content_video_notion.test.js` → 17/17. `npm test -- --run` → 3175/3186(실패 11 = 기존 알려진 11개, 4파일). `npm run build` 성공(기존 chunk 경고). Python: 대체 글꼴(Noto Sans CJK, Gowun Dodum 아님)로 `unittest` 5/5 — 실제 글꼴 검증 아님.
- 보완하지 않은 것: 🟠 `채널` 단일 선택 구조(대표님 결정 필요), 🟡 전 항목. 실제 Notion·이미지·영상 검증은 여전히 미통과.
- 다음: `.github/test-baseline.json` minPassing 갱신 여부는 대표님 판단. 이미지 문구 계획 JSON에 positions 추가 필요(1·2번 top, 5번 center 권장).

### 2026-10-06 17:40 · Codex · Claude 인계 문서 최신화
- 한 일: `docs/CLAUDE_HANDOFF_PR2_2026-10-06.md`에 보완 커밋 `fbeb857`, 새 테스트/기준선, Notion 동시 실행의 비원자성 한계를 반영. 작업 잠금 해제.
- 다음에 할 일: Claude가 최신 원격 브랜치 `codex/notion-content-pr2`와 인계 문서를 기준으로 교차 검토.
### 2026-10-06 17:36 · Codex · PR2 보완 패치 적용
- 한 일: 사용자 제공 패치 3건을 적용. 처리 시각 누락 편집 행 복구, Notion 선점 직전 대기열 재조회, 이미지 문구 위치(top/center/bottom) 지원. 예시 이미지 문구 계획과 설명서에 위치 지정 반영. 신규 테스트 3개를 기준선에 반영(`3175/3186`).
- 검증: Notion/영상 집중 Vitest 45/45, 전체 Vitest 3175/3186(기존 11개 실패만), 이미지 더미 테스트 5/5(시험 전용 대체 폰트), `npm run build` 성공(기존 경고). `git diff --check` 실행.
- 남은 위험: Notion 재조회 후 상태 수정은 API의 조건부 갱신이 아니므로 진정한 원자적 락은 아님. 동시 실행이 같은 행을 거의 동시에 재조회하면 중복 처리가 여전히 가능함. 실 Notion·실 이미지·실 영상은 기존 설정/소재 부재로 미실행.
- 다음에 할 일: Claude 교차 검토. 중복 실행을 완전히 막아야 하면 지원되는 Notion 원자성 또는 실행 주체 단일화 방안을 별도 결정.
### 2026-10-06 16:55 · Codex · Claude PR2 인계 문서 추가
- 한 일: 검증 결과와 미완료 항목, 필요한 실 Notion/이미지/영상 후속 조건을 비밀값 없이 `docs/CLAUDE_HANDOFF_PR2_2026-10-06.md`에 기록. HANDOFF 작업 잠금 해제.
- 다음에 할 일: Claude가 인계 문서와 REVIEW_LOOP에 따라 교차 검토. 실제 Notion 자격정보·속성 및 로컬 원본/글꼴이 준비되기 전 실연결/실이미지/실영상 실행을 완료로 표시하지 않음.
### 2026-10-06 16:54 · Codex · PR2 및 이미지 후처리 재검증
- 한 일: PR2 구현(`c61e3b0`)과 후처리 코드를 현재 브랜치에서 재확인. Notion 쓰기 허용 목록 및 검수/게시 승인 속성 비쓰기, 동의 조회 실패 시 fail-closed, 로컬 전용 이미지 후처리 요구를 확인. 코드 수정은 없고 기존 구현을 검증함.
- 검증: PR1/PR2 Vitest 42/42 통과. 전체 `npm test -- --run` 3172/3183 통과, 기존 기록의 실패 11개만 재현(첫 실행의 `session_share` 시간초과는 단독 14/14 및 전체 재실행에서 해소). Python 이미지 더미 테스트 3/3 통과(시스템 맑은 고딕을 시험용 대체 폰트로 사용). `npm run build` 성공(기존 Firebase import 및 큰 청크 경고). FFmpeg 9.0.1·ffprobe 확인.
- 미완료: Gowun Dodum 글꼴 없음. 지정 이미지 폴더가 없고 이 세션에서 원본 5장도 제공되지 않아 실제 `final` PNG/해시를 만들지 않음. Notion 환경 설정 4개 및 로컬 설정/동의/승인 파일이 없어 실 Notion 왕복 및 영상 렌더는 미실행. Notion 스키마 수동 설정 및 별도 Claude 교차검토도 대기.
- 다음에 할 일: 실제 비식별 원본 PNG 5장·Gowun Dodum 글꼴과 동의된 로컬 설정이 준비되면 오프라인 후처리/영상 리허설을 하고, Notion 스키마·Integration 준비 뒤 목 응답이 아닌 1회 실연결 확인. 사용자가 `1_GITHUB_UPLOAD.bat`으로 업로드한 뒤 Claude 교차 검토.
### 2026-10-06 · Codex · PR2 Notion 대기열 및 이미지 후처리
- 한 일: PR #3 병합 커밋을 origin/main에서 확인하고 PR2 브랜치에서 진행. 구현 커밋 `c61e3b0`. Notion data source query 클라이언트, 읽기 전용 동의 연결/캘린더 쓰기 연결 분리, 허용 목록 기반 쓰기, 동의 실패 시 fail-closed, 30분 stale 편집 복구 및 로컬 영상 렌더 파이프라인 연결 추가. Python/Pillow로 PNG 5장 1:1 크롭·1080 정규화·한글 문구/선택 로고 합성·경로 없는 SHA-256 색인 스크립트 추가.
- Notion 확인: 연결된 Notion에서 캘린더 data source 스키마만 읽음(행 데이터/본문은 읽지 않음). 기존 속성은 `콘텐츠 유형`·`제작 상태`·`채널` select, `클립 ID` text, `Drive 링크` URL. `대본`, 구간 시작/끝, 동의 참조, 결과 해시, 처리 시각, 오류 요약은 현재 없음. 추가 속성은 수동으로 만들지 않았으며 `docs/VIDEO_AUTOMATION_MVP.md`에 제안만 기록. 별도 동의 data source 스키마·Integration token은 확인하지 않았으므로 실 Notion 왕복은 미검증.
- 변경 파일: `.github/test-baseline.json`, `.gitignore`, `scripts/content-video/notionClient.mjs`, `scripts/content-video/notionWorkflow.mjs`, `scripts/content-video/run-notion-review.mjs`, `scripts/content-video/prepare-review.mjs`, `scripts/content-video/postprocess_images.py`, `content-video/image-phrases.example.json`, `requirements-content-video.txt`, `src/__tests__/content_video_notion.test.js`, `tests/content-video/test_postprocess_images.py`, `package.json`, `docs/VIDEO_AUTOMATION_MVP.md`, `docs/HANDOFF.md`, `docs/REVIEW_QUEUE.md`.
- 테스트: PR2/PR1 관련 Vitest 42/42 통과. 전체 `npm test -- --run` → 3172/3183 통과, 실패 11은 기존 문서화된 네 파일에만 있음(`measure_save_failure_regression` 7, `measure_fixes_batch` 2, `ai_measure_items_2607` 1, `member_transfer_cross_member_ui` 1). 이미지 더미 unittest 3/3 통과(Pillow 12.3.0, 테스트 폰트는 Windows 맑은 고딕; Gowun Dodum 글꼴은 없음). `npm run build` 성공(기존 Firebase import·chunk 크기 경고). `git diff --check` 통과.
- 제한: 이 PC의 네 Notion 환경변수와 로컬 `config.local.json`·동의/승인 매니페스트는 미설정/미발견(값·경로는 기록하지 않음). 필요한 수동 schema 속성도 아직 없음. 회원 영상·D:/F:는 열지 않았고 실제 이미지·Notion 쓰기·티스토리 업로드·예약 등록은 하지 않음. 이미지 렌더는 임시 더미 소재로만 테스트.
- 다음에 할 일: 동의 DB/캘린더 속성과 별도 토큰을 사용자 PC에서 설정한 뒤 Notion 목이 아닌 1회 연결 시험. 다른 도구가 PR2를 교차 검토하고, 발견사항을 먼저 기록한 후 사용자 지시에 따라 보완.

### 2026-10-02 · Codex · Gemini 독립 검토 보완
- 한 일: 동의 만료일을 한국 시간 기준 `23:59:59.999+09:00`로 해석하고 경계 테스트를 추가. 입력 클립은 경로 입력 후 `lstat(filePath)`를 먼저 수행하고 링크 확인도 원래 경로 기준으로 유지. 입력 루트 자체의 심볼릭 링크·정션 거부 규칙을 문서화.
- 변경 파일: `scripts/content-video/videoMvp.mjs`, `scripts/content-video/inputGuard.mjs`, `docs/VIDEO_AUTOMATION_MVP.md`, `src/__tests__/content_video_mvp.test.js`, `docs/HANDOFF.md`.
- 테스트: `$env:TZ='UTC'; npm test -- --run src/__tests__/content_video_mvp.test.js` → 28/28 통과. `npm run build` 성공(기존 Firebase import 및 대형 청크 경고). `git diff --check` 통과.
- 남은 위험: 정션 생성·검증은 현재 경로의 실제 OS 권한 환경에서 별도 실험하지 않음.
- 다음에 할 일: 같은 작업 브랜치에 커밋.

### 2026-10-01 21:37 · Codex · PR1 Claude 보안 검토 보완
- 한 일: 출력 경로에서 `lstat` 후 `realpath`를 호출하고, `realpath`의 `ENOENT` 뒤 재검증한 항목(끊어진 링크 포함)은 `PATH_REJECTED` 처리. 렌더 건너뛰기 지문에 입력 해시·트림·자막·로고/엔딩카드 파일 해시·고정 렌더 설정을 반영. 클립의 `startSec`를 파이프라인 진입에서 숫자로 정규화해 검증·FFmpeg가 같은 값을 사용하도록 변경. FFmpeg 실행에 유한 timeout을 지정하고 manifest 내 중복 클립 ID의 두 번째 항목을 `UNKNOWN` 실패로 격리.
- 변경 파일: `scripts/content-video/inputGuard.mjs`, `scripts/content-video/prepare-review.mjs`, `scripts/content-video/videoMvp.mjs`, `src/__tests__/content_video_mvp.test.js`, `docs/HANDOFF.md`.
- 테스트: 콘텐츠 영상 테스트 27/27 통과(끊어진 링크 및 ENOENT 재검증, 자막 변경 재렌더, startSec 누락/문자열, 중복 ID, timeout, 외부 통신 문자열 및 경로 누출 검사 포함). 전체 `npm test -- --run` 3157/3168 통과; 실패 11개는 기준선에 문서화된 기존 테스트 실패와 동일한 4개 파일. `npm run build` 성공(기존 Firebase import 및 대형 청크 경고). `git diff --check` 통과.
- 확인 불가: FFmpeg의 실제 장시간 중단/종료 동작은 더미 runner로 timeout 옵션만 검증. 실제 운영 영상·권한은 사용하지 않음.
- 다음에 할 일: Claude 보안 검토 → Gemini 독립 검토 → 대표님 최종 승인 후 사용자 방식으로 푸시.

### 2026-10-01 18:12 · Codex · Issue #2 PR1 입력 가드 + 클립 격리
- 한 일: `scripts/content-video/inputGuard.mjs`를 추가해 가명 클립 ID로 루트 바로 아래의 허용 파일만 찾고, realpath/상대 경로·심볼릭 링크·정션·네트워크 경로·확장자·출력 루트를 확인. 매니페스트 경로 입력을 제거하고 동의 스냅샷의 중복 참조 레코드를 전부 대조하며, 클립별 FFmpeg 실패 격리·임시 출력·SHA-256 원장·재실행 건너뛰기를 구현.
- 변경 파일: `scripts/content-video/inputGuard.mjs`, `scripts/content-video/videoMvp.mjs`, `scripts/content-video/prepare-review.mjs`, `src/__tests__/content_video_mvp.test.js`, `content-video/approved.example.json`, `content-video/consents.example.json`, `docs/VIDEO_AUTOMATION_MVP.md`, `AGENTS.md`, `GEMINI.md`, `.gitignore`, `docs/HANDOFF.md`.
- 기준점 차이: 이전 예시는 자유 `source` 경로·브랜드 절대 경로를 포함했고 동의 검증은 참조 첫 항목만 찾았다. 현재 스키마를 확인해 `clipId` 기반으로 바꾸고 경로는 무시/거부하도록 처리했다.
- 테스트: 영상 테스트 19/19 통과. 전체 `npm test -- --run --reporter=json` 3147/3160 통과; 문서화된 기존 실패 11개와 추가 시간 초과 2개(`ai_menu_grouping.test.js`, `session_share.test.js`). 두 시간 초과 파일은 단독 재실행 시 34/34 통과. 전체 실패 수는 기준선보다 2개 높지만, 두 테스트는 개별 통과했고 변경 범위 밖에서 전체 실행 중 시간 초과가 발생.
- 빌드·정적 확인: `npm run build` 성공(기존 Firebase 동적/정적 import와 큰 청크 경고). Node 문법 검사, `git diff --check`, 로컬 설정·원장 Git 제외 확인 통과. 수정 범위에서 외부 통신/게시 도메인 검색 결과 없음.
- 확인 불가: FFmpeg 9.0.1은 설치 확인했으나, 로컬 설정의 실제 루트 권한과 실제 입력 소재 인코딩은 실행하지 않음. 실제 PC 폴더 접근 권한과 운영 파일 검수는 미확인.
- 다음에 할 일: Claude 보안 검토 → Gemini 독립 검토 → 검토 발견이 있으면 Codex 보완. 대표님 최종 확인 후 사용자 방식으로 업로드.

### 2026-09-30 10:50 · Claude Code · R11 모미 음성인식 근본 원인 재조사
- 한 일: main `0d65e2c` 기준 `useMomiVoice.js`·`GlobalVoiceCommand.jsx`·`KioskVoiceCommand.jsx`·`AppLayout.jsx` 이벤트 흐름 추적, `181ac20` diff 검토, 제공된 스크린샷 2장의 콘솔 문구·시각·번들명을 코드와 대조. Claude in Chrome 확장이 이 세션에 연결되지 않아 실기기 브라우저에서 `SpeechRecognition.available()` 등을 직접 실행하지는 못함(미검증으로 표시).
- 입증된 사실(코드+스크린샷):
  - 🟠 **스크린샷은 `181ac20` 배포 전 화면** — 작업표시줄 시각 9:13/9:17, `181ac20` 커밋 09:33, 스크린샷 콘솔 번들 `index-Dudjcpg4.js`는 `0413184` 배포본(HANDOFF 09-29 22:17 항목)이고 `181ac20` 배포본은 `index-D4Lo7rMl.js`. 따라서 두 화면은 “동시 캡처 수정”을 검증도 반증도 하지 못함. 저신호 결과는 수정 전 코드(인식기가 켜진 채 두 번째 캡처) 결과이며, 수정 후 재측정 전에는 원인 미확정.
  - 🟠 `useMomiVoice.js:1174-1175` — 콘솔의 `한국어 음성 팩 설치 실패: 한국어 음성 팩 설치에 실패했습니다.`는 앱이 직접 만든 Error 문구. `SpeechRecognition.install()`이 **예외 없이 falsy로 resolve**된 경우에만 이 문구가 나옴(예외였다면 브라우저 예외 메시지가 표시됨). 즉 `install`은 존재하지만 브라우저가 “설치 안 됨”을 반환. 원인(SODA 구성요소 미제공 등)은 반환값만으로 알 수 없음. 현재는 미지원/반환 false/예외/무응답이 구분되지 않고 timeout도 없어 `await installRequest`가 멈추면 인식기가 꺼진 채 남음.
  - 🟠 `aborted`는 앱이 직접 만듦: `installLocalRecognition`(1168), `diagnoseMicrophone`(1073), TTS 일시정지(798)가 `recognition.abort()`를 호출하고 `onerror`(594)가 이를 `console.warn('[모미] 인식 오류: aborted')`로 출력. 스크린샷 콘솔의 `aborted → 설치 실패` 쌍 3회는 설치 버튼 3회 클릭과 일치. 브라우저 음성 서비스 오류가 아님(단, 오해를 부르는 경고).
  - 🟠 설치 실패 안내가 300ms 뒤 사라짐: 실패 후 `startListeningRef`가 재시작 → `onstart`가 `online-listening`으로 상태를 덮어써 `로컬 음성팩 설치에 실패했어요` 문구(`*VoiceCommand.jsx` localInstallText)가 표시되지 않고 기본 안내+같은 설치 버튼이 계속 노출됨(스크린샷 2 우하단이 기본 문구). 동일 유형 버그가 09-30 08:59에 no-speech에서 이미 한 번 수정됨.
  - 🟠 `network`는 앱이 만들지 않음(`network` 문자열은 `handleErrorOccurred` 안내 문구뿐, 오류 코드는 `event.error` 그대로 전달) → 브라우저 음성 서비스 경로 오류. `몸이야?`/`모미야?` 전사가 같이 나오는 것으로 보아 원격 인식이 간헐적으로만 성공. 원인(서비스 접근 차단·네트워크·엔진)은 코드로 특정 불가.
  - 🟠 로컬 처리 실패 후 원격 복귀 없음: `startListening`(1013-1019)이 `available()==='available'`이면 `processLocally=true`로 고정하고, `onerror`에는 `language-not-supported`(로컬 팩 없음/언어 미지원 시 표준 오류) 분기가 없어 `onend`가 같은 설정으로 무한 재시작함. `service-not-allowed`는 권한 거부로 취급되어 인식이 영구 중단됨(로컬 모드에서도 동일).
  - 🟡 진단 측정 vs 실제 엔진: 진단은 `echoCancellation/noiseSuppression/autoGainControl: true`로 캡처(1080-1082)하는데 같은 파일 852-857 주석은 Windows에서 이 옵션이 마이크 레벨·통화 모드를 바꾼다고 기록. 인식 엔진은 브라우저 기본 캡처(제약조건 제어 불가) — 동일 장치·동일 처리라고 보장할 수 없음. 진단은 수치·장치·AudioContext 상태를 보여주지 않아 “저신호”의 근거를 사용자가 확인할 수 없고, 처음 2초 안에 말하면 ambient가 커져 저신호로 판정됨(`hasMicSignal`). 무대(`stagePhase`)가 열려 있으면 측정 스트림(`onAudioLevel`)이 별도로 열려 있어 진단 중 동시 캡처가 1개 더 남음.
  - 확인된 정상: PC/키오스크는 `AppLayout.jsx:220-221`에서 관리자(`role==='admin'`)만, `kioskOn` 여부로 서로 배타적으로 마운트. 시작은 마운트 시 `startListening()`(사용자 제스처 없음 — 마이크 권한은 이미 허용된 경우만 성공, 설치 버튼만 제스처 사용). `ERR_BLOCKED_BY_CLIENT`(Firestore Listen)와 Tracking Prevention(jsDelivr 저장소 접근)은 음성 경로(SpeechRecognition/getUserMedia)와 코드상 접점이 없어 원인으로 분류하지 않음(인과 미입증).
- 미확인: 실기기에서 `available()` 반환값, `install()`이 false를 주는 이유, `network`의 원인, 마이크 저신호가 하드웨어/OS인지 진단 방식인지. 각 노트북에서 실행할 사용자 실행형 진단 페이지를 추가할 예정(녹음·전송·발화 내용 저장 없음).
- 계획(최소 수정): ① 설치 실패를 원인 코드로 구분+timeout+실패 문구 유지 ② `language-not-supported`/로컬 시작 실패 시 원격 인식으로 실제 복귀 ③ 앱이 낸 `aborted`는 경고 대신 정보 로그 ④ 인앱 진단이 수치·장치 정보 표시 ⑤ 정적 진단 페이지 `public/momi-diag.html`.
- 사용자 결정: 2026-09-30 “제대로 작동되게 진행”·“적용” 요청 유지.
- 수정(위 계획 그대로, 입증된 결함만):
  - `src/utils/momiDiagnostics.js`(신규, 앱 의존성 없음) — `requestLocalRecognitionInstall`(미지원/`returned-false`/예외/90초 시간 초과 구분), `classifyRecognitionError`, `measureMicrophone`+`classifyMicMeasurement`(음소거·컨텍스트 미시작·완전 무음·조기 발화·저신호·정상), 진단 문구(수치 표시).
  - `src/hooks/useMomiVoice.js` — 설치 실패 사유 전달(`local-install-failed`, reason, detail)·timeout, 모미가 직접 낸 `aborted`는 `console.info`(abort 3경로에서 `abortedByAppRef`), 로컬 모드의 `language-not-supported`/`service-not-allowed`는 `processLocally=false`+원격 모드로 실제 복귀(`local-fallback`), 원격 모드에서 회복 불가 오류는 재시작 루프 대신 중단. 인앱 진단은 `measureMicrophone`으로 옮기고 수치·판정 반환(동작·제약조건은 종전과 동일).
  - `GlobalVoiceCommand.jsx`·`KioskVoiceCommand.jsx` — `localInstallFailure` 상태로 실패 사유 문구를 유지(재시작 `onstart`가 덮지 않음), 재시도 불필요한 사유는 설치 버튼 숨김, 진단 결과에 수치 표시.
  - `src/pages/MicTest.jsx`(`/mic-test`, 로그인 불필요) — 환경(브라우저·`available()` 로컬/원격 값·장치 수), 마이크 원시/처리 각 5초 측정(장치명·음소거·컨텍스트·적용 옵션), 음성팩 `install()` 시험, 인식 모드 선택(기본/로컬/원격), 이벤트 시각(+ms) 기록, 결과 복사. 인식 문장은 글자 수·신뢰도만 표시, 전송·저장 없음.
  - 테스트: `src/__tests__/momi_root_cause_2609.test.js`(신규 18개, 실행형 위주), `momi_recognition_boost_2609.test.js` 2곳(측정 로직 이동·`errorKind` 표현) 갱신.
- 테스트 결과: 전체 `npx vitest run` 3135/3146(실행형 훅 테스트 6개 포함, 최종), 실패 11개 = 수정 전 기준선과 동일(4개 파일: `ai_measure_items_2607` 1, `measure_fixes_batch` 2, `measure_save_failure_regression` 7, `member_transfer_cross_member_ui` 1). 새 실패 0. 음성 관련 7개 파일 198/198. `npm run lint`는 기존 `unifiedReport.js:326` 중복 키 1건만(변경 파일 ESLint 0건). `npm run build` 통과(기존 chunk 크기 경고).
- 남은 불확실성(실기기 미검증): ① `install()`이 false를 주는 원인(브라우저/배포판별 언어팩 미제공 추정, 미확인) ② `network`의 원인(서비스 접근/네트워크/엔진) ③ 저신호가 하드웨어·OS 때문인지 진단 방식 때문인지(`181ac20` 후 재측정 전) ④ 로컬 fallback 분기는 표준 오류 코드 기준이며 실제 브라우저에서 발생시켜 보지는 못함 ⑤ 진단 중 무대가 열려 있으면 측정용 스트림이 하나 더 열려 있음(미수정).
- 다음에 할 일: 배포 후 두 노트북에서 `/mic-test`의 “결과 복사” 값 수집(아래 사용자 절차) → 값에 따라 원인 확정.
- 재검증(2026-09-30 10:55, 사용자 요청 “한 번 더 정밀하게”): `src/__tests__/momi_hook_exec_2609.test.js`(신규 6개) — 가짜 React 훅+가짜 `SpeechRecognition`으로 실제 `useMomiVoice`를 실행해 이벤트 순서를 검증. 설치 `false`→사유 `returned-false`·`aborted`는 정보 로그·300ms 뒤 청취 재개, 설치 무응답→`timeout` 후 재개, 로컬 모드 `language-not-supported`→`processLocally=false` 복귀 후 재시작(원격에서도 같으면 중단), `network`→오류 보고+재시작, `not-allowed`→재시작 안 함. 수정 전 훅(`0d65e2c`)으로 바꿔 돌리면 앞의 3개(설치 사유·무응답 멈춤·로컬 복귀)가 실패하고 나머지 3개는 종전에도 통과 — 즉 위 결함이 실제로 있었고 수정이 이를 고쳤음을 확인. 실제 브라우저의 이벤트는 재현하지 못함(가짜 객체 기준).
- 미확인: 운영 번들 반영 여부(이 세션은 배포 사이트·GitHub Actions 조회 불가). 사용자가 `/mic-test`가 열리고 “마이크 신호 측정(원시/처리)” 버튼이 보이는지로 확인.

### 2026-09-30 · Codex · R11 실기기 화면 재검토 — 진단 동시 캡처 및 로컬팩 실패
- 한 일: 두 노트북 운영 화면을 검토. 첫 기기는 `몸이야?`/`모미야?` 전사 로그가 있어 입력·일부 전사는 동작하지만 한국어 음성팩 설치 실패와 `network`/`aborted`가 반복됨. 두 번째 기기의 “입력 신호 변화가 거의 없습니다” 진단 결과는 측정 방식의 신뢰성을 점검.
- 발견: 🟠 `src/hooks/useMomiVoice.js:1045` — 모미의 SpeechRecognition을 계속 실행한 채 두 번째 `getUserMedia()` 스트림을 열어 RMS 측정. 브라우저/장치의 동시 마이크 캡처 동작에 따라 실제 입력이 있는데도 진단이 낮게 나올 수 있음. 첫 화면의 jsDelivr Tracking Prevention 경고는 음성 팩/ASR 실패의 직접 원인으로 확인되지 않음.
- 수정: 마이크 진단은 확인 답변 처리 중에는 실행하지 않고, 진행 중인 인식 세션을 종료한 뒤 별도 입력 스트림을 측정하도록 변경. 측정 후 사용자가 계속 듣기를 원할 때만 재시작. 검사에 정지→측정→재개 순서 및 답변 대기 보호를 추가.
- 테스트: R11 관련 `momi_recognition_boost_2609.test.js` 32/32 통과; ESLint 통과; `npm run build` 성공(기존 Firebase 동적/정적 import 및 큰 청크 경고). 전체 `npm test -- --run --reporter=dot` 3111/3122, 실패 11개로 HANDOFF에 기록된 기존 실패 11개와 동일. `git diff --check` 통과.
- 남은 위험: 이 변경은 마이크 진단의 오판 가능성을 줄일 뿐, 첫 기기의 브라우저 음성팩 `install()` 반환 실패와 `network`는 별도 브라우저/네트워크 환경 원인일 수 있음.
- 사용자 결정 필요: 없음(사용자가 적용 진행을 요청함).
- 배포: `181ac20`을 2026-09-30에 main으로 push. Cloudflare Pages run `36650905163` 성공, 회귀 게이트 run `36650904936` 성공. 운영 `/login` HTTP 200 및 번들 `index-D4Lo7rMl.js` 확인. 2번 노트북에서 진단을 재실행해 “신호 변화 없음” 오판이 해소되는지 실기기 확인 필요.
- 다음에 할 일: 첫 노트북의 한국어 팩 설치 실패와 `network`는 마이크 측정과 별개로, 브라우저 음성 API의 설치 반환값/네트워크 경로를 추가 조사. 현 코드에서는 원격 음성 인식이 사용자 발화를 수신해 외부 전사 서비스로 보낼 수 있어 서버 음성 전사 대안은 별도 승인 없이 추가하지 않음.

### 2026-09-30 08:59 · Codex · R11 진단 UI 표시 오류 수정
- 한 일: 운영 스크린샷에서 새 진단 버튼이 보이지 않는 현상을 재현 경로로 추적.
- 발견: 🔴 `GlobalVoiceCommand.jsx`, `KioskVoiceCommand.jsx` — `no-speech` 직후 인식기가 재시작하며 상태가 `online-listening`으로 덮여 진단 안내가 사라짐. 진단 도구는 배포됐지만 호출 경로가 사용자 화면에서 숨겨져 실제 검사를 할 수 없었음.
- 수정: `noSpeechDetected`를 `transcript`가 도착할 때까지 유지해 재시작 후에도 진단 UI가 표시되도록 함.
- 테스트: 관련 7개 파일 182/182 통과, 수정 컴포넌트 ESLint 통과, `npm run build` 통과(기존 Firebase import/chunk 경고). 전체 테스트 3099/3121; 기존 문서화된 실패 11개 외에 개별 테스트 시간 초과 11개가 추가됨. 음성 관련 테스트 회귀는 없음.
- 남은 위험: 운동센터 현장 마이크 신호/브라우저 ASR 실기기 결과는 여전히 확인 필요.
- 배포: 재시작 뒤 `no-speech` 상태가 가려지던 UI 문제를 2026-09-30 09:00 KST에 발견하고 수정·검증함. 이어서 수정 커밋·업로드·운영 번들 갱신 확인.
- 다음에 할 일: 배포된 관리자 화면의 **마이크 입력 진단**에서 2초 대기 후 3초간 말하기. 입력 신호가 확인돼도 `no-speech`가 계속되면 브라우저 ASR 문제로 좁혀 후속 설계.

### 2026-09-29 22:17 · Codex · R11 실기기 no-speech 진단
- 한 일: 운영 화면의 새 번들 해시를 확인했으나 `no-speech`가 지속되는 스크린샷을 받음. `ERR_BLOCKED_BY_CLIENT`는 Firestore Listen POST 차단으로 별도 관찰. SpeechRecognition이 실제 마이크 파형을 받는지 구별할 사용자 실행형 진단 추가.
- 발견: 🟠 현재 `no-speech`는 인식 엔진에서 결과 텍스트가 오지 않았다는 사실만 알려줌. 마이크 입력 자체가 낮은지, 입력은 있으나 브라우저 ASR이 문장을 내지 않는지 구분 불가. 화면의 Firebase 오류는 브라우저 확장 차단이며 음성 인식 오류와 동일 원인이라고 단정할 수 없음.
- 개인정보: 진단은 사용자 클릭 시 5초 동안 브라우저 내 파형 에너지만 계산하고 녹음·전송 없이 트랙을 정리하도록 구현.
- 테스트: 관련 7개 파일 182/182 통과, 변경 파일 ESLint 통과. 전체 `npm test -- --run --reporter=dot` 3110/3121(기존 문서화된 실패 11건만). `npm run build` 통과; 기존 Firebase import/chunk 크기 경고.
- 남은 위험: 브라우저 ASR 자체 오류로 확인되면 다른 온디바이스 ASR 또는 서버 전사 설계가 필요. 서버 전사는 체육관 주변 음성을 외부 전송하므로 사용자 승인 없이 추가하지 않는다.
- 배포: `0413184` 업로드 후 Cloudflare Pages 워크플로 성공 확인. 운영 `/login`은 HTTP 200이며 번들 `index-Dudjcpg4.js`로 갱신됨.
- 다음에 할 일: 관리자 화면에서 마이크 입력 진단 실행. 결과가 정상인데 `no-speech`면 브라우저 ASR 문제로 좁혀 온디바이스 ASR 대안을 설계하되, 서버 전사는 별도 동의 후 진행.

### 2026-09-29 21:30 · Codex · R11 재검토 — no-speech 근본 경로
- 한 일: PC·키오스크의 공통 `useMomiVoice` 흐름, 관리자 전용 마운트, Web Speech API 상태 전달을 재검토. 기존 오디오 트랙 전달 실험은 SpeechRecognition 인식기 자체를 바꾸지 못해 제거하고 브라우저 기본 마이크 파이프라인으로 복귀. Chrome이 지원하면 `ko-KR` 온디바이스 인식을 우선 선택하고 팩 설치 동작을 제공.
- 발견: 🟠 `src/hooks/useMomiVoice.js` — `processLocally`를 지정하지 않으면 기본 인식 엔진에 의존하고, 엔진이 `no-speech`를 반환하면 웨이크워드·명령 처리까지 도달하지 않음. 🟠 `GlobalVoiceCommand.jsx`, `KioskVoiceCommand.jsx` — 최초 한국어 팩 설치 안내가 `no-speech` 상태 변경으로 사라져 설치 선택지가 숨겨질 수 있었음.
- 보완: 한국어 팩 설치 안내 상태를 인식 세션 상태와 분리해 오류 뒤에도 유지. 음성 확인 답변을 기다리는 동안 설치를 요청하면 인식기를 끊지 않고 답변 후 재시도하도록 표시. 설치 시작 전 interim 웨이크/확정 대기 타이머를 정리해 종료 이벤트가 명령을 합성하지 않게 함.
- 개인정보 경계: 브라우저가 지원하는 로컬 처리만 추가. 새 서버 전사/외부 음성 전송 경로는 추가하지 않음.
- 테스트: 관련 7개 파일 178/178 통과, 변경 파일 ESLint 통과. 전체 `npm test -- --run --reporter=dot` 3105/3117; 기존 알려진 실패 11개와 빌드 병렬 실행 중 `session_share.test.js` 1건 시간 초과. 이 테스트를 분리해 재실행한 결과 14/14 통과(자원 경합성 1회 실패). `npm run build` 통과; 기존 Firebase 동적/정적 import와 큰 chunk 경고.
- 남은 위험: `no-speech`는 브라우저 ASR이 음성 문장을 생성하지 못했다는 상태이지, 코드에서 실제 발화 품질 원인(마이크 선택/시스템 독점 모드/브라우저 엔진 지원/현장 음향)을 하나로 판별하지 못함. 실제 PC Chrome의 한국어 로컬 팩 제공 여부와 운동센터 소음 조건은 배포 후 실기기 검증 필요.
- 다음에 할 일: 전체 테스트 완료 결과 기록 후 로컬 커밋. 업로드·배포 후 관리자 계정에서 한국어 팩 설치 및 웨이크워드/명령 왕복 확인.

### 2026-09-29 21:20 · Codex · R11 실사용 음성 입력 소음 억제 보완
- 한 일: 여러 PC에서 같은 `no-speech`가 반복되는 원인을 확인. 기존 소음 억제 트랙은 입력 표시기에서만 사용되고 SpeechRecognition에는 전달되지 않았음. Chrome/Edge 135+에서 실제 인식기에 소음 억제·에코 제거·자동 게인 조절이 켜진 오디오 트랙을 전달하고, 미지원 브라우저는 기본 마이크 경로로 유지.
- 변경 파일: `src/hooks/useMomiVoice.js`, `src/__tests__/momi_recognition_boost_2609.test.js`, `src/__tests__/momi_voice.test.js`, `docs/REVIEW_QUEUE.md`.
- 검증: 관련 6개 파일 168/168 통과. 전체 테스트 3104/3115(기존 실패 11과 동일). 변경 파일 ESLint 및 `npm run build` 통과; 빌드에는 기존 Firebase import/chunk 크기 경고.
- 남은 위험: SpeechRecognition의 사용자 지정 오디오 트랙은 Chromium 135+에서만 연결. 실제 운동센터 소음 환경에서 배포 후 확인 필요. 구형 브라우저에서는 기존 브라우저 기본 입력 사용.
- 다음에 할 일: 변경을 로컬 커밋. 업로드·배포 후 관리자 계정으로 소음 환경에서 웨이크워드와 명령을 확인.

### 2026-09-29 20:10 · Codex · Git 병합 정리 및 모미 관리자 전용·오탐 축소
- 한 일: 진행 중인 origin/main 병합 충돌에서 로컬 R11 로그와 원격 Issue #2 실행 검증 로그를 함께 보존. 키오스크·PC 음성 컴포넌트를 관리자 조건으로 분리하고 웨이크워드 시작 위치/단어 경계 검사를 강화.
- 변경 파일: `docs/HANDOFF.md`, `docs/REVIEW_QUEUE.md`, `src/components/layout/AppLayout.jsx`, `src/hooks/useMomiVoice.js`, 관련 테스트 3개.
- 검증: 관련 6개 파일 166/166, 수정 파일 ESLint, 전체 3102/3113(기존 실패 11), 빌드 통과. 상세는 재실행 결과로 갱신.
- 남은 위험: 실기기 음성인식 미확인. ASR 오전사 자체를 코드만으로 완전히 막을 수 없음.
- 다음에 할 일: 업로드 후 관리자/비관리자 계정으로 키오스크·PC 확인.

### 2026-09-29 19:15 · Claude · Issue #2 Codex 보완 실행 검증
- 동의 스냅샷 검증 및 검수 갤러리의 합성 영상 생성, 개인정보 필드 제외, 철회된 동의 차단, `.gitignore` 동작을 별도 환경에서 확인. 얼굴 자동 블러와 실제 회원 영상 리허설은 미완료.

### 2026-09-29 19:02 · Codex · 검토 R11 모미 음성인식·명령 지연 개선
- 한 일: `70f245c`와 `556cf21`의 대상 코드·테스트를 검토하고 기준선·관련 테스트·빌드를 실행.
- 검토 당시 발견:
  - 🔴 `src/components/common/KioskVoiceCommand.jsx:332,399-407`, `GlobalVoiceCommand.jsx:378,449-457` — `ackTimer`가 `try` 블록 안의 `const`인데 바깥 `finally`에서 참조됨. `clearTimeout(ackTimer)`에서 `ReferenceError`가 발생해 `setBusy(false)`와 `isHandlingRef.current = false`가 실행되지 않음. 다음 음성 명령이 계속 무시될 수 있음. `try` 블록 스코프를 재현하는 Node 검증으로 확인.
  - 🟠 `src/hooks/useMomiVoice.js:568-572,590-640` — `not-allowed`를 포함한 권한 오류에서 재시작 플래그를 끄지 않고 `onend`가 재시작을 계속 시도함. 대기열에 기록된 미해결 동작으로, 권한 거부 시 반복 오류/재시작 위험이 남음.
  - 🟡 `src/__tests__/momi_recognition_boost_2609.test.js` — 웨이크워드 파싱 순수 함수 검증 외에는 대부분 소스 문자열 검사라 `onend` 복구, interim 오탐, `ackTimer`의 실제 컴포넌트 실행 경로를 잠그지 못함.
- 테스트: 전체 `npm test -- --run` → 3095/3106, 실패 11(기록된 기존 실패와 동일; `.github/test-baseline.json` minPassing 3059 충족). R11 관련 5개 파일 → 156/156 통과. `npm run build` 통과(기존 Firebase 동적/정적 import 및 큰 chunk 경고). 실기기 음성 테스트 미실행.
- 제안 수정: 두 컴포넌트에서 타이머 핸들을 `try` 바깥에 선언해 `finally`가 안전하게 정리하도록 수정하고, handleCommand가 정상·예외 종료 후 busy/handling 상태를 해제하는 실행형 회귀 테스트 추가. 마이크 권한 오류에서 재시작 중단 여부는 운영 결정이 필요.
- 남은 위험: interim 웨이크워드 기억은 웨이크 호출 없이 이어진 주변 발화를 4초 안에 명령으로 실행할 수 있음. 관리자 전용 마운트가 실제 키오스크 관리자 계정과 맞는지, 사람 이름 오탐 및 실기기 인식률은 미확인.
- 사용자 결정: 2026-09-29 보완 진행 승인. 관리자 전용 마운트 유지.
- 검토 시 다음 단계: 최소 수정·실행형 회귀 테스트 → 전체 테스트·빌드 재확인(아래 보완 완료).

#### R11 보완 완료 · 2026-09-29 19:15
- 변경 파일: `src/components/common/KioskVoiceCommand.jsx`, `GlobalVoiceCommand.jsx` — acknowledgement 타이머를 `try` 바깥에서 선언해 finally가 정상 정리하고 busy/handling 잠금을 항상 해제하도록 수정. `src/hooks/useMomiVoice.js` — interim 웨이크워드만으로 후속 발화를 명령 처리하지 않도록 제한, pendingReply 중 onend 합성 결과 차단, 권한 거부 시 자동 재시작 중단. `src/services/voiceCommandService.js` — 응답 본문 읽기까지 12초 제한 적용 및 토큰 타이머 정리. 실행형 helper·타임아웃 회귀 테스트 보강.
- 테스트: R11 관련 6개 파일 164/164 통과. 전체 `npm test -- --run` 3100/3111(실패 11, HANDOFF 기존 실패와 동일, minPassing 3059 충족). `npm run build` 통과. 변경 파일 대상 ESLint 통과; 전체 `npm run lint`는 기존 `src/ai-measure/core/unifiedReport.js:326` 중복 `peakVelocity` 키 1건으로 실패.
- 남은 위험: Chrome 키오스크 실기기 음성 테스트 미실행. `보미야`는 명시적 웨이크워드 변형이고 자모 유사도는 `소미야`도 잡을 수 있어, 사람 이름 호명 뒤 명령처럼 들리는 말이 이어지면 오탐 가능성이 남음. 권한을 거부해 인식이 중단되면 브라우저 권한을 허용한 뒤 화면을 다시 열어야 새 인식 세션이 시작됨.
- 다음에 할 일: 업로드·배포 후 관리자 로그인 키오스크에서 웨이크워드·명령 왕복 및 권한 허용 흐름 확인.

### 2026-09-29 · Claude Code · 모미 인식률·지연 개선 + 관리자 전용 (R11 대기열 등록)
- 한 일: ① 모미 음성인식을 관리자 로그인에서만 마운트(`AppLayout.jsx:218`, `70f245c`) ② 웨이크워드 오인식 변형 10종 추가 + 임시 결과에서 웨이크워드 기억(4초)·확정 문장에서 웨이크가 빠져도 명령 살림·확정 없이 세션 종료 시 복구 ③ 확정 대기 700→400ms, 웨이크 후 명령 대기창 8→10초 ④ "네, 확인했어요" 안내를 0.9초 넘게 걸릴 때만 말함(마이크 끊김·지연 감소) ⑤ 서버 음성 명령 12초 타임아웃(무응답 시 이후 명령이 영구 무시되던 문제) ⑥ TTS `speaking` 12초 고착 시 강제 취소.
- 변경 파일: `src/hooks/useMomiVoice.js`, `KioskVoiceCommand.jsx`, `GlobalVoiceCommand.jsx`, `voiceCommandService.js`, `AppLayout.jsx`, 테스트 `momi_recognition_boost_2609.test.js`(신규)·`momi_voice.test.js`(700→400)·`kiosk_nav_filter.test.js`.
- 테스트: `npm test` 새 실패 0(기존 11 그대로), `npm run build` 통과. 실기기 음성 테스트 미실행.
- 남은 위험: 오탐(웨이크 없이 4초 창 안의 대화가 명령이 될 수 있음), 사람 이름 호명("소미야") 반응, `not-allowed` 재시작 반복 — 검토 항목은 `docs/REVIEW_QUEUE.md` R11.
- 사용자 결정 필요: 키오스크 노트북 로그인 계정이 관리자인지, 위 남은 위험 수정 진행 여부.
- 다음에 할 일: Codex가 R11 검토(REVIEW_LOOP 절차) → 실기기에서 "모미야" 인식·명령 지연 재확인.

### 2026-09-29 · Codex · Issue #2 Notion 동의 스냅샷 검증
- 한 일: 자동 편집 시작 전에 최근 Notion 동의 현황 스냅샷을 대조하도록 보완. 공개 승인·철회 여부·허용 채널·만료일·스냅샷 생성 시점(7일 이내)을 모두 통과한 클립만 FFmpeg 전 단계로 진행한다.
- 변경 파일: `scripts/content-video/videoMvp.mjs`, `scripts/content-video/prepare-review.mjs`, `content-video/approved.example.json`, `content-video/consents.example.json`(신규), `docs/VIDEO_AUTOMATION_MVP.md`, `src/__tests__/content_video_mvp.test.js`.
- 개인정보 최소화: 검수 JSON에서 원본 경로와 동의 참조값을 제거. 동의 스냅샷은 Git 제외 `.local.json`으로만 두며, 서명 원본·회원 이름·연락처·영상 파일은 넣지 않는다.
- 테스트: Node 문법 검사 및 동의 승인/철회/채널 불일치/만료 스모크 통과, `git diff --check` 통과. `npm test -- --run src/__tests__/content_video_mvp.test.js`, `npm run build`는 현재 샌드박스가 상위 폴더 접근을 거부해 Vite 설정을 읽지 못하여 시작 실패(코드 테스트 실패 아님).
- 남은 위험: 현재는 Notion API가 아닌 수동 내보내기 스냅샷이다. 실제 서명 원본과 DB의 대응 및 얼굴·배경·음성 검수는 담당자가 계속 확인해야 한다.
- 다음에 할 일: 사용자 PC에서 비공개 Notion `영상 공개 동의 관리` DB를 만들고 `consents.local.json`을 최근 상태로 내보낸 뒤, 동의 완료된 테스트 복사본 1건으로 FFmpeg 리허설. 이후 Claude/Gemini가 변경 커밋을 교차 검토.

### 2026-09-29 · Gemini · Issue #2 개인정보·운영 안정성 독립 검토
- 한 일: Issue #2와 `9b50fde`, `940a117` 기준으로 개인정보·운영 안정성 위험을 검토했다고 보고됨.
- 유효한 발견: 실제 동의 원본과의 시스템 대조 부재, 영상 내 제3자·얼굴·음성 식별 가능성, 로컬 임시 산출물 관리 위험은 현재 MVP의 운영 전제에 반영 필요.
- 범위 구분: 현재 구현은 로컬 Node+FFmpeg 스크립트이며 브라우저 편집 UI, IndexedDB, WebCodecs, Cloudflare 영상 전송, 키오스크 모달을 만들지 않았다. 따라서 해당 경로의 메모리·라우트 위험은 현 코드 결함이 아니라 향후 CMS 내장 편집 기능을 만들 때의 설계 조건.
- 결정: `src/ai-measure`나 키오스크 코드에 동의 가드·편집 UI를 추가하지 않음. 회원 영상과 CMS·측정 파이프라인의 분리를 유지.
- 다음에 할 일: 사용자와 동의 원본(서면/Notion DB) 및 담당 확인 절차를 확정한 뒤, 실제 동의된 테스트 복사본 1건으로 로컬 리허설. 공개 전에는 얼굴·배경·음성·자막을 사람이 검수.

### 2026-09-29 · Codex · Issue #2 Claude 검토 보완
- 한 일: 여러 결과를 한 화면에서 확인하는 로컬 `review_index.html` 검수 갤러리 추가. 갤러리에는 검수용 파일명만 표시하고 원본 경로·동의 참조값을 넣지 않음. 로컬 매니페스트 Git 제외를 하위 폴더까지 확장.
- 변경 파일: `scripts/content-video/videoMvp.mjs`, `scripts/content-video/prepare-review.mjs`, `src/__tests__/content_video_mvp.test.js`, `docs/VIDEO_AUTOMATION_MVP.md`, `.gitignore`.
- 테스트: Node 문법 검사·검수 갤러리 스모크 통과, `git diff --check` 통과. Vitest는 기존 환경 접근 오류로 미실행.
- 보류: 실제 동의 기록 대조는 동의 원본과 Notion 속성 정의가 정해진 뒤 구현. 기준선 변경도 Vitest 정상 실행 뒤에만 검토.
- 다음에 할 일: Gemini 독립 검토 → 실제 PC의 동의된 테스트 복사본 1건으로 FFmpeg 실행 리허설.

### 2026-09-29 · Claude · 검토 Issue #2 동의 영상 자동 편집 MVP
- 한 일: `9b50fde` 설계·보안·운영 검토. 별도 환경에서 합성 영상·로고·엔딩 카드로 로컬 처리 스크립트의 실제 실행을 확인했다고 보고됨.
- 확인: 외부 네트워크/Firestore 호출 없이 로컬 파일·FFmpeg만 사용, 동의/길이/자막 검증과 검수 대기 결과 생성이 확인됐다고 보고됨. 셸 문자열 대신 인수 배열로 FFmpeg를 실행.
- 발견: 🟠 여러 클립을 한 번에 검수할 사람용 갤러리 없음. 🟠 동의 참조값은 문자열 존재만 확인하며 실제 동의 기록과 시스템적으로 대조하지 않음. 🟡 매니페스트의 source·자막에 개인정보가 들어갈 수 있음. 🟡 `.gitignore`의 local 매니페스트 범위가 하위 폴더를 포괄하지 않음. 🟡 중간 실패 시 앞선 검수 결과는 남음.
- 제안: 검수 갤러리와 Git 제외 범위 보완은 Issue #2에 포함. 실제 동의 기록 대조는 동의 원본(Notion DB/필드 등)을 사용자 결정 후 별도 단계로 구현. 테스트 기준선 변경은 Vitest 정상 실행 확인 뒤에만 검토.
- 남은 위험: 얼굴 자동 블러 미구현. 자동 게시·자동 Drive 업로드는 계속 금지 상태.
- 다음에 할 일: 사용자 결정 후 Codex가 검수 갤러리·Git 제외 보완 → Gemini 독립 검토 → 실제 PC에서 동의 완료 테스트 복사본 1건 리허설.

### 2026-09-29 · Codex · Issue #2 동의 영상 자동 편집 MVP
- 한 일: 로컬 FFmpeg 기반 검수 대기 영상 생성기를 추가. 공개 동의·동의 참조값·10~30초 길이·자막 초안이 모두 있는 클립만 처리하며, 세로 9:16 변환·선택형 로고·2초 엔딩 카드·SRT 초안을 만든다.
- 변경 파일: `scripts/content-video/videoMvp.mjs`, `scripts/content-video/prepare-review.mjs`, `content-video/approved.example.json`, `docs/VIDEO_AUTOMATION_MVP.md`, `src/__tests__/content_video_mvp.test.js`, `package.json`, `.gitignore`.
- 테스트: Node 문법 검사·단위 스모크 통과, `git diff --check` 통과. Vitest는 현재 환경에서 Vite 설정 파일 접근 거부로 시작하지 못함.
- 안전 장치: 실제 원본을 자동 업로드·게시하지 않음. `content-video/*.local.json`과 `content-video/review/`는 Git 제외. 검수 JSON은 `review_required`, `publishAllowed: false`로 생성.
- 남은 위험: 현재 PC에서 `ffmpeg` 명령을 찾지 못해 실제 인코딩 실행은 미검증. 얼굴 자동 블러·음성 받아쓰기·Google Drive 자동 업로드는 별도 검토/PR 필요.
- 다음에 할 일: FFmpeg 설치 후 동의 완료된 테스트 복사본 1개로 실행 검증 → Claude가 Issue #2와 이 로그를 검토 → Google Drive 검수 대기 폴더 연결 범위를 결정.

### 2026-09-29 · Codex · Codex·Claude·Gemini 단일 접수 운영판
- 한 일: 모바일 사용자가 한 곳에만 요청을 남기고, 다음 AI가 GitHub Issue와 HANDOFF를 읽어 구현·교차 검토를 이어가는 절차를 문서화.
- 변경 파일: `docs/AI_COLLABORATION.md` 신규, `docs/HANDOFF.md` 작업 로그.
- 테스트: 문서 변경만 적용. `git diff --check` 통과.
- 남은 위험: Claude/Gemini가 같은 저장소 또는 GitHub Issue에 접근할 수 있는지와 각 도구의 실제 자동 메시지 연결은 환경별로 확인 필요. AI끼리 대화창을 직접 공유하는 기능은 아님.
- 다음에 할 일: 첫 작업은 GitHub Issue 하나로 등록하고, 각 AI에게 Issue와 HANDOFF를 읽도록 지시.

### 2026-09-24 10:07 · Claude · 1RM 카메라 오류 수정 + 멈춤 방지 테스트 (R10)
- 발견(R1 검증 중 `npm run lint`): 🔴 `src/ai-measure/menus/OneRMEstimate.jsx:213,328,358`(수정 전 줄 번호, 수정 후 217·332·362) — `ae7049f`(9/22 "1RM 영상만 저장하는 버튼 제거")가 `useState` 선언까지 지웠는데 `setVideoSavedMsg` 호출 3곳(측정 카운트다운 시작·카메라 열기·60초 자동 종료)이 남음 → ReferenceError. 카메라 열기(`openCam`)가 자동 시작 effect(수정 전 366)에서도 불려서, 앱에 ErrorBoundary가 없으니 자동 시작 시 화면 전체가 멈출 수 있음. 빌드·기존 테스트로는 안 잡힘.
- 사용자 결정(2026-09-23): 같이 고치기.
- 변경 파일: `src/ai-measure/menus/OneRMEstimate.jsx:102-105`(지워진 선언을 setter만 복구 `const [, setVideoSavedMsg] = useState('')` — 메시지 표시 UI는 이미 없으므로 화면·저장 동작 변화 없음), `src/__tests__/lint_crash_guard.test.js`(신규 — src 전체에 no-undef·react/jsx-no-undef·react-hooks/rules-of-hooks 오류 0건 확인, .eslintrc.json 그대로 사용, 약 7초)
- 테스트: 가드 테스트는 수정 전 파일에서 위 3줄을 정확히 잡고(실패), 수정 후 통과. `npm run lint` 오류 4→1. 전체 결과는 아래 R1 보완 완료 항목과 같음.
- 남은 위험: 실기기 1RM 카메라 확인 전. `src/ai-measure/core/unifiedReport.js:109,326` `peakVelocity` 중복 키(no-dupe-keys, 9/7부터 — 뒤의 스프린트 정의가 앞의 VBT 정의를 덮음)는 멈춤 원인이 아니고 범위 밖이라 보류.
- 다음에 할 일: 업로드 후 1RM 추정 화면에서 카메라 열기·측정·60초 자동 종료 확인 → REVIEW_QUEUE R10 Codex 검토.

### 2026-09-23 22:00 · Claude · 교차확인 R1 매출관리 개요 (Codex 보완 `08be0eb`·`79e1dff`)
- 한 일:
  - main `79e1dff`(PC 작업 폴더와 동일 확인) 기준으로 Codex 보완 diff와 재현 스크립트 검토
  - 보완 전(`4ef4929`)/후 `computeMonthRates`를 무작위 데이터 200세트로 차등 비교
- 발견:
  - 🟠 `src/pages/Revenue.jsx:443,447`(주석 310, 417-418) — 화면 문구가 "선생님별 입금매출 합계 = 위 손익 요약 입금금액과 일치"로 남아 있음. 결정된 규칙(환불 결제의 남은 금액·담당 미지정·목록 밖 몫은 센터 귀속)상 그런 결제가 있는 달에는 두 숫자가 다름. 재현(가상 금액): 9월 결제 100만(t1) + 50만(t2), 50만 건을 20만 부분환불 → 상단 130만 / 선생님 합계 100만인데 화면은 "일치"로 표시.
  - 🟡(잠재) `src/services/finance.js:202-205` — 월 결제(isMonthly)를 반복문에 포함하면서 신규매출(:225)만 가드하고 재등록매출(reSales)·monthNet은 가드하지 않음 → isMonthly+재등록 300만이면 정산비율 40%→50%, 결제 저장 시 `splitRateAtPay`로 박제됨(`MemberDetail.jsx:582`). 단, 저장소 이력 전체에 결제에 isMonthly를 저장하는 코드가 없어 실데이터 영향은 없을 가능성이 큼(Firestore 미확인).
  - 🟡 재현 스크립트 `src/__tests__/review_R1_reproduction.mjs`는 vitest 대상(`*.test.js`)이 아니어서 `npm test`·회귀 게이트에서 실행되지 않음 → 보완 동작을 잠그는 테스트가 없음. 아래 Codex 로그의 "재현 파일은 미커밋"은 업로드 때 `79e1dff`로 커밋되어 현재는 커밋 상태. `overview_deposit_revenue.test.js:94` 테스트 제목도 "합계 = 입금금액 일치" 그대로.
- 테스트: `npm test` → 3059/3070(기준선 3059 충족, 알려진 기존 실패 11). `npm run build` 성공. 차등 비교: isMonthly 없는 데이터에서 rate·reason 200세트 전부 동일, depositRevenue 차이 최대 2원(반올림 방식 변경분), 새 합계 = 귀속 결제 `Math.round(net)` 합과 정확히 일치.
- 확인할 것 2·4: 반올림 해결 확인 / 08-26 대체 코드 잔여 없음 — Codex 판단에 동의.
- 제안 수정: ① Revenue.jsx 문구를 "환불·담당 미지정분은 센터 귀속으로 제외 — 입금금액과 다를 수 있음"으로 ② finance.js 월 결제를 정산비율 판정 입력에서 제외(보완 전과 동일, 표시 매출에만 포함) ③ 재현 내용을 vitest 회귀 테스트로 전환 + 기준선 상향
- 사용자 결정(2026-09-23): 진행. "현재 사용 중이라 문제 없이, 신뢰도 높이고, 센터 이익 최우선."
- 다음에 할 일: 최소 수정 + 회귀 테스트 → 전체 테스트·빌드 → 업로드는 사용자

#### 보완 완료 · 2026-09-24 10:07
- 변경:
  - `src/services/finance.js:202-208` — 월 결제(isMonthly)는 정산비율 판정 입력(monthNet·재등록매출)에서 제외. 표시용 depositRevenue에는 그대로 포함(대표님 결정 유지).
  - `src/pages/Revenue.jsx:445,449`(주석 308-313, 418-420) — "합계 = 입금금액과 일치" 문구를 "환불·담당 미지정분은 센터 귀속으로 제외 — 입금금액과 다를 수 있음"으로. 계산·배선 변경 없음.
  - `src/__tests__/overview_deposit_revenue.test.js:18-19,95` — 설명·테스트 제목만 새 규칙에 맞춤(단언 변경 없음).
  - `src/__tests__/review_R1_attribution.test.js`(신규, 11개) — 월 결제 표시 포함 / 환불 잔액·담당 미지정·목록 밖 몫 센터 귀속 / 3인 분할·소수점 순매출 원 단위 정확 / split 지분 / 월 결제+재등록·신규 300만에도 비율 40% 유지 / 월 결제 섞인 무작위 100세트 비율 = 월 결제 뺀 판정 / 화면 문구.
  - `.github/test-baseline.json` — minPassing 3059→3071, total 3070→3082로 올려야 함(새 테스트 12개 반영). **`.github` 폴더는 원격 도구 쓰기가 막혀 있어 사용자가 직접 수정** — 수정 전까지 게이트는 옛 기준(3059)으로 동작(통과는 하지만 새 테스트 보호가 약함).
- 테스트: `npm test` → 3071/3082(새 기준선 충족, 알려진 기존 실패 11 — 4개 파일 동일). `node scripts/check-regression.cjs` 통과. `npm run build` 성공(기존 chunk 크기 경고만). eslint 변경 파일 새 경고 0.
- 검증: 새 테스트가 옛 코드에서 실제로 실패하는지 확인 — Codex 보완본 finance.js에서 비율 보호 2개 실패, 보완 전 finance.js에서 월 결제·반올림 3개 실패, 옛 Revenue.jsx에서 문구 1개 실패. 무작위 500세트(월 결제 포함) 차등: 수정본 정산비율 = 보완 전과 차이 0건(Codex 보완본은 60건 달랐음), 표시 매출은 Codex 보완본과 100% 동일.
- 참고: 재현 스크립트 `review_R1_reproduction.mjs`는 이제 위 vitest 테스트가 대신함(남겨둬도 무해).
- 남은 위험: 8월 결제를 9월에 환불 기록하면 8월 선생님 매출이 소급해서 0이 되는 기존 동작(이번 변경과 무관, 규칙상 센터 귀속). 실데이터 화면 확인 전.
- 다음에 할 일: 사용자 업로드(`1_GITHUB_UPLOAD.bat`) → 배포 후 매출관리 개요에서 문구 확인. 다음 검토는 REVIEW_QUEUE R9(월정액 정산).

### 2026-09-23 14:16 · Codex · 검토 R1 매출관리 개요
- 한 일:
  - R1 커밋 `85d87fa`, `3b49846`, `6141755` 및 해당 diff·대상 함수 검토
  - 환불/월 결제 필터 차이, 트레이너별 원 단위 반올림, 담당 정보 누락을 실제 계산 함수로 재현
- 발견:
  - 🟠 `src/pages/Revenue.jsx:173,185-186`, `src/services/finance.js:184` — 상단 순매출은 `isUnpaid`만 거르고 `isMonthly` 결제를 포함하며 환불액을 별도 차감하지만, 트레이너별 계산은 `isMonthly`와 `isRefunded` 결제를 통째로 제외한다. 재현: 월 결제 1,000원은 상단 1,000원/트레이너 합계 0원, 200원 부분 환불 결제는 해당 월 상단 800원/트레이너 합계 0원.
  - 🟡 `src/services/finance.js:193-194,222` — 공동 담당자 몫을 각자 반올림해 합산한다. 재현: 현금 100원을 3명에게 균등 배분하면 상단 100원/트레이너 합계 99원.
  - 🟠 `src/services/finance.js:188-199` — `split`, `trainerIds`, `trainerSessions`가 모두 없으면 귀속 몫이 생성되지 않는다. 재현: 상단 1,000원/트레이너 합계 0원. trainer 목록 밖 ID에 배분되는 경우에도 출력 대상 트레이너 합계에서 빠질 수 있음.
- 테스트: `npm test` → 실행 불가(`vitest` 명령을 찾지 못함, `node_modules` 없음; 기준선 3059/3070과 비교 불가). `node src/__tests__/review_R1_reproduction.mjs` → 통과, 위 네 경계 사례 재현. 재현 파일은 미커밋.
- 제안 수정:
  - 상단과 트레이너별 계산에 월 결제 및 부분 환불의 매출 귀속 규칙을 하나로 맞추고, 같은 달/다른 달 환불 규칙과의 정합성을 먼저 확정.
  - 마지막 담당자에게 나머지 원을 배정하거나 반올림 전 합계를 별도 보정해 원 단위 합계를 맞춤.
  - 담당 정보 누락/알 수 없는 트레이너 ID의 처리 규칙(미귀속/보류/기타)을 정하고 화면 합계에 드러냄.
- 남은 위험: Vitest 전체 기준선 확인을 하지 못함. 월 결제의 개요상 표시/담당 귀속 및 환불 처리의 사업 규칙은 코드만으로 확정할 수 없음.
- 사용자 결정(2026-09-23): 월 결제는 선생님별 매출에 포함. 부분 환불 후 남은 금액과 담당 정보가 없는 금액은 센터 귀속이며 표시하지 않음.
- 다음에 할 일: 사용자 승인 후 결정된 귀속 규칙으로 최소 수정 및 회귀 테스트.

#### 보완 완료 · 2026-09-23 20:46
- 변경: 월 결제를 표시용 담당 매출에 포함. 환불 표시된 결제의 잔액, 담당 정보가 없거나 현재 선생님 목록에 없는 몫은 센터 귀속으로 표시하지 않음. 공동 담당 분배의 반올림 잔액은 최대 소수 몫에 배정.
- 확인할 것 4: 2026-08-26 대체 코드의 `sessionPayoutTotal` 등은 현재 `Revenue.jsx`에 남아 있지 않고, `computeMonthRates`는 월별 비율·입금매출 계산에 사용 중 — 미발견.
- 테스트: R1 기존 Vitest 11/11 통과; 전체 `npm test` 3059/3070(기준선 3059 충족, 알려진 기존 실패 11); `npm run build` 성공; `node src/__tests__/review_R1_reproduction.mjs` 통과. 재현 파일은 미커밋.
- 남은 위험: 대시보드 상단 순매출에는 센터 귀속분이 포함될 수 있어 선생님별 표시 합계와 같지 않음(의도된 규칙). npm 빌드에는 기존 chunk 크기 경고가 있음.
- 다음에 할 일: R1 상태 완료로 갱신하고 보완 커밋.

### 2026-09-23 14:10 · Claude · Codex 교차 검토 체계 구축
- 한 일:
  - main(b000371) 점검: `AGENTS.md:25`가 가리키는 `docs/REVIEW_LOOP.md` 누락, HANDOFF 작업 로그 비어 있음 확인
  - `docs/REVIEW_LOOP.md`(검토 절차), `docs/REVIEW_QUEUE.md`(Claude 작업 R1~R8, 위험도 순) 작성 → `cf62024`로 main 반영
  - Claude Code 및 OpenAI 공식 Codex 플러그인 설치, `/codex:setup` 통과(ChatGPT 로그인, review gate off)
- 연결 방식: claude.ai 대화 ↔ Codex는 HANDOFF·GitHub 경유, Claude Code ↔ Codex는 플러그인(`/codex:rescue`, `/codex:review`)으로 직접
- 변경 파일: `docs/REVIEW_LOOP.md`, `docs/REVIEW_QUEUE.md` (코드 변경 없음)
- 테스트: 해당 없음(문서만)
- 비용 규칙:
  - Claude는 Pro 구독 로그인, Codex는 ChatGPT 로그인만 사용
  - `ANTHROPIC_API_KEY`·`OPENAI_API_KEY`를 PC 환경 변수에 두지 않음(있으면 API 요금 청구). 모미 서버 키는 Cloudflare 비밀값에만 둠
  - Claude 사용량 추가 구매(Usage credits)·Codex 크레딧 구매 금지, 한도가 차면 초기화될 때까지 대기
  - review gate는 off 유지, Codex 검토는 대기열 항목 1개씩
  - `npm test`는 유료 API를 부르지 않음(`voice_command_backend.test.js`는 소스 문자열만 검사)
- 남은 위험:
  - `agent/codex-claude-sync` 브랜치는 main과 크게 어긋난 옛 브랜치라 사용 금지
  - R1 사전 점검 의심: 상단 순매출(`Revenue.jsx:173, 185~186`)과 선생님별 매출(`finance.js:184`)의 필터가 다름. 주석(`Revenue.jsx:310·418`, `finance.js:221`)은 둘이 "정확히 일치"한다고 주장
- 다음에 할 일: Codex가 R1 검토 → HANDOFF에 기록 → 사용자가 업로드 → Claude가 교차 확인

### YYYY-MM-DD HH:MM · 도구(Codex/Claude Code) · 한 줄 요약
- 한 일:
- 변경 파일:
- 테스트: (명령어 → 결과)
- 남은 위험:
- 다음에 할 일:

### 2026-09-28 · Codex · momgagym-cms ↔ nutrition-cms 연동·데이터 사용 코드 점검
- 한 일: CMS의 연결 발급/교환, 회원 API, 교사 API 및 Firestore 조회 경로와 최소 저장 필드를 읽기 전용으로 추적.
- 발견: `functions/_shared/nutritionEligibility.js`에서 이용권 확인할 때마다 `payments`를 `__mid`로 최대 200건 읽고 회원·설정 문서도 조회함. 회원 앱의 세션 확인과 요약 저장에서 이 검증이 각각 실행됨. 데이터 재전송을 막는 일별 문서 덮어쓰기는 확인됨.
- 변경 파일: 없음(이 항목만 작업 잠금 기록).
- 테스트: `npm test -- --run` 실행 실패 — Vitest/esbuild가 상위 `../../..` 접근 거부로 Vite 설정 파일을 해석하지 못함. 빌드 미실행.
- 남은 위험: nutrition-cms 체크아웃 및 배포 환경 변수·실기기 접근 불가로 클라이언트 API 경로/비밀키/Firebase 프로젝트 일치와 실제 왕복은 미확인.
- 다음에 할 일: 사용자가 nutrition-cms 작업공간과 Cloudflare 설정을 열 수 있을 때 클라이언트 요청 경로·환경 설정을 대조하고 실기기 연결/저장/조회 확인. 이용권 조회량 최적화는 별도 회귀 검증 필요.

### 2026-09-28 · Codex · 영양 연동 Firestore 조회량 절감
- 한 일: Firestore REST GET/동등조건 조회에 필드 마스크·필드 선택·정렬 옵션을 추가하고 영양 연동 조회에 적용.
- 변경 파일: `functions/_shared/firestoreRest.js` — 선택 필드/정렬/문서 마스크 지원. `functions/_shared/nutritionEligibility.js` — 결제에서 만료 계산에 필요한 필드만, 설정 문서에서 계산 관련 4필드만 읽음(최대 200건 limit은 유지해 판정 의미 불변). `functions/api/teacher-nutrition.js` — CMS 영양 탭 요약을 최신 날짜순 7건만 읽고 화면에 필요한 요약 필드만 전송. `src/__tests__/nutrition_link_shared.test.js` — Firestore 필드 마스크 및 제한/선택/정렬 쿼리 검증 2개 추가.
- 테스트: 관련 테스트 `npm test -- src/__tests__/nutrition_link_shared.test.js` → 13/13 통과. 전체 `npm test -- --run` → 3071/3084 통과, 실패 13(기존 기준선 11개 외 시간초과 등 2개; 통과 수는 `.github/test-baseline.json` minPassing 3059 이상). `npm run build` 성공(기존 chunk 크기 및 중복 Firebase 동적/정적 import 경고). `git diff --check` 통과.
- 남은 위험: Firestore 실쿼리/배포/실기기 왕복 미확인. 영양 요약의 최근 7일은 이제 서버에서 날짜 내림차순으로 선택. 전체 실패 수가 HANDOFF의 과거 11개 기준보다 2개 더 나와, 두 항목이 환경성/일시성인지 추후 재확인 필요.
- 다음에 할 일: 업로드 전 Cloudflare Pages에서 함수 배포 후 CMS 영양 탭의 최근 날짜·화면 표시 및 영양 앱 연결/기록 왕복 확인.

## 2026-10-20 자세·움직임 패턴 참고 패널
- `core/patternInsights.js`(패턴 7종, 출처·근거수준 포함) + `menus/PatternInsightPanel.jsx`. 자세·보행·점프·스프린트·ROM 리포트에 ProblemFocusPanel 아래 삽입.
- 지표가 주의/위험일 때만 표시, 진단 문구 없음, '트레이너 확인용'. 쪽수는 책 텍스트 기준 ±1쪽 오차 가능.
- unifiedReport 자세 기준을 POSTURE_THRESHOLDS로 통일(머리 25/45, 어깨 8/18, 골반 13/20), measure-topics core 동기화.
- 미사용 결정: 척추 번호별 장기·질환 표(근거 미확인). 근막은 '참고 연결(근거 약함)' 한 줄로만(Myers 책 스스로 임상 경험 기반 가설이라 명시).
- 테스트 3259/3259, 빌드 통과.

## 2026-10-20 스쿼트·서기·VBT 근거 점검(값은 변경 없음)
- 스쿼트(`squatBiomechanics.js` SQUAT_TUNING): 깊이 15/30°, 상체기울기 25/35°, 무릎외반 10/15°, 골반기울기 5/10°, 팔처짐 20/35° 등은 코드 주석 그대로 '실측 데이터 보정 전 시작 기본값'. NASM 교정운동(과활성·저활성 표)은 정성 기준이라 각도 수치 근거 없음. 책에서 수치로 확인한 것은 착지 점검표(무릎굴곡 30°·45°, 발 회전 30°)뿐이며 스쿼트 기준과는 다른 검사.
- 한발서기(`singleLegStance.js`): 목표 30초/최소 10초/주의 20초는 출처 미확인. Magee 12장 표의 '한발서기 ≥45초(눈 뜸·감음)'는 무릎 손상 후 기능수행검사 통과 기준이라 일반 성인 기준으로 쓰기엔 맞지 않음 → 값 변경 보류.
- VBT 속도저하 15/30%: 출처 미확인(현장 통용값).
- 결론: 위 항목은 '근거 약함'으로 유지, 센터 실측 데이터로 보정 예정(미결정).

## 2026-10-20 웹 근거 확인(값 변경 없음, 제안만)
- 한발서기: Springer 2007 규준(건강 성인 n=549, 눈 뜸, 3회 중 최고, 45초 상한) 평균 18~39세 44.7초, 40~49 41.9, 50~59 41.2, 60~69 32.1, 70~79 21.5, 80+ 9.4. 눈 감음은 15.2/12.7/8.3/4.4/3.1/1.9. 표의 괄호값은 SE로 표기돼 있으나 SD로 보임(원문 확인 못 함). 현재 코드 목표 30초는 60대 평균 수준 → 연령별 기준 도입 제안.
- VBT 속도저하: Pareja-Blanco 2017(남성 22명, 스쿼트 8주) 20% vs 40%: 1RM 증가 비슷(18.0 vs 13.4%), CMJ는 20%가 우세(9.5 vs 3.5%), 비대는 40%가 우세한 부분 있음. 15/30% 구간을 직접 뒷받침하는 값은 아님 → 20%·40% 부근으로 재설정 검토.
- 무릎 외반(2D FPPA): 활동적 여성 17명 드롭점프 평균 10.3°(SD 1.9), 7~13° 범위, 13° 초과를 과도로 분류(IJSPT). 과제·각도 정의가 앱 kneeValgusDeg와 다를 수 있어 직접 적용 보류.

## 2026-10-20 한발서기 연령별 기준 + VBT 속도저하 20/40%
- `singleLegStance.js` `holdThresholdsForAge(age)`: 나이 미상·60대까지 기존 30/20/10초 유지, 70대 이상은 Springer 평균/30 비율로 하향(설계 판단, 논문 컷오프 아님). 평균은 참고로 리포트에 표시. `StanceAnalysisHub`가 회원 birthDate/age로 전달, 리포트에 `holdThresholds` 저장.
- 이미 저장된 옛 리포트는 holdThresholds가 없어 기존 30초 기준으로 표시됨.
- unifiedReport·measure-topics: VBT 속도저하 good 0~20 / warn 0~40 (Pareja-Blanco 2017). 라이브 HUD(10/20%)와 barbellBiomechanics 대역(10/20/30)은 별도 해석용이라 변경 안 함 → 추후 통일 검토.
- 테스트 3263/3263, 빌드 통과.

## 2026-10-20 VBT 속도저하 기준 통일(근거 기반)
- 근거: 속도저하 비교 연구 종합(Frontiers Physiol 2022: ≤20%가 힘·점프에 유리), Włodarczyk 2021 리뷰(10~20% 신경근 적응), Pareja-Blanco 2017(20 vs 40%: 점프는 20%, 근비대는 40%가 일부 유리). 30%는 근거 없는 중간값이라 폐기.
- 통일 기준: ≤10% 신선 / ≤20% 힘·파워 / ≤40% 근비대 쪽 / >40% 피로 누적. `barbellBiomechanics.js` velocityLossBands, `unifiedReport.js`(20/40), 측정 중 HUD(10/20) 모두 이 틀과 일치.
- 한계: 표본 작음, 근비대 직접 근거는 단일 연구 → 참고 기준.
- 추가 조사(변경 보류): ROM 건강 남성 30~40세 평균(Roaas & Andersson 1982; 고관절 굴곡 120.3°, 신전 9.4°, 외전 38.8°, 내전 30.5°, 내회전 32.6°, 외회전 33.6°, 무릎 굴곡 143.8°, 발목 배측굴곡 15.3°, 저측굴곡 39.7°, 수동·각도계·5° 단위, 좌우차 유의 없음). 보행 무게중심 수직 변위 정상 걷기 키의 2.16%, 빠른 걷기 2.20%(52명, 21~31세, 마커 기반). 현재 걷기 양호 2.5~5.0%(어깨~발목 길이 대비)는 상한이 느슨해 보임 → 조정 여부 결정 필요.

## 2026-10-20 보행 근거 재점검(값 변경 없음)
- Neumann Kinesiology 3판 15장(책 p.658 표 15.1·15.2, p.671~672): 걷기 케이던스 실험실 평균 110.8~119.6 steps/min(SD 약 6~8), 야외 평균 1.87 steps/s(약 112), 걷기 속도 약 1.37~1.46 m/s, 보폭폭 8~10cm, 입각기 약 60%, 무게중심 수직 변위 약 5cm·좌우 약 4cm(성인 남성 평균 속도) → 앱 걷기 케이던스 100~130, 입각 55~65%는 책과 일치.
- 입각기: Kirtley는 흔한 62%보다 60% 전후가 맞다고 봄(회귀 약 59% @1.5 m/s); 연구별 59.3~63.6%, SD 약 2~4%p → 55~65% 범위는 타당.
- 수직 변위: 책 약 5cm(남성) vs 마커 연구 키의 2.16%(약 3.7cm @170cm, 21~31세 52명). 골반(천골) 마커는 분절법과 차이 없음(Saini 1998, 여성 25명). 앱 양호 2.5~5.0%(어깨~발목 길이 대비)는 상한 5.0%=약 6.6cm로 느슨함 → 상한을 약 4%(≈5cm)로 낮추는 안 검토 필요.
- 미확인: 달리기 상하 진폭 6~9cm(러닝 가이드 통용값, 논문 확인 못 함), 러닝 케이던스 영향 리뷰(PMC12440572)는 접근 차단.

## 2026-10-20 걷기 상하 움직임 조정
- 걷기 양호 2.5~5.0% → 2.5~4.0%, 주의 1.5~6.5 → 1.5~5.5 (근거: Neumann 15장 약 5cm, 마커 연구 키의 2.16%). `gaitMode.js`, measure-topics core, 테스트 동기화.
- 방침(대표님 결정): 근거가 애매하거나 부족한 항목은 측정 데이터 수집 후 보완·보강. 이상 보행·러닝 패턴, 스쿼트 정면/측면 항목 확장은 현재 구현 범위 점검만 하고 코드 변경은 보류.

## 2026-10-20 스쿼트 표시 전용 지표 추가(판정 미연결)
- `squatJointAngles.js`: 정강이 기울기, 대퇴 기울기, 정강이/대퇴 길이 비율, 바(손목) 편차, 무릎-발 정렬(좌/우), 몸 중심선, 좌우 무릎 높이 차. 라이브 화면(`SquatLiveAnalysis.jsx`)에 라벨로 표시.
- `squatBiomechanicsTracker.js`: 반복마다 최댓값(비율은 평균)을 `observation`으로 시행에 저장 → 리포트 시행 데이터에 보존(`judgeTrial` base). 판정·점수에는 영향 없음(테스트로 확인).
- 방침: 센터 측정 데이터가 판정에 쓸 만큼 쌓이면 분포(백분위)와 문헌을 근거로 기준을 정해 판정에 연결. 2D 영상 값이라 카메라 각도·거리 영향 있음. 바 편차는 오버헤드 스쿼트에서 손목 위치를 바 대용으로 쓴 값(실제 바 아님).
- 테스트 3269/3269, 빌드 통과.

## 2026-10-20 바벨 기울기(표시·데이터 축적용)
- `core/barbell.js` `barTiltDeg`(양 손목선의 수평 대비 각, 손목 하나라도 안 보이면 null), `summarizeBarTilt`(평균·최대 절대값, 부호 있는 중앙값). `LiftingMeasure`가 기록 중 회전 보정 좌표로 누적 → 결과 `barTilt`, `BarbellLiftingHub` extra에 저장, `LiftingReportDashboard`에 "바 기울기(참고)" 카드.
- 판정·점수 미연결(기준 근거 없음). 정면 촬영 기준, 손목은 실제 바의 근사. VbtMeasure·OneRMEstimate는 미적용.
- 테스트 3273/3273, 빌드 통과.
- (추가) 바 기울기: 정면·후면(framingGuide orientation 'front') 촬영에서만 표본 누적, 측면은 제외. 정면/후면 구분은 자세 인식으로 불가 → 부호는 화면 기준. 테스트 3274.

## 2026-10-20 상하 움직임 비현실 값 제외(주제 후보 집계)
- Actions 시험 실행에서 걷기 상하 움직임 중앙값 9, 달리기 23.9가 나옴(기준 2.5~4 / 4.5~7.5) → 단위·측정 오류 의심. `scripts/measure-topics/core.mjs`에 bounds(걷기 0~8, 달리기 0~15)를 두어 집계에서 제외. 원본 기록은 삭제하지 않음(삭제는 대표님이 CMS에서 직접).

## 2026-10-20 주제 후보 신뢰도(표본이 쌓일수록 상승)
- `scripts/measure-topics/core.mjs`: 후보마다 `confidence`(등급 low n<5 / mid 5~19 / high ≥20, 범위 밖 비율 95% Wilson 구간) 추가, 신뢰도 높은 후보를 앞에 정렬. 등급 경계는 관례 기반 설계값.
- `aggregate.mjs`: 로그에 신뢰도·구간 표시. write 시 표본 5명 미만(low)은 Notion에 쓰지 않음(제목은 그대로라 중복 방지 로직 영향 없음).
- 테스트 3280/3280.

## 2026-10-25 — 1RM 저장·적용 실패 수정 (claude/onerm-save-fix-20261025)
- 원인: `AiMeasureHub.handleSave` 가 바벨(1RM·VBT)·스탠스·스쿼트 저장 실패를 alert 로 삼키고 undefined 반환 → 호출부 persist 가 "저장 성공"으로 오인, 리포트로 넘어가 기록 유실. 또한 이 3종은 sanitize 를 안 거쳐 undefined 필드가 있으면 Firestore setDoc 이 거부.
- 수정: 위 3종도 sanitizeReportPayload 적용 + 실패 시 throw(호출부 error 배너·재시도).
- 영상: 정책상(storagePolicy.videoStored:false, 회원 영상 PC 로컬) Firestore 저장 안 함. 리포트 화면 메모리에만 존재 — 실기기 확인 못 함.
- 테스트 3282/3282, 빌드 통과.

## 2026-11-12 — AI분석 15번 심폐지구력(VO2max) 추가 (feat/cardio-vo2max, Claude)
- 새 파일: `core/fitnessMachineBle.js`(FTMS Rower/Indoor Bike/Cross Trainer + Cycling Power 해석·연결, 표준 아닌 장비는 서비스 목록 안내), `core/cardioTest.js`(테스트 정의·설명, 1초 기록, 요약, 참고 추정, 누적 보정), `menus/CardioTestMeasure.jsx`(15번 화면).
- 추정: 로잉 2000m → Hagerman(Concept2 파워식), 에어바이크 Åstrand 6분(125~170·5/6분 차 ≤5), 단계 테스트 → 심박-와트 직선 연장 최대파워(+바이크 ACSM 사이클식). 스키·트레드밀·클라이머는 기록만. 전부 "참고 추정 + 신뢰 A/B/C + 이유" 저장, 판정 없음.
- 누적: 개인 최대심박(실측 최고 > 220-나이면 교체), 같은 회원·장비 단계 테스트 점 180일 풀링, 트레이너 입력 실측 VO2max로 보정계수(중앙값).
- 저장: ai 세션(menu 'cardio', kind 'cardio_test')에 1초 원본(hr/w/cad/dist, 최대 3600초) 포함. 허브 `isCardio` 분기(alert 없이 세션 반환, 실패 전파). 이력 '심폐지구력' 표시, 음성 키워드 'cardio'.
- 기존 테스트 2개("timer가 맨 끝")를 15번 순서에 맞게 갱신.
- 테스트 276 파일 / 3,407 통과(기준선 3,282 이상, 새 실패 0), 빌드 통과.
- 확인 못 함: 실제 KeyTec·Overmax 장비가 FTMS 표준인지(실기기 연결 미시험), 에어바이크 와트 정밀도.

## 2026-11-12 — 15번 바이크 장비 신호 미수신 수정 (fix/cardio-bike-ftms, Claude)
- 현장 확인: 스키(Overmax)·로잉(KeyTec) 실기기 연결·수신 정상. 바이크(KeyTec)는 심박만 오고 와트·rpm·거리 없음.
- 원인 추정: KeyTec 콘솔 FTMS 안에 Rower/Indoor Bike 데이터 칸이 함께 있을 때 첫 칸(Rower)만 구독. `fitnessMachineBle.js`가 이제 있는 데이터 칸 전부(+Cycling Power)를 구독, 값이 오는 칸의 종류를 데이터에 실음.
- `CardioTestMeasure.jsx`: 바이크 신호가 오면 장비 카드 자동 전환(준비 화면), 연결 후 8초 무신호 경고(신호 칸·서비스 목록 표시), 측정 중 장비 숫자 없음 안내. 저장 기록에 characteristics·detectedKind 추가.
- 테스트 276 파일 통과, 빌드 통과. 바이크 실기기 재확인 필요.

## 2026-11-12 — 대시보드 1주·1달 표시 (fix/dashboard-axis-label, Claude)
- 1주·1달 "권한 없음": 콘솔에 게시된 Firestore 규칙에 `dashboardDaily` 블록이 빠져 있었음(저장소 `firestore.rules`에는 있었음). 대표님이 콘솔에서 해당 4줄만 추가 게시(다른 규칙 변경 없음). 콘솔 규칙엔 여전히 `linkCodes`·`nutrition*` 블록은 없음(영양앱 연동 시 게시 필요).
- 매출 그래프 축 금액 잘림: `MiniLineChart` 왼쪽 여백(46px)에 "1,075,200원"이 안 들어가 "75,200원"으로 보임 → `wonShort`(만/억 단위) 축 표시. 데이터·합계 계산은 정상이었음.
- 테스트 277 파일 / 3,411 통과, 빌드 통과.
## 2026-11-12 — 15번 바이크 페이스 표시 (fix/cardio-bike-pace, Claude)
- 현장 확인: KeyTec 에어바이크 실기기 와트·rpm·거리·심박 수신 정상(PR #37 효과). 페이스만 "-".
- 원인: FTMS Indoor Bike Data는 페이스가 아니라 속도(km/h)를 보냄. 화면은 /500m 페이스만 읽었음.
- 수정: `CardioTestMeasure.jsx` 바이크일 때 속도로 /1km 페이스(3600/km/h) 표시(콘솔과 같은 단위).
- 테스트 276 파일 / 3,410 통과, 빌드 통과.

## 2026-11-24 — 트리플/크로스오버 홉 · PRS · 시니어 기능 테스트 (feat/hop-senior-prs-1124, Claude)
- 점프 6번: `thop`(트리플 홉)·`chop`(크로스오버 홉) 추가(수평 엔진 3연속, 도약별 거리·무효 사유 저장, 저장 차단 없음).
- 신체정보 1번: 회복 느낌 PRS(0~10) 입력(4 이하 주의, 오늘 컨디션 연동). RPE는 적용 안 함. MemberDetail 입력폼은 미변경(표시만).
- 시니어 13번 신설(그룹 `senior`; 비교·영상·녹화·초시계는 14~17번으로 이동): 30초 의자 일어서기(CDC STEADI)·5회 일어서기(Bohannon 2006)·TUG(12초). 규준은 등록정보 나이·성별, 혈압은 최근 신체기록.
  - 측정자 입력형(횟수 탭·카운트다운·초시계)이 기본, 카메라 자동 카운트는 선택(`seniorAutoCounter.js`). 심박 밴드·메트로놈 연결. 자동값은 측정자가 확인·수정, 원본은 `auto`에 함께 저장.
  - 기록 kind `senior_test`(menu `senior`), 종합분석 분류 `measureSubtype`(테스트별), momiService·crossMeasureContext·unifiedReport·researchData·measureHistory·Report.jsx·음성 키워드 등록.
- 혈압(2026-11-25 출처 확인): 보류=안정시 수축기 >200 또는 이완기 >110(ACSM 운동검사 기준·ACC/AHA 운동부하검사 지침, 상대적 금기), 알림=수축기 ≥180 또는 이완기 ≥120(Mayo/MSD 고혈압 위기 수치). 통증·어지럼은 센터 안전 확인.
- 1RM(2026-11-25): 영상측정 후 기록 확인 단계(BarbellLiftingHub)에서 반복 횟수 ±수정 → 1RM·도전기록 재계산, 자동값은 `repsAuto`·`repsAdjusted`로 함께 저장(`core/oneRmRepAdjust.js`).
- 미확인: 카메라 자동 카운트 실기기(S23·키오스크) 검증, 5회 일어서기 자동 시작 시점(측정 시작 버튼 기준).
- 테스트: 기존 실패였던 `momi_voice.test.js:119`는 onend 앞에 진단 로그 한 줄이 생겨 120자 검사창을 넘긴 것(동작 문제 아님) → 창을 300자로 넓혀 해결. 허브 분기 정규식 테스트 2건은 isSenior 허용으로 갱신. 전체 통과, 빌드 통과.

## 2026-11-25 — 시니어 카메라 전체화면화·컨디션 버튼 (feat/senior-camera-stage-1125, Claude)
- 실기기(S23) 확인: 자동 카운트 화면이 작은 박스+레터박스로 보이고 바닥만 비쳐 쓸 수 없었음 → 기존 측정과 같은 `CameraStage` 전체화면으로 교체, 스켈레톤 ON/OFF 토글·인식 상태(✓ 인식됨/⚠ 몸이 안 잡혀요)·화면 회전 포함. OFF 여도 카운트는 계속.
- 신체정보 1번: 피로도(1~5)·통증 NRS(0~10)도 PRS처럼 버튼 선택(다시 누르면 해제).
- 카메라 자동 카운트의 실제 인식 정확도는 아직 실기기에서 못 봄(앉음/섬 문턱 0.35/0.7).

## 2026-11-25 — 회원상세 컨디션·수면·PAPS 탭 (Claude)
- #83: 회원상세 신체정보 폼에 PRS 추가, 피로도·통증 버튼식.
- #84(feat/sleep-condition-1125): 수면 컨디션 1~5 + 수면시간(기록 전용). 2 이하 주의는 참고용 시작값(공인 기준 아님). 신체정보·회원상세·추이·모미·종합분석 반영.
- 싱글 홉은 이미 7번 한발멀리뛰기(SHJ-F)와 같은 검사이고 좌우비(LSI)도 있음 → 이름만 병기(`jumpTypes.js` shjf).
- PAPS 14번 신설(그룹 `paps`; 비교·영상·녹화·초시계는 15~18번으로 이동): 팔굽혀펴기(무릎 방식 별도 추이)·윗몸말아올리기·윗몸일으키기 1분·사이드스텝 20초·오래매달리기·턱걸이·앉아윗몸앞으로굽히기·악력.
  - 측정자 입력형(횟수 탭·카운트다운·초시계·메트로놈). **등급 판정 없음**(학년·성별 기준표 미확인) — 값 저장·회차 비교만. 기준표 확인 시 `papsTests.js evaluatePapsTest` 에만 추가.
  - 기록 kind `paps_test`(menu `paps`), 종합분석·이력·Report.jsx·음성('PAPS','팝스')·researchData 등록.
  - 미구현: 카메라 자동 카운트(2차), PAPS 등급표, 심박 연동.
- 테스트: 전체 통과, 빌드 통과(허브 분기·메뉴 번호 테스트 기대값 갱신).

### 2026-11-25 — 모미 통합가이드 보완 + PAPS 자동카운트·심박 (Claude)
- 모미: 오류 사유 구체화(키 없음/한도/모델), 모델 404 시 대체 모델 재시도, 모델 미응답에도 규칙 기반 통합가이드 항상 표시, 시니어·PAPS 기준 설명(criteria) 전달. 실제 원인은 화면 오류문 확인 필요(ANTHROPIC_API_KEY·일일 AI 한도·MOMI_MODEL).
- PAPS: 시니어 탭과 같은 카메라(CameraStage)·심박 밴드 연결. 자동 카운트(core/papsAutoCounter.js: 팔굽·턱걸이·윗몸·옆으로뛰기), 자동값은 참고용·측정자 확인값 저장. 나이·성별·학년·키·몸무게는 회원정보에서 자동.
- PAPS 학년·성별 등급표는 확인 못 함(이미지/PDF) → 판정 미적용. 실기기 임계값 검증 필요.
- 테스트 3871 통과, 빌드 통과.
- PAPS 등급 자동 산출: core/papsNorms.js(초4~6·남녀, 윗몸말아올리기·앉아윗몸앞으로굽히기·악력). 표는 대표님 제공본이라 공식 원문 대조 전(unverified) — 틀린 칸은 이 파일 숫자만 수정. 초1~3·중고·그 외 종목·BMI는 판정 안 함. 레코드에 grade/gradeSource 저장.
- 제자리멀리뛰기(SBJ) 리포트에 PAPS 초4~6 등급 카드(JumpReportDashboard `PapsLongJumpGrade`, 표는 papsNorms.js `standlong`). 학년은 회원 grade, 없으면 카드에서 선택(화면 표시만).
- 12번(필드) 심폐에 스텝테스트(퀸스칼리지, McArdle 1972)·6분 걷기(ATS 2002 절차, Enright&Sherrill 1998 예측거리 %) 추가(core/cardioTest.js `field_step`·`field_6mwt`). 출처 확인한 식만 사용, 6MWT 정상 하한(LLN)·등급 컷오프는 확인 못 해 넣지 않음. 6MWT 는 키(statureCm) 입력 필요, 40~80세만 예측거리.
- 모미 통합가이드 "분석 결과를 만들지 못했습니다"만 뜨던 문제: 모델 호출은 200인데 글이 빈 경우였음 → 대체 모델 1회 재시도, 그래도 비면 502(MOMI_EMPTY, 종료 사유·모델 표시)로 돌려 화면이 규칙 기반 가이드를 보여 줌(functions/api/momi.js).
- 스텝테스트에 18번 메트로놈(TimerTool `Metronome`) 연결: 성별로 박자 자동(여 88·남 96), 측정 시작 시 자동 재생·종료 시 정지(`setBpm` 명령 추가). 6분 걷기에 30m 편도 카운터 추가 → 끝나면 거리 칸 자동 채움. PAPS·시니어는 이미 18번 메트로놈·심박 밴드 사용 중. 실기기 소리·자동 재생 확인 필요.

### 2026-11-25 — PAPS 영상촬영 개편 + 스텝테스트 카메라 (Claude, 브랜치 feat/paps-video-1125)
- PAPS: 영상촬영이 기본(팔굽·윗몸말아올리기·턱걸이·오래매달리기·사이드스텝·좌전굴·체전굴), 악력은 선택 녹화. 카메라 영상에 스켈레톤·초시계·횟수·메트로놈 박자·인식률(HUD)을 합성해 폰에 저장(`core/measureRecorder.js`, `saveVideoToPhone`). 서버 업로드 없음.
- 1분 윗몸일으키기 삭제(윗몸말아올리기만). 체전굴 `standbend` 추가(등급표 없음, 값·변화만). 사이드스텝은 PAPS 안에 두고 선 사이 거리(cm) 필수 입력(5번으로 옮기지 않음 — 대표님 확인 필요).
- 설명 보강: 종목마다 촬영 위치·카운트 기준·"확인된 기준"/"확인 못 함"을 화면에 표시(`PAPS_TESTS[id].camera/countRule/verified/unverified`). 확인된 것은 앉아윗몸앞으로굽히기 자세(발바닥 밀착·무릎 펴기·양발 5cm 이내·무릎 굽히면 재검사·cm)뿐. 팔굽 각도·윗몸말아올리기 박자·오래매달리기 자세·체전굴 절차는 원문 확인 못 함.
- 리포트: 등급은 초4~6 표 종목만, 그 외(성인 포함)도 같은 리포트에 평가 문장(`papsEvaluationText`)·직전 대비 변화·인식률·영상·조건(거리·박자)이 나옴. 종합분석(crossMeasureContext)은 `evaluationText` 사용.
- 메트로놈(18번 `Metronome`)에 `onBeat`/`onState` 콜백 추가. PAPS는 선택 사용, 박자가 영상 HUD에 표시.
- 스텝테스트(12번 필드 `field_step`): 옆모습 카메라로 골반 높이 사이클 카운트(`core/stepCycleCounter.js`)·스켈레톤·인식률·영상 녹화(`menus/StepCameraStage.jsx`). 카운트는 참고용이며 스텝 점수 계산에는 쓰지 않음. 기록에 `stepCounter` 저장.
- 테스트 3900 통과, 빌드 통과. 미검증: 실기기 카메라 인식·문턱값(팔굽 100/150°, 턱걸이 75°, 말아올리기 20°, 스텝 폭 0.12), 녹화 영상 재생, PAPS 등급표 원문 대조.
- (추가) 나이스 PAPS 사용자매뉴얼 v1.11 반영: 입력 범위(팔굽 0~150 정수·윗몸말아올리기 0~200 정수·악력 0~200·좌전굴 −40~50cm)를 벗어나면 저장은 하되 '확인 필요(무효)'로 표시. 오래매달리기·턱걸이·사이드스텝·체전굴은 필수평가 종목에 없어 공식 기준·등급 없음(보조 측정)으로 표시. 노션 PDF(실시 안내)는 이 환경에서 받지 못해 미반영 — 파일을 직접 올리면 박자·자세 기준 반영 예정. 테스트 3902.
- (추가2) 경기도교육청 2025 체력증진 계획 PDF·kacep PAPS 교재에서 확인: 윗몸말아올리기 3초에 1회 신호음·무릎 90°, 팔굽혀펴기 팔꿈치 90°·가슴-바닥 15cm(남 봉 10cm). papsTests verified/unverified 갱신.

### 2026-11-25 (추가3) PAPS 등급표를 공식 값으로 교체
- `src/ai-measure/core/papsNorms.js`: 학교건강검사규칙 별표 4(2025.3.10 개정) 초3~고3 남·여. 종목 curlup·pushup(중고 남)·pushupKnee(중고 여)·sitreach·grip·standlong. 이전 '대표님 제공 표'는 공식 값과 달라 전부 교체(예: 초4 남 윗몸말아올리기 1등급 40→80회).
- `papsTests.js` evaluatePapsTest: 팔굽혀펴기는 남=pushup, 여=무릎대고(variant 'knee')=pushupKnee. 방식이 안 맞으면 등급 없음. `buildPapsRecord`가 variant 전달.
- 원본: .hwp/.hwpx 2종(초3~6은 서로 일치 확인). 중·고 값은 .hwp 파싱 — 원문 대조 권장. 성인(국민체력100) 등급은 미적용(웹 전사 값이라 미검증).

### 2026-11-25 (추가4) PAPS 재점검
- 메트로놈 최저 20BPM(슬라이더·±5·음성명령·프리셋 20). 윗몸말아올리기 선택 시 20BPM 자동 설정(PapsTestMeasure, papsTests.metronomeBpm).
- 별표 3 원문(8b26286c.hwp)으로 윗몸말아올리기(3초 1회, 손바닥으로 무릎 감쌈, 간격 이탈 첫 1회 제외·2회째 종료)·팔굽혀펴기(봉 30cm, 가슴 10cm/15cm)·앉아윗몸(2초 유지, 2회 중 높은 값)·악력(오른-왼 각 2회, 0.01 올림) 설명을 공식 문구로 교체.
- 악력 입력 순서를 오른-왼-오른-왼으로 변경. 여 무릎대고 팔굽혀펴기 기준 문구 버그(papsNormId)·종합분석에 4~5등급 확인 신호 추가.
- 미확인: 실기기 카메라 임계값, 신호음 간격 이탈 자동 판정(측정자 판단), 성인(국민체력100) 등급 — 외부 사이트 열람 승인 필요.

### 2026-11-25 (추가5) 성인 국민체력100 항목별 기준
- `core/adultNorms.js`: 체력컷(pregrade.kr) 연령·성별 18페이지(확인일 2026-11-14)에서 앉아윗몸앞으로굽히기·상대악력·제자리멀리뛰기 1~3등급 값. 3등급 값은 사이트 '3등급 기준표'와 대조 일치. 누리집 원본과 직접 대조는 못 함.
- PAPS 탭: 학년이 없고 19~64세·성별이 있으면 앉아윗몸·악력(상대악력=악력÷체중×100, 체중 필요)을 항목별 기준으로 판정(`adultLevel`). 종합 1~6등급은 전 종목 측정이 필요해 내지 않음. 제자리멀리뛰기(7번 탭) 성인 카드는 아직 미연결.
- 상대악력 산식(최고값 vs 좌우 평균)은 확인 못 함 — 앱은 최고 기록÷체중.

### 2026-11-25 (추가6) 자세 리포트: 현재 상태 통일 + 근육 경향 개인화
- `postureResultSheet.js`: 항목에 `judged`(검증 기준 유무). 거북목·어깨/골반 높이차만 단계 판정, 굽은 등·몸통기울기·플럼라인·Q각은 level null(기록). `side`(정면 값일 때만 높은 쪽), `overallSheetLevel`.
- `muscleAtlas.js` `ITEM_ATLAS`/`atlasForItems`: 부위 고정 12근육 대신 판정된 항목별로 근육·원인·좌우를 뽑음. `PostureResultSheet.jsx MuscleBodyMap`이 사용.
- `PostureReport.jsx` '현재 상태': 결과시트와 같은 판정 항목의 최고 단계 + 근거 목록 + '참고(기준 없음)'. 기존 규칙엔진 `analysis.status`는 표시에 쓰지 않음.
- 미정리: `postureClinical.js` 부위별 진단·Top3는 기존 보수적 기준(굽은 등 15/25° 등) 그대로라 '어깨·등 위험'이 남을 수 있음 — 대표님 결정 대기.

### 2026-11-25 (추가7) 부위별 진단·Top3 단계 통일 + 근막경선 설명
- `postureClinical.js`: 단계는 검증 기준 있는 값(거북목·어깨/골반 높이차)만. 굽은 등·무게중심·플럼라인·무릎 신전각·하지 정렬·Q각은 `measured[].reference=true`로 값만 표시, 발·다리 부위는 `LEVEL.reference`('참고(기준 없음)'). 관련 테스트 6개를 새 동작으로 수정.
- `muscleAtlas.js` `FASCIA_LINES`/`fasciaForItems`: 판정 항목별 근막경선(Myers) '같이 확인할 곳' 설명 + 근거 한계 문구(Wilke 2016, Krause 2016). `PostureResultSheet.jsx`에 표시.

### 2026-11-25 (추가8) 보폭 비율 오류 수정 + 5번 왕복달리기 보행 지표
- `gaitBiomechanics.js` strideToHeight: 부동소수 잡음 제거(toFixed(2)), 3배 초과·비정상은 null. stepWidthPct도 300% 초과 null. `GaitReportDashboard.jsx`는 toFixed(2) 표시.
- `SprintLiveAnalysis.jsx`: 측면 포함 모든 촬영에서 GaitCycleTracker/AngleAccumulator/BiomechAccumulator/RunMechanicsTracker 누적 → `metrics`에 케이던스·입각/유각·몸통기울기·무릎·보폭·접지/체공 저장. 임상 플래그(후면/정면)는 기존대로 depth에서만.
- `SprintReportDashboard.jsx`: '보행 지표(참고)' 패널 + RunMechanicsCard(구버전 기록은 숨김).
- 실기기 검증 못 함(왕복 구간 방향전환이 케이던스·입각 비율에 섞임 → 참고용).

### 2026-11-25 (추가9) 리포트 목록 중복·스프린트 상세 연결
- 원인: `Report.jsx` DETAIL_SESSION_MENUS에 'sprint' 누락 → 5번 측정 1회가 저장 리포트 + 세션(키 나열 화면) 2건으로 표시. 스프린트 기록이 GaitReportDashboard로 열리던 것도 수정(SprintReportDashboard 연결, 같은 testKey의 직전 기록과 비교).
- gait 분류(`Report.jsx`, `AiMeasureHub.jsx`, `crossMeasureContext.js`)에서 sprint/agility/jump 제외. 카드 제목에 종목명(5m 왕복 달리기 평가) 표시.
- 이미 저장된 과거 기록은 그대로 두고 표시만 바뀜. 실기기 검증 못 함.

### 2026-11-25 (추가10) 측정 전 걷기/달리기 구분
- `gaitMode.js` resolveGaitMode(cadence, explicit): 명시 선택(walk|run) 우선, '자동'이면 기존 케이던스 구분. 기준범위 함수·점수·비교·세부분류가 `metrics.gaitMode`를 따름.
- 선택 UI: 보행&런닝(트레드밀) 카메라 화면 '자동/걷기/달리기', 5번 설정 줄. 기본 '자동'(기존 동작 유지). 실기기 검증 못 함.

### 2026-11-26 (추가) 몸통 카메라 돌림 + 고니오메타 측정 방향·쓸기 모드
- 카메라: `TRUNK`에 `T_ROTATION`(몸통 돌리기, 정면) 추가 — 어깨선 깊이(z) 기울기 − 골반선 깊이 기울기, 시작 10프레임 0점 보정(`bodyMechanics.js`). BlazePose z는 거칠어 근사값. 카메라가 비껴 있어도 골반선과 상쇄. 기준값 없음(각도만).
- 센서: `sensorTilt.js`에 측정 방향 `plane`('yz' 앞뒤 / 'yx' 옆 / 'xz' 돌림) 추가 — 중력 성분 자리만 바꿔 기존 수학 재사용. 기존 고정 공식은 폰을 세로로 댄 상태의 가쪽 굽힘·돌림을 못 쟀음(앞서 TRUNK 안내의 "가쪽 굽힘 센서 가능"은 이전 코드와 안 맞았음). 몸통·목에서 방향 선택 UI(`RomSensorGoniometer.jsx`), 방향 변경 시 0점 초기화, 저장 quality에 plane 포함.
- 쓸기 모드: `core/sensorSweep.js`(순수 계산) + `menus/RomSensorSweep.jsx`. 지점(S2·S2위15cm·T12·C7 / 돌림은 T12·T1)에서 '표시' → 구간 각도 = 위 − 아래(교재 경사계법 방식, 0점 불필요). 흔들림·가속 크면 '참고용'. 부호 뒤집기 버튼.
- 정정: 카메라 점만으로는 허리와 골반을 못 나눈다(몸통각−허벅지각 = 고관절 굽힘). 구간 분리는 쓸기 모드가 맡음.
- 교재 재확인(사진 9장): 경사계 위치 = 등허리 C7·S2 / 허리 S2위15cm·S2 / 가쪽 T1·S2 / 돌림 T1·T12(앉아 몸통을 바닥과 평행하게 숙임). 각도 정상치는 사진에 없음.
- 단순화(같은 날): 측정 방향은 선택한 움직임에서 자동(`defaultPlaneFor`, 몸통 옆→yx·돌리기→xz, 목 옆→yx), '바꾸기'로만 수동 변경. 쓸기 지점은 폰을 움직였다 1초 멈추면 자동 기록(`createAutoMarker`, 시작·취소 직후엔 움직임이 먼저 있어야 함), '직접 기록' 버튼은 보조. 목 돌림은 센서 불가 경고 표시. 쓸기 화면 중엔 일반 트래커 정지.
- 검증: `npm test` 4040/4040(347파일), `vite build` 성공. 신규 테스트 `trunk_rotation_camera`, `sensor_plane_sweep`.
- 미확인: 실기기·실카메라 검증 없음. 쓸기 정확도·부호 방향·z 기반 돌림 오차는 실측 필요. 부착 위치는 교재 경사계 위치를 폰에 옮긴 추정.

### 2026-11-28 Claude Code · 만료 정산 선택 + 빈 캐시 방어
- 만료 정산: `ExpirySettleModal.jsx`에서 '트레이너 정산' / '센터 귀속' 선택. 센터 귀속은 지급 0원·`centerAmount` 기록, 매출관리 정산 탭(관리자)에 표시. 되돌리기 기능 없음.
- `demoData.js`: `fromCache` 결과는 실패 처리, 회원·트레이너 0명 저장본은 전체 재로딩, 연결 실패 시 정상 저장본 유지.
- 검증: `npm test` 4091/4091(357파일), `npm run build` 성공. 실기기·실데이터 확인 못 함.

## 2026-11-28 — VBT 바벨 궤적 개선 (fix/vbt-trail-sleeve-1128, Claude)
- 요청: 궤적이 사라지지 않게 / 손목이 아니라 슬리브에 맞춤 / 떨림 최소화.
- `core/barTrail.js` 신규: One-Euro 필터(떨림), 슬리브 앵커(추적 끊기면 손목+오프셋), 렙 단위 궤적(렙 완료 후 유지·다음 움직임에서 새로 시작), 곡선 렌더 `drawSolidBarTrail`.
- `VbtMeasure.jsx`: 화면을 누르면 그 지점(슬리브)을 `createMultiTracker`로 추적, [슬리브 해제] 버튼. 미지정 시 기존 손목. 표시(화면·녹화) 전용 — `fusedRef.push(bar, ts)` 판정·속도는 손목 그대로.
- 이전 결정(탭 색추적 제거, "현장에서 바벨 놓침") 때문에 판정에는 쓰지 않음. 가드 테스트 `barbell_tracking_plates`를 "표시 전용"으로 조정, `oly_lift_1124` 문자열 갱신.
- 테스트 +5(`bar_trail_1128`). 기존 실패 `momi_voice.test.js:119` 외 통과, 빌드 통과. 실기기 미확인.
## 2026-12-01 — 자세 리포트 사진·뼈대 위치 고정 + Before/After 레이아웃 (fix/posture-photo-frame-1201, Claude)
- 증상: 스켈레톤 시트 4장 사진이 서로 겹침·뼈대 어긋남, Before&After 사진이 잘리고 뼈대가 엉뚱한 곳에 그려짐.
- 원인: ① 시트는 사진을 뼈대 크기에 맞춰 확대(`<image>`가 viewBox 밖으로 넘침 → A4 캡처에서 겹침) ② Ghosting은 사진을 3:4 칸에 contain으로 넣고 뼈대는 사진 전체 기준 0~100으로 그려 비율이 다르면 어긋남.
- 수정: `menus/PhotoFrame.jsx` 신규(고정 3:4 칸 + 사진 비율 그대로 맞춘 안쪽 박스, 뼈대는 같은 박스에). `PostureResultSheet.jsx` 사진 모드는 사진 전체 기준 좌표, `PostureReport.jsx` GhostingViewer를 [나란히/겹쳐보기]·Before 진하기 슬라이더·뼈대 켬/끔으로 개편. 사진 없는 뼈대만 보기는 기존 그대로.
- 테스트 +2(`posture_photo_frame_1201`). 4136 통과, 빌드 통과. 실제 회원 사진 화면은 확인 못 함.

## 2026-12-01 — VO2 원자료 표 숨김 + 보행 근육 해부도 + 보행 속도 교재 자료 (fix/vo2-raw-muscle-1201, Claude)
- VO2(cardio_test) 세션 보기에서 원자료 표(`SessionDataSheet`) 숨김. PAPS·시니어는 그대로(미결정).
- 보행 결과리포트에 근육 경향 해부도 연결: `MuscleBodyMap.jsx` 분리(자세 시트와 공용), `gaitMuscleItems(report)`. 현재 근거 있는 연결은 골반 들어짐 → 중둔근(19, Magee 14장 p.1003–1004) 하나뿐. 다른 항목은 책 근거 확보 후 `muscleAtlas.js ITEM_ATLAS`에 추가.
- 운동의 정석 보행분석 '보행 속도' 단원 자료 추가(`gaitTextbookRef.js` GAIT_SPEED_*, 카드 `gait-speed-book`): 공식, 성별·나이별 표(Bohannon 2011), 강도별 표(Murtagh 2020). 참고용이며 판정·점수에 쓰지 않음. 쪽번호는 사진에 없어 미기재.
- 테스트 +2 파일(`gait_muscle_map_vo2_raw_1201`, `gait_speed_book_1201`). 전체 통과, 빌드 통과. 실기기·저장 이미지 확인 못 함.

## 2026-12-02 — 저장 뒤 고친 거리·횟수·메모가 반영 안 되던 문제 (fix/cardio-distance-save-1202, Claude)
- 증상: 11번 심폐지구력(실내 12분 런) 측정 후 거리 기록을 입력했는데 저장본에 없음.
- 원인: `CardioTestMeasure.jsx` 결과 화면이 계산 즉시 자동 저장(`autoSavedRef`)하고, 저장 뒤 입력은 저장 버튼도 사라져 반영 경로가 없었음. 시니어·PAPS 도 저장 후 입력이 잠기지 않아 같은 구조.
- 수정: 공용 `menus/useResave.jsx`(훅+`ResaveBar`) + `core/resave.js`(`buildResavePatch`). 저장 당시와 입력이 달라지면 "수정한 내용 저장" 버튼이 떠서 같은 세션을 `aiStore.updateSession`으로 교체 저장(허브 `handleUpdate`). `updateSession`은 분석이 바뀌면 통합 리포트 사본도 다시 씀(best-effort). 대상: 11·12번 심폐지구력, 시니어, PAPS.
- 확인 못 함: 실기기에서 저장 후 재저장 동작, 다른 측정(리프팅·스탠스·스쿼트 등)의 같은 유형 문제는 점검 범위 밖.
- 테스트 +1 파일(`test_resave_1202`). 전체 통과, 빌드 통과.

## 2026-12-02 — 12분 달리기 리포트 비교 확장 (feat/cardio-compare-1202, Claude)
- 이전 대비 변화에 거리 외 지표 추가(`cardioTest.js cardioDerived`·`extraChangeRows`): 평균 속도·1km 페이스(시간 고정 테스트: 12분·6분 걷기), 심박당 이동거리(거리를 직접 잰 기록만), 후반 심박 상승(1초 원본 전·후반 평균 차), 1분 뒤 심박. 추이 표(`CardioReportSheet`)에 속도·심박당 거리·후반 심박↑ 열(값이 있을 때만).
- 판정 기준 없이 값 비교만. 테스트 +1 파일(`cardio_cooper12_compare_1202`). 실기기 확인 못 함.

## 2026-12-02 — 보행·점프 트레이너 코멘트 저장 연결 (fix/trainer-comment-save-1202, Claude)
- 점검: 리프팅·스탠스·스쿼트는 자동 저장 뒤 메모를 리포트의 모미 메모(`MomiAutoNote`→`updateSession`)로 남기는 경로가 이미 있고, 점프·보행·자세·ROM·스프린트도 같은 메모가 각자의 update 함수로 저장됨 → 유실 없음.
- 문제 1건: `GaitReportDashboard` "코멘트 저장"은 `onComment`가 어디서도 전달되지 않아 항상 비활성, `JumpReportDashboard`는 코멘트 칸이 아예 안 보임.
- 수정: `onComment`가 없으면 `aiStore.updateGaitReport(회원, 리포트, { trainerComment })`로 직접 저장(두 화면). `updateGaitReport`는 trainerComment 변경으로 analysisUpdatedAt을 바꾸지 않음. 실패 시 오류 표시.
- 확인 못 함: 실기기 동작, 저장된 코멘트가 인쇄·공유 이미지에 나오는지(표시 위치는 이번에 안 건드림).
- 테스트 +1 파일(`trainer_comment_save_1202`).

## 2026-12-03 — Perry 보행분석 4장(발목관절-발 복합체) 참고 자료 추가
- `gaitTextbookRef.js`: `GAIT_PERRY_ANKLE_*` (발 지지 용어, 관절, 발목 4개 호, 8개 시기별 동작·기능·근육, 표 4-1~4-4 단면적/모멘트 팔, `…_UNREAD`).
- `GaitPhaseGuideCard.jsx`: `data-testid="gait-perry-ankle"` 섹션 추가(데이터만, 판정 아님).
- 테스트 `gait_perry_ankle_1203.test.js`. 전체 vitest·vite build 통과. 미반영: EMG %MMT·각도·힘/파워 수치(사진 판독 불확실).

## 2026-12-03 — Perry 4장 근육 → 근육 도감 연결
- `GAIT_PERRY_ANKLE_ATLAS`(앞정강근48·뒤정강근49·가자미근35·장딴지근34·종아리근50·발가락폄근53·발가락굽힘근52), 표 4-1~4-4 각 행에 '도감' 버튼. 종아리 세갈래근 93%/외과주변 7% 서술 노트 추가(p.59). 58~61쪽은 사진 재확인으로 이미 판독 범위였음.

## 2026-12-04 — Perry 5장(무릎관절) 참고 자료 추가
- `gaitTextbookRef.js`: `GAIT_PERRY_KNEE_*`(동작, 8개 시기별 동작·기능·근육, 근육별 역할 + 근육 도감 번호, 결론 노트, `…_UNREAD`).
- `GaitPhaseGuideCard.jsx`: `data-testid="gait-perry-knee"` 섹션(근육별 도감 버튼). 테스트 `gait_perry_knee_1204.test.js`.
- 미반영: 그림 2.66·2.74 근육 활동 막대 그래프 수치, 임상 힌트·인용 문헌. 본문 항목은 전 관절 반영.

## 2026-12-04 — Perry 6장(엉덩관절) 참고 자료 추가
- `gaitTextbookRef.js`: `GAIT_PERRY_HIP_*`(동작 요약, 8개 시기별 넙다리 각도·기능·근육, 근육별 역할 + 근육 도감 번호, 모멘트, 결론 노트, `…_UNREAD`).
- `GaitPhaseGuideCard.jsx`: `data-testid="gait-perry-hip"` 섹션. 테스트 `gait_perry_hip_1204.test.js`.
- 미반영: 그림 2.66·2.74 근육 활동 막대 그래프 수치, 임상 힌트·인용 문헌. 본문 항목은 전 관절 반영.

## 2026-12-04 — Perry 7장(머리·체간·골반) 참고 자료 추가
- `gaitTextbookRef.js`: `GAIT_PERRY_TRUNK_*`(변위·골반 각도 요약, 시기별 골반·체간 움직임, 근육별 역할 + 근육 도감 번호, 결론 노트, `…_UNREAD`).
- `GaitPhaseGuideCard.jsx`: `data-testid="gait-perry-trunk"` 섹션. 테스트 `gait_perry_trunk_1204.test.js`.
- 미반영: 그림 2.66·2.74 근육 활동 막대 그래프 수치, 임상 힌트·인용 문헌. 본문 항목은 전 관절 반영.

## 2026-12-04 — 휘틀 4·5장(보행분석 방법·적용) 참고 자료 추가
- `gaitTextbookRef.js`: `GAIT_WHITTLE_VISUAL/SETUP/VIDEO/VARIABLES/FORMULAS/EQUIPMENT/CLINICAL/…_UNREAD`(눈 관찰 한계, 측정 환경, 영상 기록, 시간·공간 변수, 공식, 장비, 임상 적용).
- `GaitPhaseGuideCard.jsx`: `data-testid="gait-whittle-method"` 섹션. 테스트 `gait_whittle_method_1204.test.js`.
- 미반영: 그림 2.66·2.74 근육 활동 막대 그래프 수치, 임상 힌트·인용 문헌. 본문 항목은 전 관절 반영.

## 2026-12-04 — 휘틀 4·5장 사진 대조 보정
- 대표님이 보낸 선명한 p.92·p.132~134 사진으로 확인: 시작 거리 8m·12m, MDP-GDI r²=0.927은 책과 일치. Perry p.110의 엉덩관절 모멘트 0.84(2% GC)·1.06 N·m/kg(51% GC)도 일치.
- 추가: 표 4.1 비정상 보행별 관찰 방향 17항목(`GAIT_WHITTLE_OBS_DIRECTION`), 보행로 폭(시각 3m·비디오 4m·운동학 5~6m), 근전도 보조 모델 상관, 지수 명칭 보정.

## 2026-12-04 관찰을 통한 보행분석 2.6 관절별 (p.54~93) 반영
- `gaitTextbookRef.js` `GAIT_OBSJ_*` 추가, 카드 `gait-obs-joints` 섹션(관절별 접기 + 도감 버튼), 테스트 `gait_obs_joints_1204.test.js`.
- 족관절·중족지(8구간)·거골하관절(3묶음)은 표 2.16 항목 반영. 슬관절·고관절은 확인된 항목(무릎 중·말기 유각기 모멘트/ROM, 고관절 회전 각도, 말기 유각기 모멘트)만 반영.
- 미반영: 그림 2.66·2.74 근육 활동 막대 그래프 수치, 임상 힌트·인용 문헌. 본문 항목은 전 관절 반영.

## 2026-12-08 관찰을 통한 보행분석 3장 (p.95~115) 반영
- `gaitTextbookRef.js` `GAIT_OBSC3_*` 추가(할 수 있는 일, 3단계 문제해결·흐름 8단계, 원인 5범주·예시, 힌트 18개, 검사·한쪽 다리 지지 체크). 카드 `gait-obs-ch3` 섹션, 테스트 `gait_obs_ch3_1208.test.js`.
- 미반영: 3.1 역사, 인용 문헌, 원인 세부 증례, 그림 3.2·3.3. 관절각도 확인 오차 수치는 사진 불명확해 제외.

## 2026-12-08 관찰을 통한 보행분석 5.1~5.2 족관절·발가락 (p.130~147) 반영
- `gaitTextbookRef.js` `GAIT_OBSA_*` 추가(12가지 정의, 과도한 저굴 단계별 영향·원인, 과도한 배굴·회외·회내·발꿈치·발가락 끌기·반대측 발돋움·발가락 3가지·5.3 슬관절 정의와 굴곡제한 시작, 임상 힌트·주목, 도감 버튼). 카드 `gait-obs-ankle` 섹션, 테스트 `gait_obs_ankle_1208.test.js`.
- 미반영: p.148 이후(5.3.1 굴곡제한 나머지~슬관절 7가지), 그림 도해, 인용 문헌 목록.

## 2026-12-08 Perry 그림·3장·7장 재확인·8장(팔) 접목 — 새 화면 없이 기존 평가 안에서
- 되돌림: 수동 "영상과 일치/다름/모르겠음" 버튼, `textbookReview` 저장 필드 제거. `GaitTextbookEvalCard.jsx`는 항목당 한 줄 신뢰 표시(`trustByItem`)만 둔다.
- 기존 평가 항목 문구에 책 값 접목(기준 레벨은 앱 기존 임계 그대로): `gaitTextbookEval.js` 골반(Perry 3장 p.42, 7장 p.126~127·129), 체간(6장 p.104~105, 7장 p.124·126·129), 발목(4장 p.75~77), 무릎 대칭(5장 p.86), 보폭(p.63·109), 발끝 벌림(3장 p.28).
- 7장 재확인(12/4 업로드 p.123~130 5장 확대 재독): `GAIT_PERRY_TRUNK_*` 정정(한 활보 2주기, 좌우 4.5cm, 진행 속도, 배바깥빗근 정점 75~90% GC, 볼기근 시기 등) + `GAIT_PERRY_TRUNK_FLAGS`(p.126 4° vs p.129 5° 불일치). 기존 가이드 카드 `gait-perry-trunk`에 자동 반영.
- 8장(팔) p.133~137: `GAIT_PERRY_ARM_*`·`GAIT_PERRYFIG.arm`(그림 8-1~8-3, 눈대중 표시). **적용**: `runMechanics.js buildRunningFeedback`(걷기 mode==='walk'에서 팔꿈치 "너무 펴졌다·90°로 접어라" 안내 제거, 팔 작음은 caution→info + 책 값 32°/39°), `RunMechanicsCard.jsx` 걷기 표시 문구. 달리기 동작은 그대로.
- `GAIT_PERRYFIG*`(그림 데이터)는 화면에 쓰지 않는 원본 기록이다. `gaitMode.js`에 수직 진폭 하한(2.5%) vs Perry 90m/min 2.7cm(약 2.0%) 메모만 추가, 걷기 양호 하한 2.5→2.0% 변경(대표님 결정, `gaitMode.js`·`scripts/measure-topics/core.mjs`·테스트 동기).
- 테스트 `gait_perry_applied_1208`·`gait_perry_arm_1208`. 전체 409파일 4657개 통과, vite build 성공. 푸시 안 함.

## 2026-12-09 Perry 9장(전체 하지의 기능과 양측성 공동작용, p.140~162) 접목 — 새 화면 없이 기존 평가 안에서
- 사진 12장을 확대해 표 9-1·9-2·9-3 전 행과 단계별 자세, 공동작용 1~3, 결론까지 대조했다. 원자료는 `gaitTextbookRef.js`의 `GAIT_PERRY_LIMB_*`(자세·표·공동작용·메모·flag·unread)에 저장만 했고 화면에는 새로 띄우지 않았다.
- 기존 평가(`gaitTextbookEval.js`)는 판정 레벨을 건드리지 않고 설명·확인 항목·출처만 보강: 골반(부하반응기 하강 5° 병기), 보폭(말기유각기 슬곡근 22~38% MMT·단계 자세), 무릎 대칭(단계별 무릎 굴곡·전유각기 2/3), 발목(단계별 발목·뒤꿈치 4 cm), 무릎 외반(부하반응기 정상 범위).
- `GAIT_OBS_PHASE_TABLE`의 "확인 필요" 값(전유각기 발목 15°·무릎 40°, 초기유각기 발목 저측굴곡 5°)을 9장으로 대조해 적었다. 부하반응기 무릎 15°(관찰을 통한 보행분석)는 값을 바꾸지 않고 9장 20°를 병기했다.
- 단계별로 다른 값(어긋남 아님, notes에 기록): 발목 배측굴곡 중간입각기 5°·말기입각기 10°·p.161 3~5°, 골반 하강 7장 4°(부하반응기 반대쪽 평균)·5°(전유각기 동측)와 9장 5°(외전근 제한), p.160 중간입각기 시작 20° 굴곡 → 5°/0° 자세, 한쪽 다리 지지 38%(18+20) 대 40%(10/40/10 반올림). flag에는 p.153·162 문맥 불일치 문장과 책 간 부하반응기 무릎 15° 대 20°만 남겼다(2026-12-09 정정).
- 담지 않은 것: p.140~141 지면반발력·모멘트·파워 수치와 일부 %MMT(글자 번짐·단위 혼재), 그림 9-3~9-9·9-13~9-15 도해, 인용 번호.
- 테스트: `src/__tests__/gait_perry_ch9_1209.test.js` 추가. 전체 411파일 4690건 통과, `vite build` 성공.

## 2026-12-09 보행 단계 분석(걸음 8단계 → 단계별 각도 → 정상 대비 편위 후보 → 기록·비교)
- 목적: 정상 보행 자료를 기준으로 이상 보행 후보를 찾고, 리포트·저장 데이터·전/후 비교에 남긴다. 기존 보행 측정 위에 추가했고 새 화면은 없다.
- 엔진 `src/ai-measure/core/gaitPhases.js`(`GaitPhaseTracker`): 측면 촬영 프레임에서 접지(IC)·뗌(TO)을 골반 기준 발목 앞뒤 위치의 봉우리·골로 찾고, 반대발 뗌·뒤꿈치 듦·반대발 닿음·이 발 뗌·두 발 나란함·하퇴 수직 시점으로 Perry 8단계 경계를 잡는다(못 찾으면 Perry 고정 %로 대신하고 notes 에 적음). 관절 각도는 대퇴 기울기(고관절 근사)·무릎 굴곡(부호 있음, 0 미만 = 과신전 쪽)·발목(발 피치 − 하퇴 기울기, 평평한 발 구간으로 보정). 단계 끝 시점 값·단계 안 극값을 사이클별로 구해 중앙값으로 집계.
- 편위 후보: 무릎 과신전·부하반응기 굽힘 부족·입각기 과굴곡·유각기 굽힘 부족·말기유각기 덜 펴짐·동요, 고관절 신전/유각기 굽힘 부족, 발목 배측 부족/과도·전유각기 밀어내기 약함·유각기 처짐, 뒤꿈치 일찍/안 들림, 앞꿈치 접지(걷기), 좌우 차이. 허용폭은 `PHASE_TUNING`(앱 보정값, 책 숫자 아님). 기준값은 `PHASE_REF_END`(Perry 9장 단계 끝 자세, 테스트가 `GAIT_PERRY_LIMB_POSTURES` 문구와 대조).
- 달리기: 걷기 8단계가 맞지 않아 단계 표 없이 접지·접지 후 무릎 최대·뗄 때·유각기 최대 각도와 좌우 차이만 기록.
- 연결: `GaitRunningAnalysis.jsx`(측면일 때만 push, `metrics.phaseAnalysis`)·`GaitUploadAnalysis.jsx`(방향 모르는 영상은 엔진이 측면 여부를 판별)·`scoring.js normalizeGaitMetrics`·`gaitTextbookEval.js`(후보 → `tb_phase_*` 항목, notEvaluated 문구 조건부 변경)·`gaitPhaseEval.js`(교재 원인·영향은 `gaitTextbookRef.js`에 저장된 문장을 그대로 연결)·`GaitTextbookEvalCard.jsx`(접어 둔 단계별 각도 표)·`GaitReportDashboard.jsx`+`phaseChangeRows`(전/후 비교).
- 테스트: `gait_phases_1209`(합성 걸음 26건), `gait_phase_eval_1209`(연결·카드·비교 13건), 헬퍼 `helpers/syntheticWalk.js`. 전체 413파일 4729건 통과, `vite build` 성공.
- **확인 못 한 것(중요)**: 실제 영상으로 검증하지 않았다. 합성 걸음은 알고리즘이 사건·각도를 읽는지만 확인하며 정상 범위의 근거가 아니다. 특히 ① 실제 MediaPipe 뒤꿈치·발끝 점의 떨림에서 뒤꿈치 듦·접지 방식 판정이 얼마나 맞는지 ② 정면/후면 판별 문턱(`frontHipSepRatio` 0.15, 추정값) ③ 접지(IC)가 발 앞쪽 최대 지점과 1~2프레임 어긋나는 정도 ④ 허용폭이 센터 회원 영상에서 너무 민감/둔감한지는 미검증. 대표님 영상으로 정상 보행 몇 건·이상 보행 몇 건을 돌려 `quality.cyclesUsed`·후보 목록을 눈으로 대조해야 한다.
- 못 하는 것: 발의 회내·회외(2D 신뢰 불가), 고관절 내·외회전, 골반 회전·앞뒤 기울기, 체간 회전·측굴, 0° 근처 작은 과신전 크기, 정면·후면 영상의 단계 분석.

## 2026-12-09 Perry 12장(무릎관절 보행 편위, p.215~237) 접목 — 새 화면 없이 기존 평가 안에서
- 사진 12장(p.215~237)을 회전·확대해 표 12-1·12-2와 편위 8항목, 근육·기전 25건을 대조해 `gaitTextbookRef.js`의 `GAIT_PERRYKNEEDEV_*`(표·항목·기전·flag·unread)에 저장만 했다. 화면에는 새로 띄우지 않았다.
- 기존 평가(`gaitTextbookEval.js`)는 판정 레벨을 건드리지 않고 문구만 보강: 무릎 대칭(굴곡제한 원인 구분, 덜 굽혀진 쪽이 정상이고 반대쪽이 과도한 굴곡일 가능성, 5°·10° 굴곡 실패 충격, 굴곡 구축 15°·30°), 무릎 외반·내반(입각기만 진단, 정상 약 10° 외전, 가골-외반), 미평가 안내(표 12-1 단계).
- 단계별로 다른 값은 flag가 아니라 기전 항목에 단계와 함께 적었다. flag에는 p.217 5~10° 표기와 다른 책 5.3.1의 관계, p.230~231 이어 읽은 문장, p.226 15°와 9장 20°의 시점 차이, p.229 삼출액 문단의 원문 꼬임만 남겼다.
- 담지 않은 것: 그림 12-1~12-26 도해, 근전도 그래프 곡선(그림 12-7~12-9·12-20·12-21), p.237 참고문헌, 인용 번호.
- 테스트: `src/__tests__/gait_perry_ch12_1209.test.js` 추가.

## 2026-12-09 Perry 13장(엉덩관절 보행의 편위, p.239~258) 접목 — 새 화면 없이 기존 평가 안에서
- 사진 11장(p.239~258)을 회전·확대해 편위 7항목(과도한 굴곡·제한된 굴곡·이전으로 후퇴·과도한 내전·외전·외회전·내회전)과 근육·기전 49건을 줄마다 대조해 `gaitTextbookRef.js`의 `GAIT_PERRYHIPDEV_*`(도입·항목·기전·flag·unread)에 저장했다. 1차 입력 뒤 사진을 다시 대조해 빠진 문장 10곳과 p.258 마지막 문단의 줄 순서 오류를 바로잡았다.
- 엔진: `gaitPhases.js`에 후보 `hip_flex_excess_lr`(부하반응기 고관절 굽힘 > 30°, 책 p.240 ">30°")와 `PHASE_TUNING.hipLrHighDeg`, `peaks.hipLrPeak` 추가. `gaitPhaseEval.js`에 근거(원인 5개·의미)·확인 안내·전/후 비교 행('부하반응기 고관절 굽힘')을 연결.
- 평가 문구(수준은 그대로): 골반 처짐(외전근 3+ 미만, 체중 받는 동안 지속), 가위걸음(가성내전 구분·BOS), 보행 폭(다리 길이 차이·측만), 발 방향(내·외회전 원인), notEvaluated(이전으로 후퇴 등).
- 한계/확인 못 함: `hip_flex_excess_lr`는 허벅지 각도(골반 기울기 미반영)라 골반이 앞으로 기울면 과대 표시될 수 있고 실제 영상으로 검증하지 않았다(단계 분석 전체가 합성 데이터 검증뿐). 고관절 회전·골반 회전/기울기·체간 항목은 여전히 측정 불가. flag 7건(제한된 굴곡 정의 오기, 과도한 내전 원인 '내전근', p.257 외회전/내회전 표기, 그림 13-3B 설명 등)은 책 그대로 두었다.
- 담지 않은 것: 그림 13-1~13-19 도해, 그림 13-8 근전도 곡선, 위첨자 인용 번호·참고문헌.
- 테스트: `src/__tests__/gait_perry_ch13_1209.test.js` 추가. 전체 vitest 415 파일/4753 통과, `vite build` 성공.
- 다음: 체간과 골반의 보행 편위 장 사진 대기.

## 2026-12-09 '확인 못 함·한계' 처리 방침 + Perry 13장 웹 대조 결과
- 대표님 방침(2026-12-09): 책 인쇄가 불분명하거나 확인 못 한 항목은 (1) 이후 다른 자료에서 우세한 쪽이 나오면 그쪽으로 수정, (2) 인터넷 검색으로 확인한 뒤 방향을 수정한다. 못 풀린 항목은 flag에 '확인 못 함'으로 남기고, 책 인쇄 원문은 코드 주석·flag에 보존한다.
- 13장 flag 7건 중 웹으로 풀린 것: ①제한된 굴곡 정의 → 굴곡 부족("더 작은")으로 읽음 ②과도한 내전 첫 원인 → 외전근 약증으로 읽음(Perry 영문판 발췌·Trendelenburg 자료·같은 장 본문 일치) ⑥중간유각기 25°/말기유각기 20° → 9장 표값 유지(여러 교재 표 일치).
- 웹으로 못 푼 것(그대로 '확인 못 함'): p.257 외회전/내회전 표기, 그림 13-3B 설명, 번역 불명 문장, p.258 마지막 문단 줄 순서. 앱 문구는 이 문장들을 쓰지 않는다.
- `hip_flex_excess_lr` 30° 기준: 다른 교재의 정상 고관절각 25~30°는 골반 기울기(약 10°)를 포함한 값이고 이 앱의 허벅지 각도는 정상 약 20°라 기준(30°)은 유지. 확인 안내에 이 차이를 추가. 실제 영상 검증은 웹 자료로 대체할 수 없어 여전히 남은 한계.
- 접근 제약: Perry 영문 발췌 PDF(healio.com)는 robots.txt 때문에 직접 열람하지 못했고(우회 안 함), 검색 결과 발췌문만 근거로 썼다. 영문 원문의 '제한된 굴곡' 정의 줄은 확인 못 함.

## 2026-12-09 Perry 14장(체간과 골반의 보행 편위, p.261~279) 접목 — 새 화면 없이 기존 평가 문구 안에서
- 사진 10장(19쪽)을 회전·확대해 편위 13항목(골반 전·후방경사·올림·반대측/동측 하강·전/후방회전·제한된 회전, 체간 뒤/앞/동측/반대측 기울기·회전)과 근육·기전 42건을 줄마다 대조해 `gaitTextbookRef.js`의 `GAIT_PERRYTRUNK_*`(도입·항목·기전·참고문헌·flag·unread)에 저장했다.
- 평가 문구만 보강(수준·엔진 그대로): 골반 처짐(반대측/동측 하강 원인, 올림과 구분 불가 안내), 체간 기울기(뒤·앞 기울기 원인을 걸음 단계별로, 앱이 방향·단계를 구분하지 못한다는 한계), notEvaluated, 단계 후보 근거(`hip_ext_limited`·`hip_flex_excess_lr`·`hip_swing_limited`·`ankle_df_limited`·`heel_rise_late`)에 체간·골반 연결 확인 안내.
- 엔진을 바꾸지 않은 이유: 책에 판정용 숫자가 없고(골반 회전 5° 정도), 현재 프레임에는 어깨·체간 채널이 없어 걸음 단계별 체간·골반 각도를 못 잰다. 추가하려면 엔진 변경과 실제 영상 검증이 필요(선택 과제).
- 웹 대조: 골반 올림=유각 쪽 골반 거상(PubMed 10821310·PMC4367535 일치), 뒤로 기울기=엉덩관절 신전근 약증 보상(여러 자료 일치), 골반 회전 ±5°는 7장 상수와 일치. Perry 14장 영문 발췌는 찾지 못해 영문 정의 줄은 확인 못 함.
- flag 9건(수평면 표기, 번역 불명 문장, p.265 5° 거상 해석, p.269 '뒤꿈치 닿기' 표기, '두덩정간근', p.278 소제목과 본문 불일치 등)은 책 그대로 두고 '확인 못 함'으로 남겼다.
- 담지 않은 것: 그림 14-1~14-20 도해(제목·설명만), 위첨자 인용의 원문 논문, p.280 이후.
- 한계: 골반 경사·회전, 체간 옆기울기·회전, 올림/처짐 구분은 여전히 측정 불가. `hip_flex_excess_lr` 등 단계 분석 전체는 실제 영상 검증이 남아 있다.
- 테스트: `src/__tests__/gait_perry_ch14_1209.test.js` 추가. 전체 vitest 416 파일/4763 통과, `vite build` 성공.
- 다음: 대표님 지시 대기(PR #172 병합 여부, 14장 PR 병합 여부, 다음 장 사진).

### 2026-12-09 Perry 14장 '확인 못 함·한계' 웹 대조 (방침 적용)
- 풀린 것: p.262 "수평면" 경사 정의 → 시상면 골반 경사로 읽음이 맞음(ASIS-PSIS 각도는 시상면, PMC2565125·PMC8486407). p.269 "뒤꿈치 닿기" → 앱은 "들기 부족"으로 읽음(종아리 약증=말기입각기 뒤꿈치 들기·추진 소실, Missouri PM&R 자료).
- 못 푼 것(그대로 '확인 못 함'): "두덩정간근" 정체, p.265 5° 거상 문장의 의도, 번역 불명 문장, p.278 소제목-본문 불일치, 영문 원문 정의 줄(Perry 14장 영문 발췌를 찾지 못함).
- 한계(측정 불가) 방향: 2D 영상 연구상 앞쪽 영상 체간 대칭이 가장 잘 재지고(arXiv 2509.17805) 관상면·횡단면은 신뢰도가 낮다(PMC11753651, JMIR 2026 e91609). 골반 경사·회전은 뼈 표지점이 없어 2D 점으로 믿기 어렵다. 다음 후보는 '후방 영상 체간 옆기울기(참고값만, 판정 기준 없음)' 하나이며 실제 영상 검증 뒤에만 결정한다. 책에 판정 숫자가 없어 새 기준을 만들지 않았다.

## 2026-12-09 방침 보강: '측정 불가'는 정상 보행 기준으로 한 번 더 확인
- 대표님 방침 3: 측정 불가 항목은 정상 보행 자료로 한 번 더 확인하고, 정상 값이 없으면 추후 업데이트 때 반영한다.
- 14장 적용 결과(`GAIT_PERRYTRUNK_NORMAL_CHECK`): 정상 값 있음 — 골반 앞뒤 경사(약 10°+4°), 골반 회전(±5°), 좌우 하강(약 4~5°). 정상 값 없음(추후 업데이트) — 체간 앞뒤 기울기·옆기울기·회전 각도(Perry 7장은 cm 변위만, 달리기 서술은 각도 없음).
- 앱 문구(`notEvaluated`)에 같은 내용을 적었다. 판정에는 쓰지 않는다.

## 2026-12-12 8번 바벨(VBT)·1RM — 렙 오카운트·궤적·녹화 fps (fix/barbell-track-1212, Claude)
- 계기: 태블릿 녹화 영상 대조. 데드리프트(헥스바 40kg) 실제 5회 → 앱 7회, 스쿼트(35kg) 실제 3회 → 앱 5회, 카운터가 1→0으로 줄었다 다시 오르는 구간(약 7.5s) 있음. 1RM 녹화 영상은 평균속도가 항상 "--", 중앙 게이지가 원판·바를 가림, 궤적 없음.
- 원인(코드 구조 기준, 기기 프로파일링은 못 함): ① 올라가는 중 미리 +1(`live().reps`) 때문에 궤적이 중간에 끊기고 카운터가 흔들림 ② 원판을 2.5초 이상 놓치면 손목으로 강등되며 누적기 reset → 숫자 감소·가짜 렙 ③ 랙에서 빼는 동작·바닥에서 쉬며 몸 흔들기·세트 뒤 걸어 나가기가 작은 ROM 렙으로 잡힘 ④ 궤적 점프 한도가 프레임당 고정(0.12)이라 처리 4~8fps에서 정상 동작이 걸러진 뒤 순간이동으로 통과 ⑤ 녹화 캔버스가 포즈 추론(메인 스레드 100~250ms)과 같은 스레드라 녹화 영상이 약 7.6fps로 나옴.
- 변경: `barbellBiomechanics.js`(configure·`repGuardFor`·최소 ROM cm·직전 하강 필요·중앙값 일관성·`confirmedReps`/`repsConfirmed`, 기본값 꺼짐), `plateTracker.js`(`keepPlate`면 손목 강등·reset 안 함), `barbell.js`(`pushTrailPoint` maxSpeed·gapMs·broke), `recordAspect.js`(`brk` 보존), `barTrail.js`(렙 궤적을 확정 렙 기준·이어 시작, 끊김 구간 분리 그리기), `usePoseEngine.js`(`minGapRef`), `recordSink.js`(`RECORD_POSE_GAP_MS=50`), `VbtMeasure.jsx`·`OneRMEstimate.jsx`(연결·녹화 fps 표시·1RM 궤적 켜기/끄기 버튼 `onerm-trail-toggle`·1RM 게이지 우상단·평균속도 스케일 전달).
- 종목별 렙 규칙: 스쿼트 20cm·0.5·직전 하강 필요 / 벤치 15cm·0.5·직전 하강 필요 / 데드 20cm·0.5 / 스내치·클린 25cm·0.4. 값은 영상 3~4개 기준 초안이라 실제 세트로 더 맞춰야 한다.
- 테스트: `src/__tests__/barbell_rep_guard_1212.test.js` 19건 추가. 전체 vitest 427 파일/4935 통과, `vite build` 성공. 기존 `measure_sensitivity_and_ui_regression`(1RM early return 모양)은 코드 순서를 정리해 원래 모양으로 통과.
- 확인 못 함: ① 녹화 fps 실제 개선 폭(모델상 약 22~28fps 예상일 뿐, 태블릿 실측 필요 — 화면 칩 "녹화 N fps"로 확인) ② 분석한 영상이 PR #184(60fps 수정, 12/11) 이전 녹화인지 ③ 태블릿 카메라가 30fps로 열려 이 기기에서는 진짜 60fps 영상 자체가 불가 ④ (해소: 아래 '1440 영상 5개 확인' 참고) ⑤ 앱 녹화 영상에는 스켈레톤이 없어 팔꿈치·어깨 가림, 전완 수직, 견갑 고정, 발 안정성은 판정 못 함 — 1440 영상(태블릿 화면 촬영)으로 일부만 확인.
- 남은 선택 과제: 포즈·원판 처리를 Web Worker로 옮기기(근본 해결), 또는 HUD 없는 원본 카메라 녹화 옵션(부드럽지만 궤적·게이지 미포함).
- 푸시: 브랜치만. 병합은 대표님 결정.

### 2026-12-12 밤 — 1440×1440 영상 5개(휴대폰으로 태블릿 화면 촬영) 확인 결과
- 영상: 30fps 고정(프레임 간격 33ms), 태블릿 화면의 렙 숫자·원판 링·스켈레톤이 보임. 렙 숫자는 태블릿 하단 숫자를 0.5초 간격으로 잘라 읽고, 실제 렙은 태블릿 카메라 화면의 바·원판 높이(벤치는 초록 원판 중심 y 추적)로 육안 대조했다(오차 ±1 가능).
- 데드리프트(탭=스쿼트로 남아 있음) 24s: 실제 5회 / 앱 5회 ✓. 숫자는 상승 중 미리 +1 되고 렙별 속도 칩은 다음 하강 때 뜬다(숫자가 칩보다 약 2~4초 앞선 것은 정상).
- 스쿼트 20s: 실제 5회 / 앱 최종 5회지만 2번째 렙 숫자가 상승(5.0s)보다 약 3초 늦은 8.0s에 올라가고 렙별 속도가 0.24→0.07→0.47→0.16으로 들쭉날쭉(렙 분할이 어긋난 것으로 추정, 원인 확인 못 함).
- 벤치(탭=스쿼트) : 원판 최저점이 2.0·4.5·8.5s로 실제 3회, 앱은 10.5s까지 2회(이후 태블릿이 화면 밖이라 최종값 확인 못 함). 3번째 렙이 빠졌거나 늦었다.
- 청소년 바벨 당기기 18s(탭=클린): 육안 3회 / 앱 3회 ✓. 스쿼트 14.7s 근접 영상: 상승 3번 / 앱 3→6 ✓.
- 원판 링(plateTracker) 어긋남이 가장 큰 시각 오류: 스쿼트 4.5s(바닥에서 링이 선 자세 위치에 남아 약 1지름 위), 벤치 5.5s(링이 원판보다 약 0.65지름 아래), 당기기 12.0s(링이 랙 옆 정지 원판 위에 있고 실제 원판은 약 2지름 떨어짐). 카메라 30fps·처리 4~8fps(근접 영상 '처리 4fps', 데드 '처리 8fps').
- 스켈레톤: 하체·몸통은 대체로 맞음. 스쿼트 바닥에서 어깨·팔 점이 원판 뒤로 가려져 일부만 남고, 근접 스쿼트 바닥(7s)에서 양다리 선이 X 로 교차(좌우 점 교환·튐).
- 종목 탭: 데드·벤치 영상의 탭이 '스쿼트'였다. → `repGuardFor('squat')` 의 '직전 하강 필요' 규칙이 바닥에서 시작하는 첫 렙을 막을 수 있어, 첫 렙이 최소 ROM 의 2배 이상이면 허용하도록 고쳤다(랙에서 빼는 작은 상승은 계속 차단). 테스트 1건 추가.
- 아직 안 한 것: plateTracker 를 경과시간 비례로 더 넓게 따라가게 하는 수정(링 어긋남), 종목 자동 판별/탭 불일치 안내. 실기기 영상으로 검증할 수 있을 때 진행.

### 2026-12-12 밤 — 클린 횟수·바 궤적 (영상 1000102028, 탭=클린, 실제 클린 2회)
- 증상: 앱 3회(실제 2회). 3번째는 캐치 스쿼트에서 **일어서기 상승**이 한 렙으로 잡힌 것(13.0s). 원판 링은 3.25~5.75s·10.0~17.75s 구간에 엉덩이·랙 원판·바닥 왼쪽에 남아(초록 유지) 바 궤적이 엉뚱한 선이 됐다.
- 횟수(`core/barbellBiomechanics.js`): `requireReturnToBase` 규칙 추가 — 올림픽 3종(스내치·클린·클린&저크)은 새 렙의 출발 y 가 앞선 렙 출발 y 중 가장 낮은 값(바닥)보다 `max(중앙값 ROM, 이번 ROM)×0.4` 넘게 높으면 렙으로 세지 않는다(`_passesRepGuards(travel, startY)`, 확정 렙·화면 +1 미리보기 둘 다 적용). 출발 y 는 `_repStartY` 에 따로 저장(`repsRaw` 모양은 그대로). 저크의 두 번째 상승도 같은 이유로 제외된다. 행 클린처럼 출발 높이가 같으면 전부 센다. 스쿼트·데드·벤치는 영향 없음(`repGuardFor`).
- 추적(`core/plateTracker.js` `_updateAnchored`): 링이 풀리지 않은 채 손목에서 1.2지름(눌러 고른 원판은 1.4) 이상 떨어진 원에 굳어 있고, 손목 쪽에 같은 크기·허브 있는 원판이 0.7(눌러 고른 원판 0.9)지름 이상 더 가까이 **300ms 간격으로 두 번 연속** 보이면 그 원판으로 갈아탄다(떠난 자리는 3초 금지). 합성 장면으로는 이 증상이 재현됐다(눌러 고른 원판이 1.5지름 어긋나 영영 안 돌아옴). 빠른 당김(1지름 이상/갱신)은 합성 장면에서는 기존 코드도 따라가서 이 부분은 영상 원인을 확정하지 못했다.
- 테스트: `barbell_rep_guard_1212`(클린 2회=2렙, 규칙 끄면 2회 이상으로 재현, 스내치·C&J, 행 클린, 출발 높이 ±0.05) 6건, `plate_challenge_1212` 3건 추가. 전체 428파일 4945건 통과, 빌드 성공.
- 확인 못 함: 실기기·실제 영상에서의 재검증(링이 영상에서 왜 굳었는지, 갈아타기가 실제 장면에서 얼마나 발동하는지). `keepPlate`(렙을 센 뒤 손목 폴백 안 함)는 클린에서 원판을 오래 놓치면 그 구간 바 데이터가 비므로 실기기에서 확인 필요.
