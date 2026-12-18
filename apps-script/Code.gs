/**
 * ACC 전시 추천 설문 웹앱 — Code.gs (서버)
 * 화면: ACC전시추천설문_Index.html → Apps Script 프로젝트에 'Index' 이름의 HTML 파일로 넣음
 * 알고리즘: ACC현재전시_그룹별추천_시뮬레이션.md 1번 (3판 최종, 2026-11-25 보완 포함)
 *
 * 쓰는 법 (자세한 건 ACC전시추천설문.md)
 *  1. script.google.com → 새 프로젝트 → Code.gs에 이 파일 전체 붙여넣기
 *  2. 파일 + → HTML → 이름 Index → ACC전시추천설문_Index.html 전체 붙여넣기 → 저장
 *  3. 함수 선택에서 setupSheet 실행 → 권한 허용 → 로그에 응답 시트 주소
 *  4. 배포 → 새 배포 → 웹 앱 (실행: 나, 액세스: 모든 사용자) → 웹 앱 주소가 설문 주소
 *  - 흐름: 문항 체크 → 결과보기(추천 전시 카드, 클릭 시 ACC 공식 안내) → 추가질문 → 제출 → 시트 저장
 */

// ───────────── 1. 전시 데이터 (2026-11-24 기준, 1-5번 표) ─────────────
var EXHIBITIONS = {
  '인상파, 찬란한 순간들': { short: '인상파', building: '문화창조원', minutes: 60, paid: true,
    start: '2026-09-23', end: '2027-02-21', reviews: 287, tags: { '명화·그림': 2, '체험': 1, '미디어·사운드': 1, '포토존·인증': 2 },
    fee: '유료: 성인 13,000원 · 청소년·어린이 10,000원 (할인은 예매처 확인)',
    hours: 'both', entry: 'minus60' },
  '길 위의 노마드': { short: '노마드', building: '아시아문화박물관', minutes: 60, paid: false,
    start: '2025-11-25', end: '2027-11-24', reviews: 127, tags: { '체험': 2, '미디어·사운드': 1, '역사·문화': 2, '포토존·인증': 2 },
    fee: '무료', hours: 'both', entry: null },
  '식객: 맛의 뒤편': { short: '식객', building: '어린이문화원', minutes: 45, paid: true,
    start: '2026-09-17', end: '2026-12-13', reviews: 101, tags: { '체험': 1, '미디어·사운드': 1, '포토존·인증': 1 },
    fee: '유료: 일반 10,000원 · 만 6세 이하 무료 (광주·전남 8,000원, 문화패스·문화누리·경로 5,000원, 중복 할인 없음)',
    hours: 'day', entry: '17:30' },
  '몬순으로 열린 세계': { short: '몬순', building: '아시아문화박물관', minutes: 45, paid: false,
    start: '2024-01-30', end: '2026-12-31', reviews: 77, tags: { '체험': 2, '역사·문화': 2 },
    fee: '무료', hours: 'both', entry: null, closed: ['2026-11-30', '2026-12-09'] },
  '2026 ACC 미래상: 김영은': { short: '김영은', building: '문화창조원', minutes: 60, paid: false,
    start: '2026-09-03', end: '2027-02-14', reviews: 70, tags: { '미디어·사운드': 2 },
    fee: '무료', hours: 'both', entry: null, note: '60분 순환 재생, 매시 정각 시작' },
  '미틸라 회화': { short: '미틸라', building: '아시아문화박물관', minutes: 20, paid: false,
    start: '2026-08-20', end: '2027-02-28', reviews: 38, tags: { '명화·그림': 1, '체험': 1, '역사·문화': 1 },
    fee: '무료', hours: 'both', entry: null },
  '사변적 공동체': { short: '사변적 공동체', building: '문화창조원', minutes: 40, paid: false,
    start: '2026-11-19', end: '2026-11-29', reviews: 8, tags: { '체험': 1, '미디어·사운드': 1 },
    fee: '무료', hours: 'both', entry: null },
  // 2026-12-02 추가. 후기 비율은 같은 공간 앞 전시 《천일야화의 길》 후기 29개로 대신 (2026-12-04 고침, 처음 25개), 30분·태그는 가정 (시뮬레이션 0-1). 체험 ○는 2026-12-07 추가 (방문 후기의 색칠 자리 등)
  '샤나메의 길': { short: '샤나메', building: '아시아문화박물관', minutes: 30, paid: false,
    start: '2026-12-01', end: '2027-12-31', reviews: 29, tags: { '명화·그림': 1, '체험': 1, '미디어·사운드': 1, '역사·문화': 2 },
    fee: '무료 · 자유 관람', hours: 'both', entry: null },
  // 2026-12-04 임시 추가 (시뮬레이션 0-1·2-7). 문화정보원 대나무정원. 후기 없음 → ACC의 다른 작은 무료 사진전 〈김한용 사진전〉 후기 51개로 대신
  //  20분·태그(미디어 ○, 사진 전시)는 가정. 건물은 박물관과 같은 문화정보원으로 봄 (이동 시간 0)
  '동행: 마음으로 보는 풍경': { short: '동행', building: '아시아문화박물관', minutes: 20, paid: false,
    start: '2026-12-04', end: '2026-12-13', reviews: 51, tags: { '미디어·사운드': 1 },
    fee: '무료 · 자유 관람', hours: 'both', entry: null },
  // 2026-12-08 추가 (시뮬레이션 2-10). 복합전시 5관 로비, 영상 전시. 30분·미디어 ●는 박대식 결정
  //  후기 없음 → ACC의 지난 무료 영상 전시 〈아시아의 장치들〉 후기 51개로 대신하고, 아이 동반 36·데이트 20은 가족 전시로 본 가정
  //  noReview: 빌린 비율은 점수에만 쓰고 추천 이유 글에는 안 씀. newFor: 새 전시·곧 끝나는 전시 가점을 이 동행에게만
  '돌보았던 이를 돌보는 춤': { short: '돌봄춤', building: '문화창조원', minutes: 30, paid: false,
    start: '2026-12-08', end: '2026-12-20', reviews: 51, tags: { '미디어·사운드': 2 },
    fee: '무료 · 자유 관람', hours: 'both', entry: null, noReview: true, newFor: '가족' },
  // 2026-12-10 추가 (시뮬레이션 2-11). 복합전시 2관, 강석희 기증 아카이브 약 600점 + 26곡. 60분·미디어 ●만·김영은 비율은 박대식 결정
  //  후기 없음 → 같은 소리 전시 김영은 후기 69개 비율로 대신. noReview: 빌린 비율은 점수에만 쓰고 추천 이유 글에는 안 씀
  '들어보지 못한 소리: 강석희': { short: '강석희', building: '문화창조원', minutes: 60, paid: false,
    start: '2026-12-10', end: '2027-05-23', reviews: 70, tags: { '미디어·사운드': 2 },
    fee: '무료 · 자유 관람', hours: 'both', entry: null, noReview: true },
  // 2026-12-16 추가 (시뮬레이션 2-12). 문화정보원 도서관 이벤트홀(B3), 책 중심의 작은 전시 + 새해 소망 쓰기. 20분·역사 ○·체험 ○·동행 비율은 박대식 결정
  //  후기 없음 → 같은 건물의 작은 무료 전시 《동행》에 쓴 대체 후기 51개 비율 그대로. noReview: 빌린 비율은 점수에만 쓰고 추천 이유 글에는 안 씀
  '아시아의 겨울과 새해': { short: '겨울과 새해', building: '아시아문화박물관', minutes: 20, paid: false,
    start: '2026-12-15', end: '2027-01-31', reviews: 51, tags: { '체험': 1, '역사·문화': 1 },
    fee: '무료 · 자유 관람', hours: 'both', entry: null, noReview: true },
  // 2026-12-18 추가 (시뮬레이션 2-13). 문화창조원 복합전시 5관, 한국전쟁 참전자 기록으로 만든 VR 작품 (VR은 12세 이상·사전 신청). 30분·미디어 ●·체험 ○·역사 ○·김영은 비율은 박대식 결정 (A안)
  //  후기 없음 → 같은 건물의 미디어·기술 전시 김영은 후기 69개 비율로 대신 (강석희와 같은 방식). noReview: 빌린 비율은 점수에만 쓰고 추천 이유 글에는 안 씀
  '잊어버린 전쟁': { short: '잊어버린 전쟁', building: '문화창조원', minutes: 30, paid: false,
    start: '2026-12-18', end: '2027-02-09', reviews: 70, tags: { '미디어·사운드': 2, '체험': 1, '역사·문화': 1 },
    fee: '무료 · 자유 관람 (VR은 12세 이상·사전 신청)', hours: 'both', entry: null, noReview: true }
};
// 빛의 숲·어린이체험관은 추천 대상에서 뺌 (시뮬레이션 0-1). 사변적 공동체는 11/29 종료라 날짜로 빠짐

