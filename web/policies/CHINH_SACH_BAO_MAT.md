# CHÍNH SÁCH BẢO MẬT VÀ BẢO VỆ DỮ LIỆU CÁ NHÂN
**Hệ thống Quản trị & Điều hành Giải đấu Thể thao — BTC GIẢI ĐẤU (BNU-DESK)**  
*Phiên bản hiệu lực: 25/10/2026*

---

## 1. Giới thiệu và Phạm vi áp dụng

Chào mừng bạn đến với **BTC GIẢI ĐẤU** (vận hành tại tên miền `BNU-DESK` và bộ ứng dụng ngoại tuyến DTR Tournament Desk). Chúng tôi cam kết bảo vệ dữ liệu cá nhân và tôn trọng quyền riêng tư của tất cả người dùng, bao gồm Ban tổ chức giải (BTC), Đội ngũ trọng tài, Thư ký bàn, Vận động viên (VĐV), Lãnh đội và Khán giả theo dõi giải đấu.

Chính sách bảo mật này giải thích cách thức chúng tôi thu thập, sử dụng, lưu trữ, bảo vệ và phân tách dữ liệu cá nhân theo quy định của pháp luật Việt Nam, đặc biệt là **Nghị định số 13/2023/NĐ-CP của Chính phủ về bảo vệ dữ liệu cá nhân**, Luật An toàn thông tin mạng 2015 và các chuẩn mực bảo vệ dữ liệu quốc tế.

---

## 2. Các loại dữ liệu chúng tôi thu thập

Tùy thuộc vào vai trò và cách thức bạn tương tác với hệ thống, chúng tôi có thể thu thập các danh mục dữ liệu sau:

### 2.1. Dữ liệu tài khoản Ban tổ chức (Chủ giải đấu)
- **Thông tin đăng ký/đăng nhập:** Họ và tên, địa chỉ email, ảnh đại diện tài khoản Google (khi sử dụng đăng nhập Google OAuth).
- **Thông tin xác thực:** Khóa nhận diện người dùng (User ID mã hóa `supabase:<uuid>`), token phiên đăng nhập (JWT). Chúng tôi tuyệt đối không lưu trữ mật khẩu dưới dạng văn bản thuần (plaintext).
- **Dữ liệu giải đấu khởi tạo:** Tên giải đấu, địa điểm tổ chức, nội dung thi đấu, giới thiệu giải và chế độ hiển thị (công khai, riêng tư, không công khai).

### 2.2. Dữ liệu Đội thi đấu, Vận động viên & Lãnh đội
- **Thông tin đội bóng:** Tên đội tham gia, bảng đấu được bốc thăm, thứ hạng hạt giống.
- **Thông tin vận động viên:** Họ tên vận động viên, số áo thi đấu, lỗi cá nhân và điểm số ghi nhận trên sân.
- **Thông tin liên lạc lãnh đội:** Họ tên lãnh đội/đội trưởng, số điện thoại liên lạc (phục vụ việc thông báo lịch thi đấu và điều phối của BTC).
- **Tình trạng lệ phí:** Ghi chú trạng thái nộp lệ phí tham gia giải (phục vụ công tác kế toán nội bộ của BTC).

### 2.3. Dữ liệu Trọng tài & Bàn thư ký
- Họ tên trọng tài chính, trọng tài phụ, thư ký bấm giờ và người ghi biên bản.
- Chữ ký xác nhận số hóa hoặc dấu tích phê duyệt biên bản trận đấu điện tử 3x3 (Scoresheet).

### 2.4. Dữ liệu kỹ thuật & Nhật ký truy cập
- Địa chỉ IP, loại trình duyệt (Browser), thiết bị truy cập, thời gian kết nối, nhật ký đồng bộ hóa bảng điểm (BroadcastChannel & WebSocket/Sync).
- Dữ liệu cấu hình giao diện lưu trữ tại máy khách (LocalStorage theme, tỉ lệ màn hình chia đôi).

---

