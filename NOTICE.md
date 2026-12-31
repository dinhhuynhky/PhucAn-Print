# Nguồn gốc mã

Dự án này là bản sửa đổi, bắt đầu ngày 25/12/2026. Các phần dưới đây thuộc về tác giả của chúng.
GPL và MIT yêu cầu giữ thông tin này khi phân phối.

| Phần | Nguồn | Giấy phép |
|---|---|---|
| Lõi máy chủ in, profile máy in | marion001/ESP32s3_N16R8-AirPrint (Vũ Tuyển), bản 23/12/2026 | GPL-3.0-or-later |
| Nền AirPrint/IPP | ngxson/esp32-usb-to-airprint (Xuan-Son Nguyen) | MIT, `LICENSE.upstream-MIT` |
| CAPT / Hi-SCoA | ValdikSS/captdriver (Alexey Galakhov và cộng sự) | GPL-3.0-or-later, `components/capt/` |
| XQX, JBIG | OpenPrinting/foo2zjs, jbigkit (Markus Kuhn) | `components/xqx/UPSTREAM.md` |
| Brother | brlaser (Peter De Wachter) | GPL-2.0-or-later, `components/brlaser/UPSTREAM.md` |
| Epson ESC/P-R (`components/printers/epson_escpr.c`) | epson-inkjet-printer-escpr 1.7.17 (Seiko Epson): thứ tự lệnh, khổ giấy, cách nén | GPL-2.0-or-later |
| Trang nạp (`docs/index.html`) | espressif/esptool-js | Apache-2.0 |
| puff | zlib (Mark Adler) | `components/hp_bootstrap/UPSTREAM.md` |

Logo và tên Phúc An (`web/src/brand/`) thuộc về cửa hàng Phúc An, không cấp phép lại theo GPL.

- `components/printers/test_sheet_data.c`: chữ trên trang in thử vẽ bằng phông [Inter](https://github.com/rsms/inter), Copyright The Inter Project Authors, SIL Open Font License 1.1.