// 키워드 비율 % (ACC현재전시_대표키워드.md 3번). 순서: 위 EXHIBITIONS 순서와 같음 (2026-12-14 글까지 다시 센 값. 샤나메·동행은 대체 후기 그대로, 돌봄춤은 대체 후기 + 가정, 강석희는 김영은 값 그대로, 겨울과 새해는 동행 값 그대로, 잊어버린 전쟁은 김영은 값 그대로)
var EX_ORDER = Object.keys(EXHIBITIONS);
var RATIO = {
  '아이 동반':       [33, 39, 36, 37, 21, 36, 50, 51, 29, 36, 21, 29, 21],
  '데이트·커플':      [33, 24, 43, 22, 38, 28, 25, 20, 3, 20, 38, 3, 38],
  '친구와':         [10, 7, 10, 3, 0, 5, 12, 0, 3, 1, 0, 3, 0],
  '혼자':          [5, 2, 7, 5, 0, 5, 0, 3, 3, 3, 0, 3, 0],
  '체험형':         [54, 72, 46, 55, 15, 50, 50, 79, 11, 17, 15, 11, 15],
  '사진·포토존':      [40, 21, 11, 9, 2, 7, 0, 3, 3, 13, 2, 3, 2],
  '몰입·미디어아트':    [39, 46, 35, 27, 32, 26, 25, 44, 19, 70, 32, 19, 32],
  '해설·도슨트':      [33, 6, 2, 6, 5, 2, 0, 3, 3, 17, 5, 3, 5],
  '읽을거리·설명':     [36, 24, 19, 10, 14, 18, 12, 13, 3, 29, 14, 3, 14],
  '굿즈·쇼핑':       [40, 9, 34, 6, 5, 5, 0, 13, 0, 21, 5, 0, 5],
  '명화·원화':       [57, 0, 20, 1, 17, 5, 0, 3, 0, 1, 17, 0, 17],
  '역사·문명 교류':    [12, 88, 7, 83, 20, 31, 0, 68, 45, 52, 20, 45, 20],
  '현대미술·기술':     [19, 22, 28, 16, 98, 47, 100, 10, 23, 33, 98, 23, 98],
  '예약 필요':       [45, 6, 31, 5, 8, 5, 37, 6, 11, 21, 8, 11, 8],
  '붐빔':          [10, 6, 1, 2, 2, 5, 0, 6, 1, 7, 2, 1, 2],
  '쉬움·입문':       [19, 10, 19, 3, 5, 10, 25, 6, 9, 19, 5, 9, 5],
  '어려움·난해':      [9, 4, 3, 1, 8, 0, 12, 3, 5, 19, 8, 5, 8],
  '힐링·여유':       [26, 32, 12, 19, 14, 18, 12, 6, 5, 27, 14, 5, 14],
  '재미·신기':       [38, 55, 43, 54, 14, 23, 50, 48, 23, 47, 14, 23, 14]
};

// 동행 가중치 (1-1의 1번)
var COMPANION_WEIGHT = {
  '가족': { '아이 동반': 2, '체험형': 2, '사진·포토존': 0.5, '재미·신기': 0.5, '어려움·난해': -1 },
  '커플·친구': { '데이트·커플': 1.5, '친구와': 1, '사진·포토존': 1, '굿즈·쇼핑': 0.5, '명화·원화': 0.5,
    '현대미술·기술': 0.5, '몰입·미디어아트': 0.5, '아이 동반': -0.5 },
  '혼자': { '혼자': 1, '해설·도슨트': 0.5, '읽을거리·설명': 0.5, '명화·원화': 0.5, '현대미술·기술': 0.5,
    '역사·문명 교류': 0.5, '힐링·여유': 0.5, '아이 동반': -0.5 }
};
var VISITOR_ADJ = { '쉬움·입문': 1, '명화·원화': 0.5, '붐빔': -1, '예약 필요': -0.5 }; // 외지 조정 (2번)
var TASTE_KEYS = ['명화·원화', '현대미술·기술', '몰입·미디어아트', '해설·도슨트', '읽을거리·설명', '역사·문명 교류', '굿즈·쇼핑'];
var INTRO_ADD = { '재미·신기': 1, '체험형': 1, '쉬움·입문': 1, '어려움·난해': -2 }; // 입문 모드 (1-4)

var TOPICS = ['명화·그림', '체험', '미디어·사운드', '역사·문화', '포토존·인증']; // 포토존·인증 2026-11-26 추가
var SHRINK = 30, TAG_REP = 50, TAG_SUB = 20, NEW_BONUS = 20, END_BONUS = 20, PAID_BONUS = 10, WINDOW_DAYS = 28, MOVE_MIN = 10;
// 동행 가점 (2026-12-08 박대식 결정, 후기 근거가 아니라 전시 성격으로 정함. 일치 수에는 안 셈). intro: 관심 주제를 안 골라도 줌
var COMPANION_BONUS = {
  '돌보았던 이를 돌보는 춤': { companion: '가족', pts: 10, intro: true },
  '2026 ACC 미래상: 김영은': { companion: '혼자', pts: 20, intro: false }
};