## 3. Mục đích và Cách thức xử lý dữ liệu

Dữ liệu được thu thập chỉ nhằm phục vụ trực tiếp cho việc vận hành giải đấu thể thao, cụ thể:
1. **Quản trị thi đấu:** Tạo lập cấu trúc giải đấu, bốc thăm chia bảng, tính toán hiệu số, xếp hạng và lên sơ đồ vòng loại trực tiếp (Knockout/Bracket).
2. **Hiển thị trực tiếp cho khán giả:** Cung cấp đường dẫn xem lịch thi đấu, tỉ số thời gian thực và bảng xếp hạng trên các thiết bị di động, máy tính của khán giả.
3. **Phục vụ bàn thư ký & trọng tài:** Vận hành bảng điểm LED điện tử trực tiếp (Live Scoreboard) với đồng hồ 12 giây Shot Clock, đồng hồ trận đấu và biên bản thi đấu bóng rổ 3x3.
4. **Bảo mật và chống gian lận:** Xác thực quyền hạn của chủ giải, ngăn chặn hành vi sửa đổi trái phép kết quả trận đấu, phát hiện và phòng vệ các cuộc tấn công mạng.

---

## 4. Cơ chế Phân tách Dữ liệu & Bảo vệ Quyền riêng tư (Privacy by Design)

Hệ thống được thiết kế theo nguyên tắc bảo vệ quyền riêng tư mặc định:

```mermaid
flowchart TD
    RawData["Dữ liệu gốc tại Cơ sở dữ liệu"] --> Filter{"Máy chủ phân quyền"}
    Filter -->|"Chủ giải (BTC)"| OwnerView["Toàn bộ dữ liệu: SĐT, Lệ phí, Tác vụ, Biên bản"]
    Filter -->|"Khán giả & Khách vãng lai"| SpectatorView["Safe Projection Whitelist: Chỉ hiển thị Tên đội, Tỉ số, Lịch thi đấu"]
```

### 4.1. Cơ chế lọc dữ liệu máy chủ (Projection Whitelist)
Khi khán giả hoặc người dùng chưa đăng nhập truy cập xem giải đấu, máy chủ Cloudflare Worker chủ động loại bỏ hoàn toàn các trường dữ liệu nhạy cảm:
- **Số điện thoại lãnh đội (`t.captain`):** Không bao giờ gửi về máy khách của khán giả.
- **Tình trạng nộp lệ phí (`t.paid`):** Hoàn toàn bảo mật trong nội bộ BTC.
- **Danh sách công việc chuẩn bị (`tasks`):** Chỉ hiển thị cho tài khoản chủ giải.
- **Biên bản chi tiết & chữ ký trọng tài (`scoresheet`):** Không công khai ra bên ngoài khi chưa có sự cho phép của BTC.

### 4.2. Chế độ che số điện thoại khi trình chiếu (Privacy Mask)
Tại bàn thư ký nhà thi đấu, khi laptop của BTC được kết nối máy chiếu, màn hình TV LED hoặc chia sẻ màn hình qua livestream, BTC có thể kích hoạt nút **`🔒 Ẩn SĐT`**. Hệ thống sẽ tự động chuyển đổi toàn bộ số điện thoại cá nhân của lãnh đội thành định dạng `****`, ngăn ngừa hoàn toàn nguy cơ rò rỉ thông tin cá nhân ra nơi đông người.

### 4.3. Cơ chế tự động giải phóng bộ nhớ (Heap Purging)
Khi BTC tải lên danh sách đăng ký từ Google Forms hoặc tệp Excel (.xlsx/.csv), tệp này thường chứa các cột dữ liệu khảo sát cá nhân không liên quan (Số CCCD, email cá nhân, mã sinh viên, dấu thời gian...). Hệ thống chỉ bóc tách các cột cần thiết (Tên đội, Lãnh đội), đồng thời **tự động xóa sạch toàn bộ mảng dữ liệu tạm trong bộ nhớ RAM** ngay khi hộp thoại đóng lại, không lưu vết trên trình duyệt.

