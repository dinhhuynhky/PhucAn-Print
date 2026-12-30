# Cầu nối in (bản thử)

Trạng thái: **mới thử giả lập, chưa chạy trên mạch, máy in, iPhone hay Windows thật. Chưa phát hành.**

Bản firmware `bridge` không gắn máy in. Mạch đứng trong Wi-Fi của người dùng, hiện ra như một máy in AirPrint,
rồi chuyển nguyên lệnh in tới một máy in mạng mà người dùng không tự thấy được, ví dụ máy in ở tầng khác có
Wi-Fi riêng. Không sửa router, AP hay DHCP.

## Dùng thử

1. Nạp bản `bridge`, vào Wi-Fi cài đặt của mạch và chọn Wi-Fi của người dùng.
2. Mở địa chỉ của mạch trên trình duyệt, nhập địa chỉ IP của máy in, bấm **Lưu và kiểm tra**.
3. Hiện "Sẵn sàng in" thì máy in xuất hiện trong danh sách in của điện thoại.

Đổi sang máy in khác phải giữ nút BOOT 5 giây, để người khác trong Wi-Fi không trỏ mạch sang thiết bị khác.

## Cách làm

| Phần | Ở đâu |
|---|---|
| Chuyển byte giữa người dùng và máy in, hỏi thông tin máy in | `components/print_bridge`, chạy được trên máy tính |
| Lưu địa chỉ, quảng bá mDNS, trang nhập địa chỉ | `src/bridge_esp.c`, `src/bridge_page.h` |
| Kiểm thử | `python3 tools/test_print_bridge.py` |

- Cổng 631 chuyển tới cổng IPP của máy in, cổng 9100 tới cổng 9100. Trang của mạch ở cổng 80.
- Tối đa 6 kết nối cùng lúc. Máy in ngừng nhận (hết giấy) thì phía gửi chờ, mạch không giữ cả tài liệu.
- Tên, định dạng và UUID quảng bá lấy từ chính máy in, vì điện thoại đối chiếu với câu trả lời IPP.

## Giới hạn

- Bản này chỉ dùng được khi mạch **mở được địa chỉ IP của máy in**. Hai mạng tách hẳn cần thêm mạch thứ hai và
  kết nối P2P, chưa làm.
- Máy in phải nhận AirPrint/IPP. Máy chỉ có cổng 9100 cần driver trên máy tính.
- Chưa sửa địa chỉ máy in tự ghi trong câu trả lời IPP (`printer-uri-supported`). Máy khách nào dùng lại địa chỉ
  đó sẽ không in được. Cần thử với Windows và máy in thật.
- Máy in bắt buộc IPPS, hoặc kiểm tra tên trong phần `Host`, có thể từ chối.
- Wi-Fi bật AP isolation thì điện thoại không thấy mạch.