// ───────────── 2. 추천 계산 ─────────────
function ratio_(name, key) { return (RATIO[key] ? RATIO[key][EX_ORDER.indexOf(name)] : 0) / 100; }
function day_(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function diffDays_(a, b) { return Math.round((a - b) / 86400000); }
function md_(s) { var p = s.split('-'); return (+p[1]) + '/' + (+p[2]); }

// ── 한 줄 추천 이유 (2026-11-30) ──
// 점수에 가장 크게 더해진 키워드 2~3개를 쉬운 문장으로. 같은 뜻(예: 관심 주제 '체험'과 후기 '체험형')은 하나로 묶음
var BLURB = {
  'T:명화·그림': ['명화', '명화를 직접 볼 수 있어요'], '명화·원화': ['명화', '명화를 직접 볼 수 있어요', '명화·그림'],
  'T:체험': ['체험', '직접 해 보는 체험형 전시예요'], '체험형': ['체험', '직접 해 보는 체험형 전시예요', '체험'],
  'T:미디어·사운드': ['미디어', '영상·소리로 즐기는 미디어 전시예요'], '몰입·미디어아트': ['미디어', '몰입형 미디어아트가 있어요', '미디어·사운드'],
  'T:역사·문화': ['역사', '아시아 역사·문화를 알 수 있어요'], '역사·문명 교류': ['역사', '아시아 역사·문화를 알 수 있어요', '역사·문화'],
  'T:포토존·인증': ['사진', '사진 찍기 좋은 전시예요'], '사진·포토존': ['사진', '사진 찍기 좋은 전시예요', '포토존·인증'],
  '아이 동반': ['아이', '아이와 함께 보기 좋아요'], '데이트·커플': ['커플', '커플에게 추천해요', 60],
  '친구와': ['친구', '친구와 보기 좋아요'], '혼자': ['혼자', '혼자 보기 좋아요', 0],
  '재미·신기': ['재미', '재밌다는 후기가 많아요'], '쉬움·입문': ['쉬움', '처음 봐도 어렵지 않아요', 44],
  '해설·도슨트': ['해설', '해설이 잘 되어 있어요'], '읽을거리·설명': ['설명', '설명이 자세해요', 4],
  '현대미술·기술': ['현대', '현대미술·기술을 다룬 전시예요', '미디어·사운드'], '힐링·여유': ['힐링', '여유롭게 둘러보기 좋아요', 8],
  '굿즈·쇼핑': ['굿즈', '굿즈 구경도 쏠쏠해요', 16]
};
// 관심 주제가 보조 태그(○)일 때는 약한 문장으로
var BLURB_SUB = { '명화·그림': '그림을 감상하기 좋아요', '체험': '체험 거리도 있어요', '미디어·사운드': '영상·소리 연출도 있어요',
  '역사·문화': '역사·문화 이야기도 담겨 있어요', '포토존·인증': '사진 찍을 곳도 있어요' };
function blurb_(parts) {
  var seen = {}, out = [];
  parts.sort(function (p, q) { return q.pts - p.pts; }).forEach(function (p) {
    if (p.pts <= 0 || seen[p.group]) return;
    if (out.length >= 3 || (out.length === 2 && p.pts < 25)) return;   // 2개 + 3번째는 25점 넘을 때만
    seen[p.group] = 1; out.push(p.text);
  });
  return out.length ? out.join('. ') + '.' : '';
}

// ── 추천 이유 슬라이드: 큰 글씨 · 후기 숫자 (2026-12-03 v21: 여러 개를 슬라이드로, 출처 줄 없앰) ──
// 부정 후기 수는 화면에 절대 안 씀
// 데이터: data/acc_blog blog-output.csv '좋은 점 한 문장 요약'에서 그 말이 나온 후기 수 (키워드로 셈)
//  2026-12-07까지 후기로 다시 셈 (data/acc_blog/work/reason_count.pl)
//  r: 관람 확인 후기 수 (화면 숫자의 분모)
//  fam: 가족(아이·부모·형제)과 다녀왔거나 가족 관람을 추천한 후기 / cpl: 친구·연인·배우자·지인과 다녀왔거나 추천한 후기 (한 후기는 한 번만)
//  fh·ch: 가족·커플 동행일 때 큰 글씨 (그 전시에서 할 거리)
//  pts: [큰 글씨, 숫자 문장에 넣을 말, 후기 수, 맞는 관심 주제('' = 주제 없음)]
var REASON_POOL = {
  '인상파, 찬란한 순간들': { r: 217, fam: 63, cpl: 64,
    fh: '아이와 원화 보며 그림 이야기 나누기 좋아요', ch: '둘이 원화 보며 이야기 나누기 좋아요',
    pts: [['모네·고흐 원화를 직접 볼 수 있어요', '원화를 직접 본 게 좋았다고', 78, '명화·그림'],
          ['붓 자국까지 가까이 보이는 전시예요', '붓 터치·질감이 좋았다고', 46, '명화·그림'],
          ['모네의 정원에서 사진 남기기 좋아요', '사진·포토존이 좋았다고', 34, '포토존·인증'],
          ['원화 옆 미디어아트로 한 번 더 보는 전시예요', '미디어아트가 좋았다고', 29, '미디어·사운드'],
          ['해설 덕에 미술을 몰라도 편하게 봐요', '도슨트·QR 해설이 좋았다고', 34, '']] },
  '길 위의 노마드': { r: 92, fam: 37, cpl: 22,
    fh: '아이와 옷 입고 악기 만져 보기 좋아요', ch: '둘이 중앙아시아 여행 온 기분 내기 좋아요',
    pts: [['전통 의상 입고 악기 소리 들어 보는 전시예요', '의상·악기 체험이 좋았다고', 27, '체험'],
          ['초원 영상을 누워서 보는 공간이 있어요', '미디어아트·영상이 좋았다고', 27, '미디어·사운드'],
          ['카라반사라이·유르트 재현 공간을 걷는 전시예요', '재현 공간이 좋았다고', 20, '역사·문화'],
          ['도자기·카펫·자수가 정교한 전시예요', '도자기·직물 공예가 좋았다고', 16, '역사·문화'],
          ['빈백에 누워 쉬어 가는 공간이 있어요', '누워 쉬는 공간이 좋았다고', 10, ''],
          ['중앙아시아로 여행 온 듯한 전시예요', '여행 온 것 같아 좋았다고', 11, '']] },
  '식객: 맛의 뒤편': { r: 53, fam: 17, cpl: 22,
    fh: '아이와 음식 이야기 나누기 좋아요', ch: '둘이 만화 컷 따라 걷기 좋아요',
    pts: [['QR로 고른 음식이 식탁에 나타나요', 'QR 식탁 체험이 좋았다고', 11, '체험'],
          ['접시 위에 미디어아트가 펼쳐지는 전시예요', '미디어아트 연출이 좋았다고', 10, '미디어·사운드'],
          ['만화 속에 들어온 듯 걷는 전시예요', '만화·원고 공간이 좋았다고', 18, ''],
          ['음식 뒤 사람들 이야기가 따뜻한 전시예요', '사람·삶 이야기가 좋았다고', 13, ''],
          ['허영만 작업실을 재현한 공간이 있어요', '작업실 재현이 좋았다고', 7, ''],
          ['남도 음식에 담긴 이야기를 보는 전시예요', '남도 음식 이야기가 좋았다고', 6, '']] },
  '몬순으로 열린 세계': { r: 47, fam: 20, cpl: 10,
    fh: '아이와 향신료 맡고 VR 해 보기 좋아요', ch: '둘이 배 타고 항해하는 기분 내기 좋아요',
    pts: [['진짜 향신료 냄새를 맡아 보는 전시예요', '향신료 향 맡기가 좋았다고', 9, '체험'],
          ['VR로 바닷길 이야기를 체험해 봐요', 'VR 체험이 좋았다고', 6, '체험'],
          ['바틱 문양 도장을 찍어 봐요', '바틱 도장 체험이 좋았다고', 5, '체험'],
          ['배에 오른 듯 바닷길 교역을 따라가요', '배 안 같은 공간이 좋았다고', 9, '역사·문화'],
          ['동남아 유물 400여 점을 보는 전시예요', '유물이 좋았다고', 10, '역사·문화'],
          ['그림자극 인형 와양을 볼 수 있어요', '그림자극 유물이 좋았다고', 5, '역사·문화']] },
  '2026 ACC 미래상: 김영은': { r: 33, fam: 2, cpl: 8,
    fh: '아이와 함께 소리를 들어 보기 좋아요', ch: '둘이 앉아 소리에 빠져 보기 좋아요',
    pts: [['스피커 115채널 소리 속을 걷는 전시예요', '입체 소리가 좋았다고', 14, '미디어·사운드'],
          ['자리를 옮길 때마다 소리가 다르게 들려요', '소리가 움직이는 게 좋았다고', 4, '미디어·사운드'],
          ['규모에 압도되는 소리 공간이에요', '압도적인 규모가 좋았다고', 8, ''],
          ['눈 대신 귀로 보는 색다른 전시예요', '색다른 경험이라 좋았다고', 9, ''],
          ['헤드셋으로 시를 골라 들어요', '헤드셋으로 듣는 시가 좋았다고', 3, '']] },
  '미틸라 회화': { r: 25, fam: 8, cpl: 2,
    fh: '아이와 그림 색칠해 보기 좋아요', ch: '둘이 가볍게 20분 보기 좋아요',
    pts: [['색감과 문양이 화려한 그림 전시예요', '색감·문양이 좋았다고', 9, '명화·그림'],
          ['AI·태블릿으로 그림을 색칠해 봐요', '색칠 체험이 좋았다고', 9, '체험'],
          ['인도 여성들이 이어 온 그림이에요', '여성들의 삶 이야기가 좋았다고', 6, '역사·문화'],
          ['귀여운 인형과 공예품도 함께 있어요', '인형·공예품이 좋았다고', 4, '']] }
  // 샤나메의 길·동행·돌보았던 이를 돌보는 춤·잊어버린 전쟁: 자기 후기 없음 → 새 전시·곧 끝남 안내만. 사변적 공동체: 종료
};
var REASON_RULE = { share: 0.10, maxTopic: 2, max: 4 };   // 후기 10% 이상만, 고른 주제 최대 2개, 한 카드 최대 4개
function pct_(m, n) { return Math.round(m / n * 100) + '%'; }
// 한 전시의 이유 목록 [[큰 글씨, 숫자 문장, type, topic], …] 순서: 고른 주제 → 동행 → 새 전시·곧 끝남 → 그 밖의 좋은 점
//  type: 주제(고른 관심 주제로 뽑힘) / 동행(가족·커플·친구) / 일정(새로 열림·곧 끝남) / 후기(그 밖의 좋은 점)
//  topic: pts 넷째 칸 값, 없으면 ''
function reasonList_(name, inp) {
  var p = REASON_POOL[name], x = EXHIBITIONS[name], today = inp.date, R = REASON_RULE, out = [], used = {};
  var ok = function (m) { return p && m / p.r >= R.share; };
  var said = function (q, type) { return [q[0], '관람 후기 ' + p.r + '개 중 ' + q[2] + '개가 ' + q[1] + ' 했어요 (' + pct_(q[2], p.r) + ')', type, q[3] || '']; };
  var byCount = function (a, b) { return b[2] - a[2]; };
  if (p) {
    p.pts.filter(function (q) { return q[3] && (inp.topics || []).indexOf(q[3]) >= 0 && ok(q[2]); })
      .sort(byCount).slice(0, R.maxTopic).forEach(function (q) { used[q[0]] = 1; out.push(said(q, '주제')); });
    var g = inp.companion === '가족' ? [p.fam, p.fh, '가족과 관람했어요'] : inp.companion === '커플·친구' ? [p.cpl, p.ch, '친구·커플과 관람했어요'] : null;
    if (g && ok(g[0])) out.push([g[1], '관람 후기 ' + p.r + '개 중 ' + g[0] + '개가 ' + g[2] + ' (' + pct_(g[0], p.r) + ')', '동행', '']);
  }
  if (diffDays_(today, day_(x.start)) < WINDOW_DAYS) out.push([md_(x.start) + '에 새로 열린 전시예요', '', '일정', '']);
  if (diffDays_(day_(x.end), today) < WINDOW_DAYS) out.push([md_(x.end) + '에 끝나니 놓치지 마세요', '', '일정', '']);
  if (p) p.pts.filter(function (q) { return !used[q[0]] && ok(q[2]); }).sort(byCount)
    .forEach(function (q) { out.push(said(q, '후기')); });
  return out.slice(0, R.max);
}

function companionMatch_(comp, name) {
  if (comp === '가족') return ratio_(name, '아이 동반') >= 0.3;
  if (comp === '커플·친구') return ratio_(name, '데이트·커플') + ratio_(name, '친구와') >= 0.3;
  return true; // 혼자는 항상 맞음
}

/**
 * @param a {companion, minutes(60|120), topics[], paidOk(bool), date(Date), seen[](60분에서 이미 보여 준 전시 이름, 2026-12-16)}
 * @return {route[], totalMin, scores{}, reasons{}, intro}
 */
function recommend(a) {
  var today = new Date(a.date.getFullYear(), a.date.getMonth(), a.date.getDate());
  var topics = a.topics || [];
  var intro = topics.length === 0;
  var paidOk = intro ? false : a.paidOk;
  // 새 전시 질문은 2026-11-26 삭제 → 새 전시면 항상 가점

  // 필터 (1-3의 5·6번)
  var cands = EX_ORDER.filter(function (n) {
    var x = EXHIBITIONS[n];
    if (today > day_(x.end) || today < day_(x.start)) return false;
    if (x.closed && today >= day_(x.closed[0]) && today <= day_(x.closed[1])) return false;
    if (x.paid && !paidOk) return false;
    return true;
  });
  if (!cands.length) return { route: [], totalMin: 0, scores: {}, reasons: {}, blurbs: {}, intro: intro };

  // 동행 점수 + 외지 조정 (1·2번)
  var w = {}, k;
  for (k in COMPANION_WEIGHT[a.companion]) w[k] = COMPANION_WEIGHT[a.companion][k];
  if (intro) {
    TASTE_KEYS.forEach(function (t) { delete w[t]; });
    for (k in INTRO_ADD) w[k] = (w[k] || 0) + INTRO_ADD[k];
  }
  var raw = {}, sum = 0;
  cands.forEach(function (n) {
    var s = 0, kk;
    for (kk in w) s += ratio_(n, kk) * w[kk];
    for (kk in VISITOR_ADJ) s += ratio_(n, kk) * VISITOR_ADJ[kk];
    raw[n] = s; sum += s;
  });
  // 소표본 보정 → 1등 = 100점 (3번)
  var mean = sum / cands.length, shr = {}, mx = -Infinity;
  cands.forEach(function (n) {
    var r = EXHIBITIONS[n].reviews;
    shr[n] = (r * raw[n] + SHRINK * mean) / (r + SHRINK);
    if (shr[n] > mx) mx = shr[n];
  });

  // 주제·새 전시·곧 끝나는 전시 가점, 일치 수 (4~6번, 1-2)
  var score = {}, match = {}, reasons = {}, flag = {}, blurbs = {};
  cands.forEach(function (n) {
    var x = EXHIBITIONS[n], s = shr[n] / mx * 100, m = 0, why = [];
    // 키워드별로 100점 환산 점수에 더해진 몫 (소표본 보정 비율 r/(r+30) 반영)
    var parts = [], r = x.reviews, kk, kp = {};
    for (kk in w) kp[kk] = (kp[kk] || 0) + ratio_(n, kk) * w[kk];
    for (kk in VISITOR_ADJ) kp[kk] = (kp[kk] || 0) + ratio_(n, kk) * VISITOR_ADJ[kk];
    // 주제형 문장(명화·체험·미디어·역사·사진·현대미술)은 그 전시에 해당 주제 태그가 있을 때만 씀 (후기에 우연히 나온 말로 엉뚱한 문장이 나오지 않게)
    if (!x.noReview) for (kk in kp) if (BLURB[kk] && (!BLURB[kk][2] || x.tags[BLURB[kk][2]])) parts.push({ group: BLURB[kk][0], text: BLURB[kk][1], pts: kp[kk] * r / (r + SHRINK) / mx * 100 });
    topics.forEach(function (t) {
      var g = x.tags[t] || 0;
      if (g === 2) { s += TAG_REP; m += 2; why.push('관심 주제 ' + t + ' 대표 전시'); }
      else if (g === 1) { s += TAG_SUB; m += 1; why.push('관심 주제 ' + t + ' 관련'); }
      if (g && BLURB['T:' + t]) parts.push({ group: BLURB['T:' + t][0], text: g === 2 ? BLURB['T:' + t][1] : BLURB_SUB[t], pts: g === 2 ? TAG_REP : TAG_SUB });
    });
    if (companionMatch_(a.companion, n)) {
      m += 1;
      if (x.noReview) { if (a.companion === '가족') why.push('가족과 보기 좋은 전시'); }
      else if (a.companion === '가족') why.push('아이 동반 후기 ' + Math.round(ratio_(n, '아이 동반') * 100) + '%');
      else if (a.companion === '커플·친구') why.push('데이트·친구 후기 ' + Math.round((ratio_(n, '데이트·커플') + ratio_(n, '친구와')) * 100) + '%');
    }
    if (intro && !x.noReview) why.push('쉬운 전시 (후기 체험형 ' + Math.round(ratio_(n, '체험형') * 100) + '% · 재미·신기 ' +
        Math.round(ratio_(n, '재미·신기') * 100) + '% · 어려움 ' + Math.round(ratio_(n, '어려움·난해') * 100) + '%)');
    var isNew = diffDays_(today, day_(x.start)) < WINDOW_DAYS;
    var ending = diffDays_(day_(x.end), today) < WINDOW_DAYS;
    if (x.newFor && x.newFor !== a.companion) isNew = ending = false;
    var cb = COMPANION_BONUS[n];
    if (cb && cb.companion === a.companion && (cb.intro || !intro)) s += cb.pts;
    if (x.paid && paidOk) s += PAID_BONUS;   // 유료 괜찮음이면 유료 전시 +10 (2026-11-26, 일치 수에는 안 셈)
    if (isNew) { s += NEW_BONUS; m += 1; why.push('새 전시 (' + md_(x.start) + ' 시작)'); flag[n] = 1;
      parts.push({ group: '새', text: '새로 열린 전시예요', pts: NEW_BONUS }); }
    else if (ending) { s += END_BONUS; m += 1; why.push(md_(x.end) + ' 종료, 놓치기 전에'); flag[n] = 1;
      parts.push({ group: '종료', text: md_(x.end) + '에 끝나니 놓치지 마세요', pts: END_BONUS }); }
    score[n] = s; match[n] = m; reasons[n] = why; blurbs[n] = blurb_(parts);
  });

  // 1등과 후보 (1-3, 1-4)
  var first, pool;
  var byScore = function (p, n) { return score[n] > score[p] ? n : p; };
  // 2026-12-16 '다른 전시 볼래요' (60분만): 이미 보여 준 전시를 빼고 다음 순위. 점수는 그대로. 다 봤으면 1등부터
  var rank = 1, left = 0;
  var pickFirst = function (list) {
    if (+a.minutes === 120) return list.reduce(byScore);
    var rest = list.filter(function (n) { return (a.seen || []).indexOf(n) < 0; });
    if (!rest.length) rest = list;
    rank = list.length - rest.length + 1;
    left = rest.length - 1;
    return rest.reduce(byScore);
  };
  if (intro) {
    first = pickFirst(cands);
    pool = cands.filter(function (n) {
      if (n === first || !companionMatch_(a.companion, n)) return false;
      var hasRep = Object.keys(EXHIBITIONS[n].tags).some(function (t) { return EXHIBITIONS[n].tags[t] === 2; });
      return hasRep || flag[n];
    });
  } else {
    var tagged = cands.filter(function (n) { return topics.some(function (t) { return EXHIBITIONS[n].tags[t]; }); });
    if (!tagged.length) return { route: [], totalMin: 0, scores: score, reasons: reasons, blurbs: blurbs, intro: intro };
    first = pickFirst(tagged);
    pool = cands.filter(function (n) { return n !== first && match[n] >= 2; });
  }

  // 동선 (60분 = 1개, 120분 = 시간 안에서 점수 합 최대, 최대 3개)
  var best = { total: score[first], seq: [first] };
  if (+a.minutes === 120) {
    combos_(pool, 2).forEach(function (c) {
      if (!c.length) return;
      var seq = order_([first].concat(c), score);
      if (routeMin_(seq) > 120) return;
      var tot = seq.reduce(function (t, n) { return t + score[n]; }, 0);
      if (tot > best.total) best = { total: tot, seq: seq };
    });
  }
  return { route: best.seq, totalMin: routeMin_(best.seq), scores: score, reasons: reasons, blurbs: blurbs, intro: intro, rank: rank, left: left };
}

function combos_(arr, maxK) {
  var out = [[]];
  arr.forEach(function (x) {
    out.slice().forEach(function (c) { if (c.length < maxK) out.push(c.concat([x])); });
  });
  return out;
}
function order_(seq, score) { // 1등 먼저, 같은 건물 이어서. 같은 건물 안에서는 점수 높은 순 (2026-12-02)
  var b = EXHIBITIONS[seq[0]].building;
  var hi = function (p, q) { return (score[q] || 0) - (score[p] || 0); };
  var same = seq.slice(1).filter(function (n) { return EXHIBITIONS[n].building === b; }).sort(hi);
  var other = seq.slice(1).filter(function (n) { return EXHIBITIONS[n].building !== b; });
  other.sort(function (p, q) { var bp = EXHIBITIONS[p].building, bq = EXHIBITIONS[q].building; return bp === bq ? hi(p, q) : (bp < bq ? -1 : 1); });
  return [seq[0]].concat(same, other);
}
function routeMin_(seq) {
  var t = 0;
  seq.forEach(function (n, i) {
    t += EXHIBITIONS[n].minutes;
    if (i && EXHIBITIONS[n].building !== EXHIBITIONS[seq[i - 1]].building) t += MOVE_MIN;
  });
  return t;
}

// 1인 관람료 합계 (성인 기준) + 통합관람권 안내 (1-3의 7번, 식객 종료 12/13까지)
var ADULT_FEE = { '인상파, 찬란한 순간들': 13000, '식객: 맛의 뒤편': 10000 };
var COMBO = { a: '인상파, 찬란한 순간들', b: '식객: 맛의 뒤편', price: 15000 };
function won_(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원'; }
function feeText_(route, d) {
  var sum = 0;
  route.forEach(function (n) { sum += ADULT_FEE[n] || 0; });
  var txt = '1인 합계(성인): ' + (sum ? won_(sum) : '무료');
  if (route.indexOf(COMBO.a) >= 0 && route.indexOf(COMBO.b) >= 0 && d <= new Date(2026, 11, 13, 23, 59)) {
    txt += '\n→ 통합관람권 ' + won_(COMBO.price) + ' (따로 사면 ' + won_(sum) + '), 어린이문화원 식객 매표소에서 구매';
  }
  return txt;
}

// 운영시간·입장 마감 (그날 요일 기준)
function hoursText_(name, d) {
  var x = EXHIBITIONS[name], wd = d.getDay(); // 0=일
  if (wd === 1 || (d.getMonth() === 0 && d.getDate() === 1)) return '휴관일';
  var late = x.hours === 'both' && (wd === 3 || wd === 6);
  var close = late ? '20:00' : '18:00';
  var entry = x.entry === 'minus60' ? (late ? '19:00' : '17:00') : x.entry;
  return '10:00~' + close + (entry ? ' (입장 마감 ' + entry + ')' : '') + (x.note ? ' · ' + x.note : '');
}

// ───────────── 3. 웹앱 (설문 화면·응답 저장) ─────────────
// 2026-11-30 7차: 한 파일·한 탭에 취합
//  - 결과보기를 누르면 바로 '추천+설문' 탭에 한 줄 저장 (사후 설문을 안 해도 결과까지는 남음)
//  - 사후 설문을 내면 같은 응답 번호 줄의 오른쪽 칸을 채움
//  - 예전 '응답' 탭(11/25~11/30 오전)은 그대로 둠
var TZ = 'Asia/Seoul';
var SHEET_NAME = '추천+설문';
var HEADERS = ['응답 번호', '결과 본 시각', '동행', '관람 시간', '관심 주제', '유료 전시',
  '기준일', '추천 동선', '총 시간(분)', '추천 이유', '요금', '운영시간·입장 마감', '전시별 점수',
  '유입 경로', '결과까지 걸린 시간(초)',
  '사후 설문', '설문 낸 시각', '기대 부합(1~5)', '좋았던 점', '아쉬웠던 점', '기타 이유(직접 입력)', '친구 추천(1~5)', '설문까지 걸린 시간(초)',
  '다시 고름', '다시 고른 이유', '다시 고른 이유 기타(직접 입력)'];   // 2026-12-02 추가 (24~26열)
var COL_SURVEY = HEADERS.indexOf('사후 설문') + 1;   // 사후 설문 칸이 시작하는 열 (16)
var COL_RETRY = HEADERS.indexOf('다시 고름') + 1;    // '다시 고를래요' 칸이 시작하는 열 (24)
var VID_HEADER = '익명 ID';   // 2026-12-07: 방문 기록과 이어 보는 칸. 27열부터는 예전 Api.gs가 만든 머리글이 있어 이름으로 찾음
var GOOD = ['내 취향에 맞는 전시가 나왔어요', '추천 이유가 납득되고 전시가 쉽게 이해돼요', '위치와 관람 시간을 미리 알 수 있어 좋아요',
  '후기 요약 덕분에 분위기를 알겠어요', '고르는 시간이 줄었어요', '기타 (직접 입력)'];
var BAD = ['내 취향과 다른 전시가 나왔어요', '추천 이유나 전시 설명이 잘 이해되지 않아요', '전시 위치나 관람 시간 안내가 부족해요',
  '머물 시간에 맞지 않아요', '기타 (직접 입력)'];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('ACC 전시 추천 설문')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// 응답 시트 준비: '추천+설문' 탭이 없으면 만들고 머리글을 씀 (여러 번 실행해도 됨)
function setupSheet() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SHEET_ID');
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('ACC 전시 추천 설문 (응답)');
  props.setProperty('SHEET_ID', ss.getId());
  var sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME, 0);
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#fff2cc');
  sh.getRange(1, COL_SURVEY, 1, HEADERS.length - COL_SURVEY + 1).setBackground('#d9ead3');
  sh.setFrozenRows(1);
  Logger.log('응답 시트: ' + ss.getUrl() + ' (탭: ' + SHEET_NAME + ')');
  return ss.getUrl();
}

