# USB Printer PCL5 PS Brother ESP 32 — 3.0.0-RC1

**Ngày phát hành** 29/12/2026 · **Profile** `standard` · **Model** `generic`

- Sửa lỗi bản 29/12/2026: máy in chưa đặt tên riêng bị đổi thành "Print Server ESP 32".
- Tên mạng mới: phucan-print.local.
- Phiên bản ghi theo số, có RC, ngày phát hành và nội dung thay đổi.
- Trang Tổng quan gọn hơn.
- Wi-Fi, IP và tên máy in đã đặt được giữ nguyên.
- Chưa in thử trên máy thật.

Để cập nhật OTA, dùng [firmware.bin](firmware.bin) của đúng profile đang chạy. Khi nạp qua USB, dùng bốn tệp và địa chỉ trong [manifest.json](manifest.json). Đối chiếu [SHA256SUMS](SHA256SUMS) trước khi nạp.

---

# Phúc An Print

Biến máy in USB thành máy in Wi-Fi bằng mạch ESP32-S3 N16R8: in từ iPhone, Android, Mac, Windows
không cần cài driver, có trang web riêng để in PDF và ảnh.

Phúc An Computer, 173 Lý Thái Tổ, P. Long Xuyên, An Giang. Điện thoại 0947353622.

## Nạp firmware

Cách dễ nhất: mở trang nạp bằng Chrome hoặc Edge trên máy tính, chọn máy in, cắm mạch, bấm nạp.
Trên mạng: https://dinhhuynhky.github.io/PhucAn-Print/. Bản một file, không cần mạng: `cd flasher && npm ci && npm run offline`.

Nạp tay thì lấy file trong `firmware/<hãng>/<máy>/`, ví dụ Canon LBP ở `firmware/canon/lbp2900/`:

| File | Địa chỉ |
|---|---|
| `bootloader.bin` | `0x0` |
| `partitions.bin` | `0x8000` |
| `ota_data_initial.bin` | `0xf000` |
| `firmware.bin` | `0x20000` |

Nạp xong, vào Wi-Fi `PhucAn-Print-XXXX`, mở `http://192.168.4.1/setup` và chọn mạng của tiệm hoặc nhà.

## Build

```bash
pio run -e canon        # hoặc hp, hp_p1008, pixma, standard, thermal
python tools/package_firmware.py --env canon
```

Các bản đã phát hành và nội dung thay đổi: [CHANGELOG.md](../../../CHANGELOG.md). Quy ước phát triển, mã lỗi và kế hoạch màn hình: [docs/PHUCAN.md](../../../docs/PHUCAN.md).

## Giấy phép

GPL-3.0-or-later, xem [LICENSE](LICENSE). Giao diện web do Phúc An làm mới ngày 25/12/2026.
Phần lõi in được sửa đổi từ các dự án mã nguồn mở, ghi ở [NOTICE.md](NOTICE.md).