---

## 5. Thời gian lưu trữ và Quyền của Chủ thể dữ liệu

### 5.1. Thời gian lưu trữ
- Dữ liệu giải đấu được lưu trữ trên cơ sở dữ liệu đám mây Cloudflare D1 cho đến khi Chủ sở hữu giải đấu thực hiện xóa hoặc yêu cầu hủy bỏ.
- Dữ liệu thử nghiệm ngoại tuyến (Test Mode) chỉ tồn tại trong bộ nhớ `localStorage` của trình duyệt trên thiết bị của bạn và hoàn toàn biến mất khi bạn chọn làm sạch dữ liệu duyệt web.

### 5.2. Quyền của bạn theo Nghị định 13/2023/NĐ-CP
- **Quyền được biết và tiếp cận dữ liệu:** Bạn có quyền xem toàn bộ thông tin tài khoản và giải đấu của mình bất kỳ lúc nào.
- **Quyền chỉnh sửa dữ liệu:** Bạn có quyền sửa đổi thông tin đội bóng, tên VĐV, lịch thi đấu và thông tin cá nhân của mình.
- **Quyền tải bản sao dữ liệu (Data Portability):** Hệ thống cung cấp sẵn tính năng **"Xuất bản sao JSON"** và **"Xuất Excel (.xlsx / .csv)"** chỉ bằng một cú nhấp chuột.
- **Quyền yêu cầu xóa dữ liệu:** Bạn có quyền yêu cầu xóa bỏ vĩnh viễn tài khoản và các giải đấu liên quan bằng cách gửi yêu cầu tới Ban Quản Trị.

---

## 6. Biện pháp An toàn và Bảo mật Kỹ thuật

Chúng tôi áp dụng các tiêu chuẩn an ninh mạng đa lớp:
- **Mã hóa đường truyền:** 100% kết nối qua giao thức HTTPS bảo mật với chứng chỉ TLS 1.3.
- **Chính sách bảo mật nội dung (CSP):** Thiết lập `Content-Security-Policy`, chống tấn công Clickjacking bằng `X-Frame-Options: DENY` và `frame-ancestors 'none'`.
- **Phòng chống tấn công chèn mã (XSS & Injection):** Mọi dữ liệu do người dùng nhập đều được xử lý qua hàm lọc ký tự đặc biệt (`esc()`), đồng thời công thức bảng tính được vô hiệu hóa ký tự nguy hiểm (`=, +, -, @, \t, \r`) chống tấn công CSV/Excel Formula Injection.
- **Bảo vệ cơ sở dữ liệu:** 100% câu lệnh truy vấn SQLite trên Cloudflare D1 sử dụng Prepared Statements có ràng buộc tham số (`.bind()`), triệt tiêu hoàn toàn nguy cơ SQL Injection.
- **Chống lộ lọt khóa quản trị (Service-Role Guardrail):** Máy chủ được lập trình cơ chế tự ngắt nếu phát hiện cấu hình nhầm khóa Master `service_role` của Supabase, ngăn chặn nguy cơ rò rỉ khóa máy chủ ra bên ngoài.

---

## 7. Đơn vị quản lý và Thông tin liên hệ

Mọi thắc mắc, phản ánh hoặc yêu cầu thực thi quyền liên quan đến dữ liệu cá nhân, vui lòng liên hệ:
- **Đơn vị quản lý:** Ban Quản Trị Hệ Thống BTC GIẢI ĐẤU
- **Website chính thức:** []()
- **Email hỗ trợ:** [team@bnu-desk.local](mailto:team@bnu-desk.local)
- **Fanpage:** [Đội thi BNU-DESK](#)
- **Địa chỉ:** Tầng 4, Tòa nhà Công Nghệ DTR, Việt Nam.

*Chính sách này có thể được cập nhật theo định kỳ để phản ánh các thay đổi trong quy định pháp luật và nâng cấp tính năng bảo mật của hệ thống.*