function sheet_() {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) { setupSheet(); sh = ss.getSheetByName(SHEET_NAME); }
  return sh;
}

function todaySeoul_() {
  var s = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd').split('-');
  return new Date(+s[0], +s[1] - 1, +s[2], 12);
}

function toInput_(a) {
  var topics = (a.topics || []).filter(function (t) { return TOPICS.indexOf(t) >= 0; }).slice(0, 2);
  return {
    companion: COMPANION_WEIGHT[a.companion] ? a.companion : '혼자',
    minutes: +a.minutes === 120 ? 120 : 60,
    topics: topics,
    paidOk: a.paid !== '무료만',
    date: visitDate_(a.date),
    seen: +a.minutes === 120 ? [] : [].concat(a.seen || []).filter(function (n) { return EX_ORDER.indexOf(n) >= 0; })
  };
}
// 2026-12-02: 화면에서 고른 방문 날짜 (yyyy-MM-dd). 형식이 틀리거나 지난 날짜·1년 넘게 뒤면 오늘
function visitDate_(s) {
  var t = todaySeoul_(), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return t;
  var d = new Date(+m[1], +m[2] - 1, +m[3], 12);
  if (isNaN(d.getTime()) || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3] || d < t || d - t > 366 * 864e5) return t;
  return d;
}
function rid_(a) { return /^[a-z0-9]{8,40}$/.test(a.rid || '') ? a.rid : ''; }
function sec_(v) { var s = Math.round(+v); return isFinite(s) && s >= 0 ? Math.min(s, 86400) : ''; }
function src_(v) { return /^[A-Za-z0-9_-]{1,30}$/.test(v || '') ? v.toLowerCase() : (v ? '기타' : '직접'); }

