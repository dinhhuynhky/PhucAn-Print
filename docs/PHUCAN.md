# Phúc An Print: quy ước phát triển

## Phát hành và OTA

Mạch lấy bản mới từ server quản lý, xem [MANAGE.md](MANAGE.md). **Bấm Phát hành trên trang quản lý là mọi mạch bật tự
cập nhật sẽ tự nạp**, kể cả mạch của khách. In thử trên máy thật trước.

1. Trong `CMakeLists.txt`, tăng `PROJECT_VER` (`X.Y.Z-RCn`, bỏ `-RCn` khi đã in đạt trên máy thật) và đặt `RELEASE_DATE`.
   Thêm mục cùng phiên bản vào `CHANGELOG.md`; thiếu mục này thì không đóng gói được.
2. `pio run -e canon`, rồi `python tools/package_firmware.py --env canon`.
3. Nạp USB, in thử, commit cả thư mục `firmware/`, rồi `python3 tools/package_release.py` (MANAGE.md).

Thứ tự phiên bản: `3.0.0-RC1` < `3.0.0-RC2` < `3.0.0` < `3.0.1` (`src/version_cmp.h`). Đến 29/12/2026 phiên bản
là ngày phát hành; mạch bản cũ vẫn coi bản đánh số là mới hơn. Mạch đã lên bản đánh số không quay về bản ghi ngày.

Giao mạch cho khách phải kèm giấy phép và mã nguồn đúng bản đó.

## Mã kích hoạt, nhận diện riêng, thống kê thiết bị

Xem [MANAGE.md](MANAGE.md). Để trống `ACTIVATION_PUBKEY` và `DEVICE_SERVER_URL` thì firmware ẩn cả hai phần.

## Trang nạp

Mã ở `flasher/`. `tools/package_release.py` đóng trang này vào mỗi bản, mở ở `/nap` trên server quản lý. `npm run offline` tạo một file HTML chứa sẵn cả 6 bản.
Thêm mã máy in: sửa `flasher/models.js`.

Tìm mạch đã có Wi-Fi: `flasher/lan.js` tìm trong mạng ngay trên trang (Chrome, Edge bản mới, sau khi người dùng
cho phép truy cập mạng cục bộ), nhận ra mạch bằng `/icon.png` 128x128. `flasher/improv.js` hỏi địa chỉ qua cổng
UART, trang cũng tự hỏi sau khi nạp xong. Đổi biểu tượng trong firmware thì sửa cả `flasher/`.

## Tên của mạch

Hai mạch chung một mạng phải khác tên, nên tên mặc định có thêm bốn ký tự cuối của mã mạch (`src/board_name.h`),
giống sóng thiết lập `PhucAn-Print-3FA2`: địa chỉ `phucan-print-3fa2.local`, máy in `Phuc An Printer 3FA2`.

- Máy in đã đặt tên thì giữ nguyên. Mạch đã vào Wi-Fi từ bản cũ mà chưa đặt tên cũng giữ tên mặc định cũ, vì
  điện thoại và máy tính nhớ máy in theo tên. Muốn lấy tên mới: Cài đặt, Máy in, Về mặc định.
- Mạch đã vào Wi-Fi từ bản cũ (tới 3.0.0-RC8) vẫn trả lời thêm ở `phucan-print.local`. Có nhiều mạch như vậy thì chỉ
  một mạch trả lời tên này, các mạch còn lại mở bằng tên riêng.

## Giao diện

- Web panel: `web/src`. Màu, nút, nền sáng tối dùng chung với trang nạp và trang thiết lập ở `web/src/design.css`; phần riêng của web panel ở `web/src/app.css`; chữ ở `web/src/lib/i18n.svelte.ts`.
- Quy tắc Design System: `docs/UX-003.md`. Chữ dùng font hệ thống. Chức năng nào hiện cho model nào: `web/src/lib/caps.svelte.ts`. Phần tài liệu, PDF, quét tải khi cần: `web/src/documents.ts`.
- `npm run build` chạy hai bước: web panel, rồi `setup.html` gói thành một tệp.
- Bản xem thử không cần mạch: `cd web && npm run preview:ui`. Trạng thái và việc còn lại: `docs/UX-001.md`.
- Trang thiết lập Wi-Fi: `web/src/Setup.svelte`, mạch trả ở `/setup`. Địa chỉ trang cũ chuyển hướng trong `src/airprint_esp.c` (`moved_http`).
- Tên và địa chỉ tiệm: `web/src/lib/brand.ts`. Tiền tố sóng thiết lập có cả ở `src/brand.h`, sửa cả hai.

