# Phúc An Print: quy ước phát triển

## Phát hành và OTA

Mạch đọc `firmware/<hãng>/<máy>/version.json` trên nhánh `main` của `dinhhuynhky/PhucAn-Print`
35 giây sau khi có Wi-Fi, rồi 6 giờ một lần. **Đẩy bản mới hơn lên `main` là mọi mạch bật tự
cập nhật sẽ tự nạp**, kể cả mạch của khách. In thử trên máy thật trước. Làm tính năng mới ở nhánh khác.

1. Trong `CMakeLists.txt`, tăng `PROJECT_VER` (`X.Y.Z-RCn`, bỏ `-RCn` khi đã in đạt trên máy thật) và đặt `RELEASE_DATE`.
   Thêm mục cùng phiên bản vào `CHANGELOG.md`; thiếu mục này thì không đóng gói được.
2. `pio run -e canon`, rồi `python tools/package_firmware.py --env canon`.
3. Nạp USB, in thử, commit cả thư mục `firmware/`.

Thứ tự phiên bản: `3.0.0-RC1` < `3.0.0-RC2` < `3.0.0` < `3.0.1` (`src/version_cmp.h`). Đến 29/12/2026 phiên bản
là ngày phát hành; mạch bản cũ vẫn coi bản đánh số là mới hơn. Mạch đã lên bản đánh số không quay về bản ghi ngày.

Repo phải public thì OTA mới chạy. Giao mạch cho khách phải kèm giấy phép và mã nguồn đúng bản đó.

## Mã kích hoạt, nhận diện riêng, thống kê thiết bị

Xem [MANAGE.md](MANAGE.md). Để trống `ACTIVATION_PUBKEY` và `DEVICE_SERVER_URL` thì firmware ẩn cả hai phần.

## Trang nạp

Mã ở `flasher/`. `npm run build` tạo `docs/index.html` cho GitHub Pages (nguồn: nhánh `main`, thư mục
`/docs`), trang này luôn tải firmware mới nhất trong repo. `npm run offline` tạo một file HTML chứa sẵn cả 6 bản.
Thêm mã máy in: sửa `flasher/models.js`.

Tìm mạch đã có Wi-Fi: `flasher/lan.js` tìm trong mạng ngay trên trang (Chrome, Edge bản mới, sau khi người dùng
cho phép truy cập mạng cục bộ), nhận ra mạch bằng `/icon.png` 128x128. `flasher/improv.js` hỏi địa chỉ qua cổng
UART, trang cũng tự hỏi sau khi nạp xong. Đổi biểu tượng hoặc `HOSTNAME` trong firmware thì sửa cả `flasher/`.

## Giao diện

- Web panel: `web/src`. Màu, nút, nền sáng tối dùng chung với trang nạp và trang thiết lập ở `web/src/design.css`; phần riêng của web panel ở `web/src/app.css`; chữ ở `web/src/lib/i18n.svelte.ts`.
- Quy tắc Design System: `docs/UX-003.md`. Chữ dùng font hệ thống. Chức năng nào hiện cho model nào: `web/src/lib/caps.svelte.ts`. Phần tài liệu, PDF, quét tải khi cần: `web/src/documents.ts`.
- `npm run build` chạy hai bước: web panel, rồi `setup.html` gói thành một tệp.
- Bản xem thử không cần mạch: `cd web && npm run preview:ui`. Trạng thái và việc còn lại: `docs/UX-001.md`.
- Trang thiết lập Wi-Fi: `web/src/Setup.svelte`, mạch trả ở `/setup`. Địa chỉ trang cũ chuyển hướng trong `src/airprint_esp.c` (`moved_http`).
- Tên và địa chỉ tiệm: `web/src/lib/brand.ts`. Tiền tố sóng thiết lập có cả ở `src/brand.h`, sửa cả hai.

## Mã lỗi

Web panel và màn hình trên hộp dùng chung bảng này. Bảng trong mã: `web/src/lib/printer-status.ts`
(mã và cách xử lý từng bước, hiện ở khung báo lỗi đầu trang và trang `#/errors`).

| Mã | `reasons` trong `/api/state` | Ý nghĩa |
|---|---|---|
| E01 | `offline-report` | Không thấy máy in ở cổng USB |
| E02 | `media-empty-error` | Hết giấy |
| E03 | `media-jam-error` | Kẹt giấy |
| E04 | `cover-open-error` | Nắp đang mở |
| E05 | `marker-supply-empty-error` | Hết mực hoặc chưa lắp hộp mực |
| E06 | `other-error` | Mất liên lạc với máy in, cần tắt bật hoặc cắm lại USB |
| W01 | `marker-supply-low-warning` | Sắp hết mực |