// 결과 한 줄 (사후 설문 칸 전까지)
function resultRow_(a, inp, res) {
  return [rid_(a) || '없음', new Date(), inp.companion, inp.minutes + '분', inp.topics.join(', '),
    a.paid === '무료만' ? '무료만' : '괜찮음'].concat(resultCells_(res, inp.date), [src_(a.src), sec_(a.seconds), '안 함']);
}

// 결과보기: 화면에서 부름 → 추천 결과를 돌려주고, 시트에 바로 한 줄 저장
// 저장이 실패해도 결과는 보여 줌 (logged: false). 같은 응답 번호는 한 번만 저장
function getRecommendation(a) {
  var inp = toInput_(a), res = recommend(inp), logged = false;
  var rs = res.route.map(function (n) { return reasonList_(n, inp); });
  if (!a.hp) {
    try {
      var rid = rid_(a), cache = CacheService.getScriptCache();
      var lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        if (!(rid && cache.get('res_' + rid))) {
          appendWithVid_(sheet_(), resultRow_(a, inp, res), a);
          if (rid) cache.put('res_' + rid, '1', 21600);
        }
        logged = true;
      } finally { lock.releaseLock(); }
    } catch (e) { console.error('결과 저장 실패: ' + e); }
  }
  return {
    date: Utilities.formatDate(inp.date, TZ, 'yyyy-MM-dd'),
    route: res.route,
    totalMin: res.totalMin,
    intro: res.intro,
    reasons: res.route.map(function (n, i) { return (i === 0 ? res.rank + '등 · ' : '') + res.reasons[n].join(', '); }),
    blurbs: res.route.map(function (n) { return res.blurbs[n] || ''; }),
    reasonHead: rs.map(function (r) { return r.length ? r[0][0] : ''; }),      // 첫 이유 큰 글씨 (2026-12-03)
    reasonEvidence: rs.map(function (r) { return r.length ? r[0][1] : ''; }),  // 첫 이유 후기 숫자 문장
    reasonBasis: rs.map(function () { return ''; }),     // 출처 줄 없앰 (v21, 칸은 팀 페이지 호환용으로 남김)
    reasonSlides: rs.map(function (r) { return r.map(function (s) { return { h: s[0], e: s[1], type: s[2], topic: s[3] }; }); }),   // 이유 전부 = 슬라이드 (v21), type·topic 추가 (2026-12-04 v24)
    fee: res.route.length ? feeText_(res.route, inp.date) : '',
    rank: res.rank || 1,   // 2026-12-16: 몇 번째 추천인지
    left: res.left || 0,   // 2026-12-16: 60분에서 더 보여 줄 수 있는 전시 수
    logged: logged
  };
}

