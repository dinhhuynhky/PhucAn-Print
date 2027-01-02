# Nhật ký thay đổi

Mỗi bản có một mục `## <Version> — <Ngày phát hành>`. Các gạch đầu dòng của mục được
`tools/package_firmware.py` đưa vào `version.json`, nên đây cũng là nội dung hiện trên trang
Hệ thống và cập nhật của mạch. Viết ngắn, cho người dùng đọc, tối đa 600 byte mỗi mục.

RC là bản chờ thử trên máy in thật. Thử đạt thì phát hành lại cùng số, bỏ đuôi RC.

## 3.0.0-RC13 — 02/01/2027

- Mạch gửi mã máy, phiên bản, số trang đã in về Phúc An mỗi 10 phút, trước đây mỗi giờ. Vẫn không gửi tài liệu, tắt ở Cài đặt, Gửi số liệu.
- Có sẵn phần đặt IP tĩnh và hiện MAC lúc cài Wi-Fi của bản RC12.
- Mới thử giả lập, chưa thử trên máy thật.

## 3.0.0-RC12 — 02/01/2027

- Lúc cài Wi-Fi có mục Nâng cao để đặt IP tĩnh, dùng cho mạng không tự cấp IP.
- Vào được Wi-Fi nhưng router không cấp IP thì báo đúng như vậy, không còn báo sai mật khẩu.
- Trang cài Wi-Fi hiện MAC của mạch để giữ chỗ IP trên router.
- Mới thử giả lập, chưa thử trên máy thật.

## 3.0.0-RC10 — 31/12/2026

- Mạch tự gửi mã máy, phiên bản, số trang đã in về Phúc An mỗi giờ, không gửi tài liệu. Tắt ở Cài đặt, Gửi số liệu. Mạch đã tắt thì giữ tắt.
- Trang thiết lập lần đầu có thỏa thuận sử dụng và nút Đồng ý.
- Server chưa có bản cập nhật thì mạch nói đúng như vậy, không báo lỗi Internet.
- Mới thử giả lập, chưa thử trên máy thật.

## 3.0.0-RC9 — 31/12/2026

- Mạch lấy bản cập nhật có chữ ký từ server Phúc An. Phúc An chọn được mạch nào nhận bản thử.
- Nhận diện riêng: có mã kích hoạt thì đổi được logo, tên, địa chỉ trên trang in thử.
- Gửi số liệu (phiên bản, số trang) cho Phúc An, chỉ khi bạn cho phép.
- Mỗi mạch có tên mạng riêng, ví dụ phucan-print-3fa2.local. Tên máy in và Wi-Fi đã đặt giữ nguyên.
- Mới thử giả lập, chưa thử trên máy thật.

## 3.0.0-RC8 — 31/12/2026

- Lần in hỏng có mã lỗi. Trang Báo lỗi có bảng mã đầy đủ và danh sách lỗi gần đây.
- Dòng trạng thái ghi khay giấy đang dùng và đúng số trang.
- Mới thử giả lập, chưa in trên máy thật.

## 3.0.0-RC7 — 31/12/2026

- Chỉ có ở bản Canon LBP. LBP2900, LBP3300: lúc máy rảnh, mạch thử hỏi số trang máy in tự lưu, ghi vào /diagnostics.txt để kỹ thuật xem.
- Mới thử giả lập, chưa thử trên máy thật.

## 3.0.0-RC6 — 31/12/2026

- Canon LBP3300: kéo giấy từ khay dưới. Mặc định dùng Khay 1, đổi ở Cài đặt, Máy in, hoặc chọn khi in.
- LBP3300: khay đã chọn hết giấy thì web báo và chờ, nạp giấy xong in tiếp.
- Canon LBP (CAPT): in hỏng thì web hiện mã lỗi E03, E04, E05, E06.
- Mới thử giả lập, chưa in trên LBP3300 thật.

## 3.0.0-RC5 — 31/12/2026

- Sửa logo Phúc An bị bể trên trang in thử.
- Canon LBP (CAPT): bản in thường không còn mất màu xám nhạt, các mức xám 50 đến 70% tách nhau rõ.
- Trang in thử của RC4 đã in đủ trang trên LBP2900 thật. Hai phần sửa ở bản này mới thử giả lập.

## 3.0.0-RC4 — 31/12/2026

- Trang in thử mới, đầy trang A4, có logo Phúc An, thước đo và gợi ý đọc lỗi. Nút trên mạch in cùng mẫu với web.
- Trang in thử ghi tên máy in, số SN, số trang đã in, IP và phiên bản.
- Mạch bắt đầu đếm số trang đã in.
- Tên gợi ý khi cài mới là Phuc An Printer. Mạch đã cài giữ tên cũ, đổi trong Cài đặt, Máy in, Về mặc định.
- Mới thử giả lập, chưa in trên máy thật.

## 3.0.0-RC3 — 29/12/2026

- Canon LBP2900: nhấn nút Giấy 5 lần để mở Wi-Fi cài đặt, đèn Giấy nháy khi đang mở.
- LBP2900 lắp mạch bên trong: tự bật nhận cáp qua GPIO6, nhường khi máy tính cắm cổng USB-B.
- Web hiện "Máy tính đang dùng máy in" thay cho lỗi E01 lúc nhường.
- Mới thử giả lập, chưa in trên máy thật.

## 3.0.0-RC2 — 29/12/2026

- Khung báo lỗi ở đầu mọi trang: đang lỗi gì, mã E01 đến E06.
- Trang Báo lỗi trong Cài đặt: cách xử lý từng bước, lệnh in bị dừng, bảng mã lỗi.
- Wi-Fi, IP và tên máy in được giữ nguyên.
- Chưa in thử trên máy thật.

## 3.0.0-RC1 — 29/12/2026

- Sửa lỗi bản 29/12/2026: máy in chưa đặt tên riêng bị đổi thành "Print Server ESP 32".
- Tên mạng mới: phucan-print.local.
- Phiên bản ghi theo số, có RC, ngày phát hành và nội dung thay đổi.
- Trang Tổng quan gọn hơn.
- Wi-Fi, IP và tên máy in đã đặt được giữ nguyên.
- Chưa in thử trên máy thật.

## 29/12/2026 — 29/12/2026

- Giao diện mới UI v3 cho trang thiết lập, trang quản lý và trang nạp, có nền sáng và tối.
- Trang nạp có công cụ tìm mạch còn nhớ Wi-Fi cũ, trong mạng hoặc qua USB.
- Lỗi đã biết: máy in chưa đặt tên riêng bị đổi thành "Print Server ESP 32", sửa ở 3.0.0-RC1.
- Chưa in thử trên máy thật.

## 28/12/2026 — bản thử, không phát hành online

- Giao diện mới ưu tiên điện thoại, dùng logo chính thức, chức năng hiện theo từng dòng máy.
- Thiết lập Wi-Fi lần đầu trong một trang, dùng được khi chưa có Internet.
- Đưa các trang cũ về chung một giao diện.

## 25/12/2026.2 — 25/12/2026

- Bản Phúc An Print đầu tiên có OTA riêng, đủ 6 bản firmware.
- Giao diện mới sáng và gọn, thêm mã lỗi E01 đến E06 cho kỹ thuật.
- Trang nạp firmware ngay trên trình duyệt.
- Chưa in thử trên máy thật.
