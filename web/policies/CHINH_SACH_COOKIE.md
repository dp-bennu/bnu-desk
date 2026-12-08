# CHÍNH SÁCH COOKIE VÀ LƯU TRỮ DỮ LIỆU CỤC BỘ
**Hệ thống Quản trị & Điều hành Giải đấu Thể thao — BTC GIẢI ĐẤU (BNU-DESK)**  
*Phiên bản hiệu lực: 25/10/2026*

---

## 1. Giới thiệu về Cookie và Công nghệ Lưu trữ Trình duyệt

Trang web **`BNU-DESK`** và ứng dụng **DTR Tournament Desk** sử dụng Cookie cùng các công nghệ lưu trữ dữ liệu tại máy khách (Browser Web Storage bao gồm `localStorage` và `sessionStorage`) nhằm mang lại trải nghiệm điều hành giải đấu thể thao mượt mà, tức thì và có khả năng hoạt động ngay cả khi sân vận động bị mất kết nối internet.

Chính sách này giải thích chi tiết các loại cookie và bộ lưu trữ chúng tôi sử dụng, mục đích của từng thành phần và cách bạn có thể kiểm soát chúng.

---

## 2. Cam kết Vàng: KHÔNG Sử Dụng Cookie Theo Dõi Bên Thứ Ba

Khác với nhiều trang web thương mại điện tử hoặc mạng xã hội, **BTC GIẢI ĐẤU tôn trọng tuyệt đối quyền riêng tư của bạn**:
- **KHÔNG sử dụng Cookie quảng cáo (Advertising Cookies):** Chúng tôi không hiển thị banner quảng cáo và không theo dõi thói quen mua sắm của bạn.
- **KHÔNG sử dụng Cookie theo dõi bên thứ ba (Third-Party Tracking Cookies):** Chúng tôi không gắn mã pixel theo dõi (như Facebook Pixel, TikTok Pixel hay các mạng lưới thu thập dữ liệu rác).
- **KHÔNG bán hay chia sẻ dữ liệu duyệt web** của Ban tổ chức hay Vận động viên cho bất kỳ công ty môi giới dữ liệu nào.

---

## 3. Danh mục Chi tiết các Thành phần Lưu trữ tại Máy khách

Để hệ thống hoạt động ổn định và chính xác trong các trận đấu thể thao cường độ cao, chúng tôi chỉ sử dụng các thành phần lưu trữ thiết yếu sau:

### 3.1. Cookie & Token Phiên Thiết yếu (Strictly Necessary)
| Tên thành phần | Loại lưu trữ | Thời gian lưu | Mục đích sử dụng |
|---|---|---|---|
| `sb-<project>-auth-token` | Cookie / LocalStorage | Phiên đăng nhập / 7 ngày | Lưu trữ khóa phiên xác thực người dùng an toàn (Supabase Auth PKCE). Giúp Ban tổ chức duy trì quyền quản trị giải đấu mà không phải đăng nhập lại liên tục. |
| `x-dtr-request` | Header phiên HTTP | Từng yêu cầu | Header tùy biến hợp lệ chống tấn công giả mạo yêu cầu chéo trang (CSRF Protection). |

---

### 3.2. Bộ nhớ Cục bộ Thiết yếu (LocalStorage)
`localStorage` cho phép hệ thống lưu trữ dữ liệu bền bỉ ngay trên trình duyệt máy tính hoặc điện thoại của bạn, giúp việc điều hành trận đấu diễn ra tức thì với độ trễ bằng 0ms mà không bị phụ thuộc vào tốc độ đường truyền mạng:

| Khóa dữ liệu (Key) | Mục đích chi tiết |
|---|---|
| `fiba3x3_live_state` | Lưu trữ trạng thái bảng điểm điện tử thời gian thực (điểm số, đồng hồ 12s, đồng hồ trận đấu, số lỗi đồng đội, thông báo hội ý). Dữ liệu này được truyền phát tức thì sang Màn hình chiếu LED (TV Display) cho khán giả và VĐV xem trên sân. |
| `fiba3x3_ld_theme` & `fiba3x3_ld_palette` | Ghi nhớ tùy chọn giao diện Màn hình LED của bàn thư ký (Chế độ Slate công nghệ cao, Dark mode chống chói, Bảng màu số điện tử Đỏ hoặc Đa sắc). |
| `scoresheet_split_ratio` | Ghi nhớ tỷ lệ chia đôi màn hình làm việc giữa Biên bản thi đấu 3x3 và bảng HUD điều khiển (50-50, 60-40 hoặc 70-30). |
| `dtr-score-check:[tourId,divId,matchId]` | Cơ chế giám sát đối soát độc lập: Tự động so sánh điểm số được ghi nhận bởi Trọng tài bấm giờ và Thư ký ghi biên bản. Nếu phát hiện lệch điểm quá 1.5 giây, hệ thống sẽ cảnh báo bằng dải màu vàng nổi bật để 2 trọng tài hội ý kịp thời. |
| `dtr-scoresheet-log:[tourId,divId,matchId]` | Nhật ký diễn biến trận đấu chi tiết từng giây (ghi điểm 1đ, 2đ, ném phạt, lỗi cá nhân, lỗi kỹ thuật, hội ý), hỗ trợ xuất file log kiểm tra và in biên bản A4 chuẩn 3x3. |
| `btc-browser-test-v1` | Lưu trữ toàn bộ dữ liệu giải đấu thử nghiệm ngoại tuyến (Offline Test Mode). Cho phép BTC trải nghiệm toàn bộ quy trình bốc thăm, xếp lịch và bấm điểm ngay cả khi máy tính hoàn toàn không cắm dây mạng hay kết nối Wi-Fi. |

