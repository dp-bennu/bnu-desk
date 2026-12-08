# BNU-DESK — Hệ thống Quản trị Giải đấu & Trợ lý Trọng tài AI

Dự án độc lập tham dự **Zenius National Championship (BNU-DESK) 2026–2027 — Bảng A (AI Innovation)**, chủ đề **"Công nghệ vì cộng đồng"**.

> Đã tách hoàn toàn khỏi các repo gốc và tên miền/Cloudflare Pages cũ: không sử dụng `btcgiaidau.id.vn`, `btcgiaidau.pages.dev`, `dtr-manager.pages.dev` hay cơ chế auto-update từ GitHub ngoài.

## 1. Bài toán cộng đồng
Các giải bóng rổ học đường, CLB phong trào và địa phương thường thiếu nhân sự trọng tài bàn chuyên nghiệp để ghi biên bản, theo dõi lỗi cá nhân và tổng hợp thống kê FIBA Box Score. Hệ thống này kết hợp **web quản trị giải đấu (`web/`)** với **AI tracking & phân tích trận đấu (`ai-tracker/`)** để mọi giải cộng đồng đều có bảng điểm, biên bản và thống kê chuẩn FIBA với chi phí thấp.

## 2. Luồng AI cốt lõi (`Đầu vào → AI xử lý → Đầu ra`)
1. **Đầu vào:** Luồng video trận đấu từ OBS Virtual Camera / camera sân đấu (`ai-tracker/AIbongro.py`).
2. **AI xử lý:**
   - **YOLOv8 (`ultralytics`) + `PersistentPlayerReID` + `SmartBallTracker`:** Phát hiện, giữ ID cầu thủ và theo dõi bóng theo vùng sân (`CourtBoundaryManager`).
   - **Gemini AI (`gemini-3.1-flash-lite`):** Quét số áo cầu thủ (`RosterScanResult`) và phân tích clip ra các sự kiện bóng rổ chuẩn FIBA (`ClipAnalysisResult`, `BasketballPlayEvent`: 2PT, 3PT, FT, OREB/DREB, AST, STL, BLK, TO, FOUL).
3. **Đầu ra:**
   - Giao diện tracking + FIBA Box Score trực tiếp tại `http://127.0.0.1:5000` và API JSON `GET /api/live_summary`.
   - Cầu nối `GET /api/ai-tracker` trong `web/app/api/ai-tracker/route.ts` giúp `web/` (quản trị giải, lịch thi đấu, bảng điểm, biên bản điện tử) đồng bộ số liệu từ AI Tracker.

## 3. Cách chạy nhanh (Windows)
1. Cài dependencies lần đầu:
   - `cd web && npm install`
   - `cd ai-tracker && pip install -r requirements.txt`
2. Chạy cả 2 thành phần bằng `start.bat` (hoặc mở 2 terminal: `npm run dev` trong `web/` và `python run.py` trong `ai-tracker/`).

## 4. Lưu ý minh bạch & an toàn AI (BNU-DESK)
- Không lưu cứng Gemini API Key trong mã nguồn; nhập qua console lúc khởi chạy và che khi quay video demo.
- Cần ghi nhận các trường hợp AI dễ sai lệch (che khuất cầu thủ, mất số áo, ánh sáng yếu, trùng màu áo) để đối chiếu và cải tiến qua từng vòng.