// 사후 설문: 같은 응답 번호 줄의 사후 설문 칸을 채움. 그 줄이 없으면(결과 저장 실패 등) 결과까지 새로 한 줄
//  - 숨은 칸(hp)에 값이 있으면 봇으로 보고 저장하지 않음 (봇에게는 성공처럼 보임)
function submitResponse(a) {
  if (a.hp) return true;
  var expect = +a.expect;   // 2026-12-10 친구 추천 문항 뺌: friend 값이 와도 무시, 시트 '친구 추천(1~5)' 칸은 빈 값
  if (!(expect >= 1 && expect <= 5 && Math.floor(expect) === expect)) throw new Error('1번(기대에 잘 맞았나요?)에 답해 주세요');
  var list = expect >= 4 ? GOOD : BAD;
  var why = (a.why || []).filter(function (w) { return list.indexOf(w) >= 0; });
  if (!why.length) throw new Error('2번에서 하나 이상 골라 주세요');
  var etc = why.indexOf('기타 (직접 입력)') >= 0 ? safeText_(String(a.whyEtc || '').trim().slice(0, 200)) : '';
  if (why.indexOf('기타 (직접 입력)') >= 0 && !etc) throw new Error("'기타' 내용을 적어 주세요");
  var surveyCells = ['완료', new Date(), expect, expect >= 4 ? why.join('\n') : '', expect >= 4 ? '' : why.join('\n'), etc, '', sec_(a.seconds2)];

  var rid = rid_(a), cache = CacheService.getScriptCache(), sh = sheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (rid && cache.get('sv_' + rid)) return true;   // 이미 저장된 사후 설문
    var cell = rid ? sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).createTextFinder(rid).matchEntireCell(true).findNext() : null;
    if (cell) {
      sh.getRange(cell.getRow(), COL_SURVEY, 1, surveyCells.length).setValues([surveyCells]);
    } else {
      var inp = toInput_(a), res = recommend(inp);
      appendWithVid_(sh, resultRow_(a, inp, res).slice(0, COL_SURVEY - 1).concat(surveyCells), a);
    }
    if (rid) cache.put('sv_' + rid, '1', 21600);
  } finally { lock.releaseLock(); }
  return true;
}