## Kế hoạch: màn hình 2.4 inch cho kỹ thuật (chưa làm)

Mã hiện có `components/oled` và `src/oled.c` cho OLED I2C nhỏ (GPIO41/42). Màn hình màu sẽ lấy dữ liệu
từ cùng chỗ đó: trạng thái, trang đang in, hàng chờ, mã lỗi, IP, sóng Wi-Fi, RAM, phiên bản.

Đề xuất ILI9341 SPI 320x240, chân dự kiến: SCK 12, MOSI 11, CS 10, DC 9, RST 14, đèn nền 13.
Không dùng GPIO19/20 (USB), 33 đến 37 (PSRAM), 48 (đèn RGB), 0, 4, 5 (nút), 6, 7 (nhường máy tính).

## Nút và đèn Paper của Canon LBP2900

`src/canon_panel.c` dùng nút Paper và đèn Paper (cam) của máy LBP2900, LBP3000 qua cáp USB, không hàn thêm dây.
Mã trạng thái và lệnh đèn lấy từ captdriver. Mới thử giả lập, chưa thử trên máy thật.

- Khi máy rảnh, nhấn nút Paper 5 lần liền (mỗi lần cách nhau dưới 2 giây): như giữ BOOT 5 giây, mở Wi-Fi cài đặt,
  giữ Wi-Fi đã lưu.
- Đèn Paper nháy khi Wi-Fi cài đặt đang mở, kể cả khi mạch mất Wi-Fi quá 1 phút. Tắt trước mỗi lệnh in.
- Không hỏi máy in khi đang in và 3 giây sau đó. Máy in không trả lời đúng thì thôi hỏi cho tới khi nối lại USB.
- Đèn nguồn (xanh): chưa biết lệnh USB nào điều khiển được.
- Cần xác nhận trên máy thật: bit nút có đổi khi máy rảnh không. Xem dòng `canon_panel` trong `/diagnostics.txt`.
- Kiểm tra: `host/capt_panel_host` và `python3 tools/test_canon_panel.py`.

## Máy tính và mạch dùng chung máy in LBP2900

Dành cho mạch lắp trong máy, hàn thẳng D+ D− lên formatter RM1-3078, cổng USB-B của máy in vẫn để cho máy tính.
`src/pc_share.c` (phần cứng), `src/pc_share_sm.h` (logic). Mới biên dịch và thử giả lập, **chưa thử trên máy thật**.

Nối dây: GPIO6 qua điện trở **1,2 kΩ** tới đầu trái R13 (in 822) trên formatter. GPIO7 nối vào cùng dây đó, phía sau
điện trở. Không nối chân 3V3 vào điểm này nữa.

- Máy tính luôn được ưu tiên. Thấy 5 V của máy tính thì mạch rời đường USB trong khoảng 0,1 giây, cho máy in thấy cáp rút
  rồi cắm lại, để máy tính nhận máy in. Rút cáp khoảng 1 giây thì mạch nhận lại máy in.
- Máy tính tắt mà cổng USB vẫn còn 5 V thì mạch vẫn coi là đang cắm.
- Cắm cáp máy tính giữa lúc đang in qua Wi-Fi: lệnh Wi-Fi đó bị hủy, trang giấy có thể hỏng.
- Trong lúc máy tính dùng: web ghi "Máy tính đang dùng máy in", không báo E01; lệnh in qua IPP nhận `server-error-busy`
  để điện thoại giữ lệnh và gửi lại; `/api/state` có `pcInUse`. Nút và đèn Paper không dùng được.
- Mạch không nối GPIO6/7, hoặc dây đang nối 3V3 mà GPIO6 để hở, tự nhận ra lúc khởi động và chạy như cũ.
- Nối thẳng GPIO6, GPIO7 không có điện trở: vẫn in qua Wi-Fi, nhưng không nhận ra máy tính cắm vào sau. Đừng cắm máy tính khi chưa có điện trở. Dòng `pc_share` trong `/diagnostics.txt` ghi điện áp đo được.
- Cần xác nhận trên máy thật: máy tính nhận và in ổn khi có dây của mạch gắn thêm vào D+ D−; mức điện áp khi có và không có máy tính.
- Kiểm tra: `host/pc_share_host`.
