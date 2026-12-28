# Phúc An Print: quy ước phát triển

## Phát hành và OTA

Mạch đọc `firmware/<hãng>/<máy>/version.json` trên nhánh `main` của `dinhhuynhky/PhucAn-Print`
35 giây sau khi có Wi-Fi, rồi 6 giờ một lần. **Đẩy bản có ngày mới hơn lên `main` là mọi mạch bật tự
cập nhật sẽ tự nạp**, kể cả mạch của khách. In thử trên máy thật trước. Làm tính năng mới ở nhánh khác.

1. Tăng `PROJECT_VER` trong `CMakeLists.txt` (`DD/MM/YYYY`, thêm `.2`, `.3` nếu ra nhiều bản trong ngày).
2. `pio run -e canon`, rồi `python tools/package_firmware.py --env canon --notes "..."`.
3. Nạp USB, in thử, commit cả thư mục `firmware/`.

Repo phải public thì OTA mới chạy. Giao mạch cho khách phải kèm giấy phép và mã nguồn đúng bản đó.

## Trang nạp

Mã ở `flasher/`. `npm run build` tạo `docs/index.html` cho GitHub Pages (nguồn: nhánh `main`, thư mục
`/docs`), trang này luôn tải firmware mới nhất trong repo. `npm run offline` tạo một file HTML chứa sẵn cả 6 bản.
Thêm mã máy in: sửa `flasher/models.js`.

Tìm mạch còn nhớ Wi-Fi cũ: nút trên trang nạp hỏi địa chỉ qua cổng UART (`flasher/improv.js`), còn
`docs/tim-mach.bat` quét mạng trên Windows và nhận ra mạch qua `/api/update`. Trang HTTPS không tự quét
được mạch trong mạng nội bộ vì mạch chỉ có HTTP.

## Giao diện

- Web panel: `web/src`. Màu và kiểu chung ở `web/src/app.css`, chữ ở `web/src/lib/i18n.svelte.ts`.
- Trang nằm trong firmware (cài Wi-Fi lần đầu, IP, cập nhật, nhật ký): `src/page_style.h`.
- Tên và địa chỉ tiệm: `src/brand.h` và `web/src/lib/brand.ts`, sửa cả hai.

## Mã lỗi

Web panel và màn hình trên hộp dùng chung bảng này. Bảng trong mã: `web/src/lib/printer-status.ts`.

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
Không dùng GPIO19/20 (USB), 33 đến 37 (PSRAM), 48 (đèn RGB), 0, 4, 5 (nút).