// 2026-12-02: '다시 고를래요'를 누른 사람의 아쉬운 점 (사후 설문 아쉬운 점과 같은 보기) → 같은 응답 줄 24~26열
function submitRetry(a) {
  if (a.hp) return true;
  var why = (a.why || []).filter(function (w) { return BAD.indexOf(w) >= 0; });
  if (!why.length) throw new Error('아쉬운 점을 하나 이상 골라 주세요');
  var etc = why.indexOf('기타 (직접 입력)') >= 0 ? safeText_(String(a.whyEtc || '').trim().slice(0, 200)) : '';
  if (why.indexOf('기타 (직접 입력)') >= 0 && !etc) throw new Error("'기타' 내용을 적어 주세요");
  var cells = ['다시 고름', why.join('\n'), etc];
  var rid = rid_(a), sh = sheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    // 예전에 만든 시트에도 새 머리글 3칸을 넣어 둠
    sh.getRange(1, COL_RETRY, 1, cells.length).setValues([HEADERS.slice(COL_RETRY - 1, COL_RETRY - 1 + cells.length)]).setFontWeight('bold').setBackground('#f4cccc');
    var cell = rid ? sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).createTextFinder(rid).matchEntireCell(true).findNext() : null;
    if (cell) {
      sh.getRange(cell.getRow(), COL_RETRY, 1, cells.length).setValues([cells]);
    } else {
      var inp = toInput_(a), res = recommend(inp), row = resultRow_(a, inp, res);
      while (row.length < COL_RETRY - 1) row.push('');
      appendWithVid_(sh, row.concat(cells), a);
    }
  } finally { lock.releaseLock(); }
  return true;
}


