# Server quản lý mạch và mã kích hoạt

Mã ở `manage/` (Python, chỉ thư viện chuẩn, SQLite). Một trang để anh xem mạch nào đã vào mạng, đang online, đã in
bao nhiêu trang, và cấp mã kích hoạt phần **Nhận diện riêng** trên trang in thử.

## Chạy

`manage/package.sh` gói thành một thư mục. Trên máy chủ:

```sh
mkdir -p data && docker compose up -d
docker compose exec app python /app/server.py setup-code   # in ra /#setup=..., dùng một lần, trong 24 giờ
```

Server chỉ nghe ở `127.0.0.1:8096`. Đưa ra Internet bằng tunnel hoặc proxy có HTTPS. Địa chỉ `trycloudflare.com`
(`--profile thu`) đổi sau mỗi lần khởi động, chỉ để xem thử, **đừng ghi vào firmware**.
Quên mật khẩu: tạo `setup-code` mới. Sao lưu: `server.py backup <tệp>`. Kiểm tra: `python3 tools/test_manage.py`.

## Mã kích hoạt

- Mã máy là địa chỉ MAC gốc, không đổi khi nạp lại từ đầu.
- Mã kích hoạt là chữ ký ECDSA P-256 trên `PhucAn-Print:1:brand:<mã máy>`. Mạch tự kiểm tra, không cần Internet.
- Khóa bí mật tạo trong trình duyệt. Server chỉ giữ bản đã mã hóa bằng câu mật khẩu ký (PBKDF2, AES-256-GCM).
  Mất cả server lẫn tệp sao lưu, hoặc quên câu mật khẩu, thì không cấp được mã mới cho mạch đã bán.
- Người chiếm được server có thể sửa trang để lấy câu mật khẩu ở lần gõ sau, nên giữ kỹ máy chủ.
- Khóa **công khai** đặt ở `ACTIVATION_PUBKEY` trong `.env.example`. Để trống thì mạch không hiện phần này.
- GPL-3.0: người có mã nguồn được quyền sửa và bỏ phần kiểm tra. Khóa chỉ để phân biệt bản bán.

Kiểm tra: `make -C host activation_host && node tools/test_activation.mjs` (cần `libmbedtls-dev`).

## Mạch gửi gì

Địa chỉ server ở `DEVICE_SERVER_URL`. Để trống thì mạch không gửi và không hỏi. Có địa chỉ thì web của mạch hỏi một lần;
**chưa ai bấm cho phép thì chưa gửi**, tắt lại được bất cứ lúc nào ở Cài đặt, Gửi số liệu.

Mỗi giờ một lần, khi máy in rảnh: mã máy, phiên bản, bản nạp, số trang mạch đã đếm, và một chuỗi ngẫu nhiên
để server nhận ra mạch vừa bị xóa trắng rồi cài lại. Không gửi tên tệp, nội dung in, tên Wi-Fi hay địa chỉ mạng.
Server không lưu địa chỉ IP. Server không trả lời thì mạch vẫn in bình thường.

- Mạch chưa vào Internet, hoặc chưa được cho phép, thì server không thấy.
- Số trang do mạch đếm từ 3.0.0-RC4, không phải tổng của máy in. Xóa trắng mạch thì server cộng tiếp số cũ.
- Mã nguồn công khai nên người rành kỹ thuật gửi được số liệu giả; đừng dùng số trang để tính tiền.
- Ghi chú có tên hay số điện thoại khách là dữ liệu cá nhân: chỉ ghi phần cần, khách yêu cầu thì bấm Xóa.