## Mã lỗi

Web panel, màn hình và nhật ký dùng chung một bảng: `components/airprint/error_codes.json` (tên, cách xử lý hai
thứ tiếng, nguồn nhận biết). Sửa xong chạy `python3 tools/gen_error_codes.py` để tạo lại `error_table.h` cho firmware
và bảng dưới đây; web đọc thẳng tệp JSON. **Không đổi nghĩa mã đã phát hành**, thêm lỗi mới thì thêm mã mới.

E01 đến E06: khách tự xử lý được. E1x: bên trong máy in. E2x: đường USB. E3x: tài liệu gửi tới.
E4x: Wi-Fi. E5x: cập nhật. E6x: quét. Wxx: cảnh báo, vẫn in được.

<!-- error codes: tools/gen_error_codes.py -->

| Mã | Ý nghĩa | Mạch nhận ra nhờ | Máy in |
|---|---|---|---|
| E01 | Không thấy máy in | Không có thiết bị lớp máy in nào ở cổng USB | Mọi máy |
| E02 | Hết giấy | CAPT: Cnt PRINT_REJECTED và Pap; PIXMA: MediaEmpty; máy khác: bit 5 của GET_PORT_STATUS. Trong Lần in vừa rồi: chờ giấy quá 10 phút | Mọi máy |
| E03 | Kẹt giấy | CAPT: Eng 0x0100, đọc hai lần liền; PIXMA: MediaJam | Canon LBP (CAPT), Canon PIXMA |
| E04 | Nắp máy in đang mở | CAPT: Eng 0x4000, đọc hai lần liền; PIXMA: DoorOpen, CoverOpen | Canon LBP (CAPT), Canon PIXMA |
| E05 | Hết mực hoặc chưa lắp hộp mực | CAPT: Eng 0x2000 (chưa lắp hộp mực, không báo được hết mực); PIXMA: MarkerSupplyEmpty, MarkerSupplyMissing | Canon LBP (CAPT), Canon PIXMA |
| E06 | Máy in báo lỗi hoặc bị treo | CAPT: ReserveUnit bị từ chối, hoặc cổng USB không nối lại được. Cũng là mã khi in hỏng mà không có dấu hiệu nào rõ hơn | Mọi máy |
| E11 | Máy in báo hỏng phần cứng, cần sửa | CAPT: Eng 0x0002 (Service Call). Máy in không gửi bộ phận nào hỏng | Canon LBP (CAPT) |
| E12 | Máy in báo sai kết nối bên trong | CAPT: Eng 0x0008 (Illegal Connection) | Canon LBP (CAPT) |
| E13 | Bo trong máy in mất liên lạc với nhau | CAPT: Cnt 0x10 (Engine Comm Error) | Canon LBP (CAPT) |
| E14 | Máy in không nhận đúng dữ liệu trang in | CAPT: Cnt 0x01 Overrun, 0x02 Underrun, 0x04 Missing EOP, 0x08 Invalid Data | Canon LBP (CAPT) |
| E15 | Máy in nhận lệnh nhưng không in xong | CAPT: máy vẫn trả lời nhưng bộ đếm trang không tăng, và không có cờ lỗi nào | Canon LBP (CAPT) |
| E21 | Bản firmware này không hỗ trợ máy in đang cắm | Thấy máy in nhưng VID, PID và IEEE 1284 ID không khớp driver nào trong bản đang chạy | Mọi máy |
| E22 | Mất kết nối USB khi đang in | Máy in biến mất khỏi cổng USB giữa lệnh in: tắt nguồn, tuột cáp hoặc sụt nguồn | Mọi máy |
| E23 | Máy in không nhận dữ liệu | Bulk OUT bị giữ quá 15 giây. HP P1006 chờ không giới hạn nên không báo mã này | Mọi máy trừ Canon PIXMA và HP P1006 |
| E24 | Máy in không trả lời | Bulk IN không có trả lời trong 15 giây | Canon LBP (CAPT) |
| E25 | Dữ liệu USB bị lỗi | Gói USB hỏng, hoặc trả lời CAPT sai cấu trúc | Mọi máy |
| E26 | Máy tính lấy máy in giữa lúc đang in | Có 5 V ở cổng USB-B giữa lệnh Wi-Fi (GPIO6, GPIO7) | Canon LBP2900 lắp mạch bên trong |
| E27 | Không nạp được firmware cho máy in HP | Máy cần tệp .dl khi mới bật; nạp lỗi, thiếu tệp hoặc không thấy FWVER sau khi nạp | HP P1005, P1006, P1007, P1008, P1505 |
| E31 | Tài liệu không in được | Dữ liệu không phải URF, PWG hợp lệ, hoặc độ phân giải không hỗ trợ | Mọi máy |
| E32 | Dữ liệu gửi tới bị đứt giữa chừng | Kết nối HTTP đóng hoặc hết giờ trước khi đủ dữ liệu | Mọi máy |
| E33 | Mạch không đủ bộ nhớ cho lệnh in | Không cấp phát được RAM hoặc PSRAM; lệnh xếp hàng lớn hơn 2 MiB | Mọi máy |
| E41 | Wi-Fi từ chối, có thể sai mật khẩu | Mã ngắt 2, 15, 202, 204 của ESP-IDF. Chỉ ghi khi hỏng ba lần liền | Mọi máy |
| E42 | Không tìm thấy sóng Wi-Fi | Mã ngắt 201, 210, 211, 212 của ESP-IDF. Chỉ ghi khi hỏng ba lần liền | Mọi máy |
| E43 | Mất kết nối Wi-Fi | Các mã ngắt khác của ESP-IDF, số ghi trong chi tiết. Chỉ ghi khi hỏng ba lần liền | Mọi máy |
| E51 | Không kiểm tra được bản cập nhật | Không đọc được version.json | Mọi máy |
| E52 | Cập nhật firmware thất bại | Không tải được tệp, sai SHA-256, sai mã máy hoặc tệp lớn hơn phân vùng | Mọi máy |
| E61 | Quét không thành công | Lỗi từ giao thức quét, ghi trong chi tiết | Canon PIXMA có máy quét |
| W01 | Sắp hết mực | PIXMA: MarkerSupplyLow, MarkerSupplyAttention | Canon PIXMA |
| W02 | Mạch khởi động lại vì sụt nguồn | esp_reset_reason: brownout | Mọi máy |
| W03 | Mạch tự khởi động lại vì lỗi phần mềm | esp_reset_reason: panic hoặc watchdog | Mọi máy |