// ── 2026-12-07: 방문 기록 (설문을 안 해도 들어온 것까지 셈) ──
//  - 화면이 열릴 때마다 '방문' 탭에 한 줄: 시각, 익명 ID, 페이지, 유입 경로. 이름·이메일·IP는 남기지 않음
//  - 익명 ID는 브라우저가 만든 무작위 글자. v… = 방문자, team… = 팀원(주소 뒤 ?team=1로 한 번 연 브라우저)
//  - 설문 화면은 google.script.run.logVisit, 팀원 페이지는 Api.gs type: 'run', fn: 'logVisit'로 부름 (Api.gs 수정 없음)
var VISIT_SHEET = '방문', VISIT_SUMMARY = '방문 요약';
var VISIT_PAGES = { vercel: 'Vercel 페이지', survey: '설문 링크' };
function vid_(a) { return /^(v|team)[a-z0-9]{16}$/.test(a.vid || '') ? a.vid : ''; }

function logVisit(a) {
  a = a || {};
  var vid = vid_(a);
  if (a.hp || !vid) return false;
  visitSheet_().appendRow([new Date(), vid, VISIT_PAGES[a.page] || '기타', src_(a.src)]);
  return true;
}

function visitSheet_() {
  var ss = sheet_().getParent(), sh = ss.getSheetByName(VISIT_SHEET);
  if (sh && ss.getSheetByName(VISIT_SUMMARY)) return sh;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    sh = ss.getSheetByName(VISIT_SHEET);
    if (!sh) {
      sh = ss.insertSheet(VISIT_SHEET, ss.getNumSheets());
      sh.getRange(1, 1, 1, 4).setValues([['방문 시각', '익명 ID', '페이지', '유입 경로']]).setFontWeight('bold').setBackground('#d0e0e3');
      sh.setFrozenRows(1);
      sh.getRange('A2:A').setNumberFormat('yyyy-mm-dd hh:mm:ss');
    }
    if (!ss.getSheetByName(VISIT_SUMMARY)) {
      var col = sheet_().getRange(1, vidCol_(sheet_())).getA1Notation().replace(/[0-9]+/g, '');
      var sm = ss.insertSheet(VISIT_SUMMARY, ss.getNumSheets());
      var v = "'" + VISIT_SHEET + "'!B2:B", r = "'" + SHEET_NAME + "'!" + col + '2:' + col, done = "'" + SHEET_NAME + "'!P2:P";
      sm.getRange(1, 1, 5, 3).setValues([
        ['단계 (팀원 제외)', '수', '방문한 사람 중'],
        ['전체 방문 수 (여러 번 들어온 것 포함)', '=COUNTIF(' + v + ',"v*")', ''],
        ['방문한 사람', '=IFERROR(ROWS(UNIQUE(FILTER(' + v + ',LEFT(' + v + ',1)="v"))),0)', ''],
        ['추천 받은 사람', '=IFERROR(ROWS(UNIQUE(FILTER(' + r + ',LEFT(' + r + ',1)="v"))),0)', '=IF(B3=0,"",B4/B3)'],
        ['설문 낸 사람', '=IFERROR(ROWS(UNIQUE(FILTER(' + r + ',LEFT(' + r + ',1)="v",' + done + '="완료"))),0)', '=IF(B3=0,"",B5/B3)']
      ]);
      sm.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#d0e0e3');
      sm.getRange('C2:C5').setNumberFormat('0%');
      sm.setColumnWidth(1, 260);
    }
  } finally { lock.releaseLock(); }
  return sh;
}

// '추천+설문' 탭의 익명 ID 열 번호. 머리글 이름으로 찾고, 없으면 맨 끝 열 다음에 만듦
function vidCol_(sh) {
  var last = Math.max(sh.getLastColumn(), HEADERS.length);
  var i = sh.getRange(1, 1, 1, Math.min(last, sh.getMaxColumns())).getValues()[0].indexOf(VID_HEADER);
  if (i >= 0) return i + 1;
  if (sh.getMaxColumns() < last + 1) sh.insertColumnsAfter(sh.getMaxColumns(), last + 1 - sh.getMaxColumns());
  sh.getRange(1, last + 1).setValue(VID_HEADER).setFontWeight('bold').setBackground('#d0e0e3');
  return last + 1;
}
// 한 줄 저장 + 익명 ID 칸. ID가 없으면(예전 화면) 예전과 똑같이 저장
function appendWithVid_(sh, row, a) {
  var vid = vid_(a);
  if (vid) {
    try {
      var col = vidCol_(sh);
      row = row.slice();
      while (row.length < col - 1) row.push('');
      row.push(vid);
    } catch (e) { console.error('익명 ID 칸 준비 실패: ' + e); }
  }
  sh.appendRow(row);
}

// 직접 입력 칸: =·+·-·@로 시작하면 시트가 수식으로 읽지 않게 앞에 ' 붙임
function safeText_(s) {
  s = String(s || '').slice(0, 2000);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function resultCells_(res, d) {
  if (!res.route.length) return [fmtDate_(d), '추천 전시 없음', 0, '조건에 맞는 전시가 없음', '', '', ''];
  var lines = function (fn) { return res.route.map(function (n, i) { return (i + 1) + '. ' + EXHIBITIONS[n].short + ': ' + fn(n); }).join('\n'); };
  return [
    fmtDate_(d),
    res.route.map(function (n) { return EXHIBITIONS[n].short + ' (' + EXHIBITIONS[n].building + ', ' + EXHIBITIONS[n].minutes + '분)'; }).join(' → '),
    res.totalMin,
    (res.rank > 1 ? '[다른 전시 볼래요: ' + res.rank + '번째 추천]\n' : '') +
      (res.intro ? '[관심 주제 안 고름: 입문 모드, 무료만·새 전시 예로 계산]\n' : '') +
      lines(function (n) { return (res.blurbs && res.blurbs[n] ? '[' + res.blurbs[n] + '] ' : '') + (n === res.route[0] ? res.rank + '등 · ' : '') + (res.reasons[n].join(', ') || '점수 상위'); }),
    feeText_(res.route, d) + '\n' + lines(function (n) { return EXHIBITIONS[n].fee; }),
    lines(function (n) { return hoursText_(n, d); }),
    Object.keys(res.scores).sort(function (p, q) { return res.scores[q] - res.scores[p]; })
      .map(function (n) { return EXHIBITIONS[n].short + ' ' + res.scores[n].toFixed(1); }).join(', ')
  ];
}

function fmtDate_(d) {
  var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + ' (' + w + ')';
}
