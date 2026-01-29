## 전국 학교 급식 알리미 (Vanilla)

### 실행 방법 (Windows)

`index.html`을 더블클릭으로 열면 브라우저 정책에 따라 API 호출이 막힐 수 있어요. 아래처럼 **로컬 서버**로 여는 걸 권장합니다.

PowerShell에서:

```powershell
cd "C:\Users\김노섭\Desktop\nice"
python -m http.server 5173
```

그 다음 브라우저에서 `http://localhost:5173` 접속.

### 사용 흐름

- **지역(교육청)** 선택
- **학교 유형** 선택
- **학교명** 2글자 이상 입력 → 자동완성 목록에서 학교 클릭
- 날짜 선택 후 급식 확인 (조/중/석)
- **즐겨찾기/최근조회**는 자동으로 저장됩니다(LocalStorage)

