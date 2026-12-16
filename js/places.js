// 장소별 입구 안내 (결과 카드 '장소' 버튼 → 가운데 팝업). 2026-12-10
// 키는 카드 정보 m의 첫 칸(장소 이름)과 똑같이 적는다. 같은 장소의 전시는 같은 안내를 쓴다.
//   entranceImage: 입구 실물 사진 경로 (예: "assets/entrance/creation-6-7.jpg"). 비우면 임시 그림
//   directionTip:  사진 아래 한 줄 길 안내. 비우면 "준비 중" 문장
// 현장 사진·문구를 확인한 장소부터 채운다. 확인 안 된 길 안내는 지어내서 적지 않는다.
window.PLACES = {
  "문화창조원 복합전시 1관": { entranceImage: "", directionTip: "" },
  "문화창조원 복합전시 2관": { entranceImage: "", directionTip: "" },
  "문화창조원 복합전시 5관 로비": { entranceImage: "", directionTip: "" },
  "문화창조원 복합전시 6·7관": { entranceImage: "", directionTip: "" },
  "문화창조원 창제작 스튜디오": { entranceImage: "", directionTip: "" },
  "아시아문화박물관 상설전시실 1": { entranceImage: "", directionTip: "" },
  "아시아문화박물관 상설전시실 2": { entranceImage: "", directionTip: "" },
  "아시아문화박물관 기획전시실 2": { entranceImage: "", directionTip: "" },
  "아시아문화박물관 아시아이야기지도(B3)": { entranceImage: "", directionTip: "" },
  "어린이문화원 다목적홀": { entranceImage: "", directionTip: "" },
  "문화정보원 대나무정원": { entranceImage: "", directionTip: "" },
  "문화정보원 도서관 이벤트홀(B3)": { entranceImage: "", directionTip: "" },   // 《아시아의 겨울과 새해》 (웹앱 v40, 2026-12-16)
};
window.PLACE_PLACEHOLDER = "assets/entrance/placeholder.svg";
window.PLACE_TIP_PENDING = "입구 사진과 길 안내를 준비하고 있어요. 지금은 ACC 안내데스크에 물어봐 주세요.";
