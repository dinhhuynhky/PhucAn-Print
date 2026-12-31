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

## Bản cập nhật cho mạch

Mạch đọc `https://printservice.vitinhphucan.com/firmware/<hãng>/<máy>/version.json` 35 giây sau khi có Wi-Fi,
rồi 6 giờ một lần. Repo riêng tư nên không còn lấy từ GitHub.

1. Tăng `PROJECT_VER`, thêm mục vào `CHANGELOG.md`, build và đóng gói đủ 6 bản (`tools/package_firmware.py`), commit.
2. `python3 tools/package_release.py ban.tar.gz`: gồm firmware, trang nạp và mã nguồn của đúng commit đó.
3. Trên máy chủ: `docker compose exec -T app python /app/server.py add-release < ban.tar.gz`. Lúc này mạch chưa thấy gì.
4. Mở trang quản lý, mục **Bản cập nhật**, bấm **Phát chính thức** và nhập câu mật khẩu ký. Từ đây mạch tự cập nhật.

### Kênh dev

- Mỗi mạch ở kênh **chính thức** hoặc **dev**, đổi ở mục Mạch trên trang quản lý, không cần nạp USB. Ở đó cũng đổi được loại
  firmware (Canon LBP sang PCL, PS...). Chỉ làm được với mạch đang gửi số liệu và bật tự cập nhật.
- Mạch nhận lệnh khi báo về: mỗi giờ, mạch dev mỗi 10 phút, hoặc ngay khi bấm **Kiểm tra bản mới** trên trang của mạch.
- Đổi kênh thì mạch lấy đúng bản của kênh đó, kể cả số thấp hơn. Bản không chạy được thì mạch tự quay về bản trước và không thử lại bản đó.
- Tắt Gửi số liệu thì mạch tự về kênh chính thức.
- Mỗi loại máy in có một bản dev riêng. Loại nào chưa có bản dev thì mạch dev nhận bản chính thức.
- Tạo bản dev: build với `-DPRINTSERVER_DEV=L3250.1` (phiên bản thành `3.0.0-RC9-L3250.1`, mỗi lần sửa tăng số cuối), rồi
  `tools/package_firmware.py --env standard --build <thư mục build> --out <tạm>/standard/generic --notes "- Thử màu"`,
  rồi `tools/package_release.py ban.tar.gz --from <tạm>`. Trang quản lý không cho phát bản này ra kênh chính thức.

### Ghi chú

- Chữ ký ECDSA P-256 trên `PhucAn-Print:1:firmware:<bản>:<phiên bản>:<sha256>`, cùng khóa với mã kích hoạt. Firmware có
  `ACTIVATION_PUBKEY` chỉ cài bản có chữ ký đúng, nên giữ tên miền hay máy chủ thôi thì chưa đẩy được firmware lạ.
- **Mất khóa ký thì mạch đã bán không cập nhật từ xa được nữa**, phải nạp lại qua USB. Nạp USB không bị khóa, theo GPL-3.0.
- Đổi tên miền: phát một bản trỏ sang tên mới trước, giữ tên cũ tới khi mọi mạch đã lên bản đó.
- Bản đã phát không thay được tệp, muốn sửa thì tăng số phiên bản. **Ngừng chính thức** không kéo mạch lùi lại.
- Trang nạp USB ở `/nap`, cần đăng nhập. Tệp firmware thì ai biết địa chỉ cũng tải được, vì mạch phải tự tải.

## Giấy phép

Người nhận mạch, hay tải firmware, có quyền nhận mã nguồn đúng phiên bản (GPL-3.0). Nút **Mã nguồn** ở mỗi bản cho tệp để gửi khách.
Trang `/giay-phep` trên server và `/giay-phep.txt` trên mạch ghi giấy phép, tác giả và cách yêu cầu. Đừng xóa bản nào khỏi `data/releases` khi còn mạch dùng nó.

## Mạch gửi gì

Địa chỉ server ở `DEVICE_SERVER_URL`. Để trống thì mạch không gửi. Có địa chỉ thì từ 3.0.0-RC10 mạch
**tự gửi ngay từ đầu**; trang thiết lập lần đầu có thỏa thuận sử dụng và nút Đồng ý (`web/src/components/Terms.svelte`). Mạch không thiết lập
qua trang đó thì web của mạch báo việc này một lần kèm nút Tắt, và tắt được bất cứ lúc nào ở Cài đặt, Gửi số liệu.
Mạch đã tắt thì giữ tắt, kể cả sau khi cập nhật. (RC9 chỉ gửi khi có người bấm Cho phép.)

Mỗi giờ một lần, khi máy in rảnh: mã máy, phiên bản, bản nạp, số trang mạch đã đếm, IP trong mạng (từ RC11), và một chuỗi ngẫu nhiên
để server nhận ra mạch vừa bị xóa trắng rồi cài lại. Không gửi tên tệp, nội dung in hay tên Wi-Fi. Mã máy chính là địa chỉ MAC.
Mạch có gửi IP trong mạng thì server ghi thêm IP mạng ngoài; chỉ giữ địa chỉ mới nhất, xóa sau 24 giờ mạch im lặng. Server không trả lời thì mạch vẫn in bình thường.

- Gửi thêm mục mới thì tăng `TERMS` trong `src/device_report.c` để web của mạch báo lại, và sửa `Terms.svelte`, `ReportView.svelte`.

## Trang tìm mạch

`/tim` không cần đăng nhập. Server so IP mạng ngoài của người mở với các mạch báo về trong 2 giờ 15 phút, trả về IP trong mạng
và 4 ký tự cuối tên mạch, không trả gì khác. Tối đa 20 lần trong 5 phút mỗi địa chỉ.

- Mạch chỉ dùng IPv4, còn điện thoại hay đi IPv6 (Cloudflare không tắt IPv6 được ở gói miễn phí). Khi đó trang hỏi
  `stun.cloudflare.com` để biết IPv4 rồi gửi lên. Giá trị này do trình duyệt khai, nên người cố ý có thể khai IP của mạng khác
  và biết được IP trong mạng của mạch ở đó. Đừng thêm thông tin nào khác vào câu trả lời.
- Nhà mạng cho nhiều nhà chung một IP (CGNAT) thì có thể hiện cả mạch của nhà khác. Bấm vào sẽ không mở được.
- VPN, 4G thì không thấy.

## Lưu ý về số liệu

- Mạch chưa vào Internet, hoặc đã tắt gửi số liệu, thì server không thấy.
- Số trang do mạch đếm từ 3.0.0-RC4, không phải tổng của máy in. Xóa trắng mạch thì server cộng tiếp số cũ.
- Mã nguồn công khai nên người rành kỹ thuật gửi được số liệu giả; đừng dùng số trang để tính tiền.
- Ghi chú có tên hay số điện thoại khách là dữ liệu cá nhân: chỉ ghi phần cần, khách yêu cầu thì bấm Xóa.