---

### 3.3. Bộ nhớ Phiên Tạm thời (SessionStorage)
| Khóa dữ liệu (Key) | Thời gian tồn tại | Mục đích sử dụng |
|---|---|---|
| `dtr-return-hash` | Xóa ngay khi hoàn tất đăng nhập | Ghi nhớ liên kết giải đấu bạn đang theo dõi trước khi chuyển hướng sang màn hình đăng nhập Google OAuth. Sau khi đăng nhập thành công, hệ thống sử dụng khóa này để đưa bạn quay lại đúng màn hình giải đấu ban đầu. |

---

### 3.4. Kênh truyền dữ liệu nội bộ (BroadcastChannel)
Hệ thống sử dụng kênh `BroadcastChannel('fiba3x3_live_sync')` để đồng bộ tín hiệu không dây giữa Tab điều khiển của bàn thư ký và Tab màn hình máy chiếu LED trên cùng một thiết bị. **Kênh này chỉ truyền tín hiệu sự kiện trong bộ nhớ máy khách (In-Memory) và hoàn toàn không ghi vết vào ổ đĩa.**

---

### 3.5. Cơ chế Tự Giải Phóng Bộ Nhớ RAM (Heap Purging)
Khi Ban tổ chức tải lên tệp phản hồi Google Forms hoặc Excel (.xlsx/.csv), tệp này thường chứa các cột dữ liệu cá nhân không cần thiết (CCCD, email, dấu thời gian...). Hệ thống chỉ bóc tách tên đội và lãnh đội, đồng thời **xóa sạch toàn bộ các mảng dữ liệu tạm khỏi bộ nhớ RAM của trình duyệt ngay khi đóng hộp thoại**, đảm bảo không lưu giữ bất kỳ dữ liệu nhạy cảm nào trong bộ nhớ đệm.

---

## 4. Cách Quản lý và Xóa Cookie / Dữ liệu Trình duyệt

Bạn có toàn quyền kiểm tra, vô hiệu hóa hoặc xóa các cookie và bộ nhớ cục bộ bất cứ lúc nào thông qua cài đặt của trình duyệt:

- **Google Chrome / Microsoft Edge:**  
  Vào `Cài đặt` > `Quyền riêng tư và bảo mật` > `Dữ liệu trang web và cookie` > Tìm kiếm `BNU-DESK` > Chọn `Xóa dữ liệu`.
- **Apple Safari:**  
  Vào `Tuỳ chọn (Preferences)` > `Quyền riêng tư (Privacy)` > `Quản lý dữ liệu trang web (Manage Website Data)` > Chọn `BNU-DESK` > Bấm `Xoá (Remove)`.
- **Mozilla Firefox:**  
  Vào `Cài đặt` > `Quyền riêng tư & Bảo mật` > `Cookie và dữ liệu trang web` > `Quản lý dữ liệu...` > Chọn `Xóa`.

> [!WARNING] **Lưu ý quan trọng khi dọn dẹp LocalStorage:**  
> Nếu bạn đang sử dụng chế độ Thử nghiệm ngoại tuyến (Test Mode - chưa kết nối tài khoản đám mây), việc xóa sạch LocalStorage của trình duyệt sẽ làm mất dữ liệu giải đấu thử nghiệm đang lưu trên máy. Chúng tôi khuyến nghị bạn luôn sử dụng nút **"Xuất bản sao JSON"** trong mục Cài đặt trước khi tiến hành dọn dẹp trình duyệt.

---

## 5. Thay đổi Chính sách Cookie

Chúng tôi có thể cập nhật Chính sách Cookie này theo thời gian để phản ánh những cải tiến công nghệ hoặc thay đổi quy định pháp lý. Mọi điều chỉnh sẽ được ghi chú rõ ràng với mốc thời gian cập nhật trên đầu trang.

Nếu bạn có bất kỳ câu hỏi nào về chính sách lưu trữ của chúng tôi, vui lòng liên hệ:
- **Email hỗ trợ:** [team@bnu-desk.local](mailto:team@bnu-desk.local)
- **Fanpage:** [Đội thi BNU-DESK](#)
- **Website:** []()
