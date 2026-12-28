# Roadmap: nhiều máy in qua USB Hub, RAW TCP 9100–9103

Trạng thái: **mới khảo sát tài liệu, chưa triển khai, chưa thử phần cứng**. Không thuộc PRINT-UX-001.

## Hiện trạng

`src/usb_printer.c` chỉ nhận một thiết bị, không hỗ trợ hub. RAW dùng cổng 9100; máy in CAPT không nhận RAW.

## Khảo sát ATC Energy

Tìm trên web ngày 28/12/2026 **không thấy tài liệu công khai** của ATC Energy Print Server. Phần dưới chỉ đọc từ ảnh giao diện Owner gửi, chưa biết phần cứng và cách họ làm.

| Trong ảnh ATC | Phúc An hiện có | Hướng |
|---|---|---|
| Thẻ Wi-Fi, Máy in, Cổng RAW | Tổng quan có Wi-Fi và máy in, RAW nằm trong mục kỹ thuật | Giữ, RAW là việc của kỹ thuật |
| Bảng cổng USB, máy in, trạng thái, nút Gán và Xóa gán | 1 máy in, chưa có bảng | Roadmap, bước 3 và 5 |
| Mỗi máy in một cổng RAW | Một cổng 9100 | Roadmap, 9100–9103 |

RAW chỉ chuyển dữ liệu đã dựng sẵn, máy tính vẫn cần driver đúng model. Máy CAPT (LBP2900) cần trao đổi hai chiều nên không dùng RAW được.

## Giới hạn của ESP32-S3

- ESP-IDF có hỗ trợ hub khi bật `CONFIG_USB_HOST_HUBS_SUPPORTED`. Thiết bị sau hub phải cùng tốc độ với cổng trên,
  và chưa xử lý quá dòng hay lỗi khởi tạo cổng.
- Bộ USB có 8 kênh. Mỗi thiết bị cần 1 kênh để nhận diện, thêm kênh khi mở để in.
- Ước tính, chưa đo: hub khoảng 2 kênh, mỗi máy in khoảng 3, nên mở được khoảng 2 máy cùng lúc.
  Muốn 4 máy thì chỉ mở máy nào đang in.
- Hub cần nguồn riêng.

Nguồn: [USB Host, ESP-IDF 5.3.3](https://docs.espressif.com/projects/esp-idf/en/v5.3.3/esp32s3/api-reference/peripherals/usb_host.html),
[esp-usb](https://docs.espressif.com/projects/esp-usb/en/latest/esp32s3/usb_host.html).

## Nếu làm

1. Bản thử riêng: hub có nguồn cùng 2 máy in, đo số kênh và RAM.
2. Nhận từng máy theo VID, PID, serial. Hai máy trùng serial thì phân biệt theo cổng hub.
3. Gán cố định cổng 9100–9103 cho từng máy, hàng chờ riêng, một máy lỗi không chặn máy khác.
4. Mỗi máy một tên AirPrint.
5. Giao diện: thêm danh sách máy in và nút Gán, Bỏ gán (tham khảo ATC Energy Print Server).

Owner đã chốt ngày 26/12/2026: bản ESP32 cho 1 máy in, nơi nhiều máy dùng bản máy chủ Linux.
Làm mục này là thay đổi quyết định đó, nên cần Owner xác nhận trước.