<!-- /error codes -->

Mã chỉ dựa vào điều máy in hoặc cổng USB báo về. In hỏng mà không có dấu hiệu nào thì là E06, kèm chi tiết thô.
Máy HP, Brother, Epson, máy in nhãn không gửi kẹt giấy, mở nắp hay hết mực qua driver này nên không có E03, E04, E05.
Nghĩa các bit Cnt và Eng của CAPT lấy từ captdriver, chưa đối chiếu hết trên máy thật.

Lấy mã từ đâu:

- Đang lỗi: `code` trong `/api/state`; trong firmware là `airprint_get_activity()`, trường `code`.
- Lần in vừa rồi: `fault`, `faultDetail` trong `/api/state`, giữ tới lệnh in sau. Từng lệnh: `jobs[].code`.
- 16 lỗi gần nhất từ lúc mạch bật: `GET /api/errors`; trong firmware là `error_log_get()`. Mất khi tắt mạch.
- Wi-Fi: `wifi_error()`, có cả khi web không mở được.
- Tên ngắn không dấu cho màn hình: `error_code_find(code)->label`, tối đa 20 ký tự.

Chi tiết CAPT, ví dụ `page did not complete cmd=a0a8 rx=46 Bas=1201 Cnt=40 Pap=80 Eng=0002`: việc đang làm, lệnh cuối,
số byte đã nhận, và các cờ trạng thái máy in gửi lần cuối.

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
