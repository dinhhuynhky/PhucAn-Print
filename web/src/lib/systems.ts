// How to add the printer on each system. {ipp} and {name} are filled in by the view.
interface Steps {
  short: string;
  steps: string[];
  help: string;
}
export const SYSTEMS: { id: string; name: string; vi: Steps; en: Steps; copyIpp?: boolean }[] = [
  {
    id: 'ios',
    name: 'iPhone, iPad',
    vi: {
      short: 'In bằng AirPrint',
      steps: ['Kết nối iPhone vào cùng Wi-Fi với máy in.', 'Mở ảnh, PDF hoặc trang web, bấm Chia sẻ rồi chọn In.', 'Ở mục Máy in, chọn {name}.', 'Chọn số bản rồi bấm In.'],
      help: 'Không thấy máy in: tắt VPN, tắt dữ liệu di động rồi thử lại. Wi-Fi dành cho khách thường chặn các thiết bị thấy nhau.',
    },
    en: {
      short: 'Print with AirPrint',
      steps: ['Join the same Wi-Fi as the printer.', 'Open a photo, PDF or web page, tap Share, then Print.', 'Under Printer, choose {name}.', 'Choose the copies and tap Print.'],
      help: 'Printer missing: turn off VPN and mobile data, then try again. Guest Wi-Fi often keeps devices from seeing each other.',
    },
  },
  {
    id: 'android',
    name: 'Android',
    vi: {
      short: 'In từ menu In',
      steps: ['Kết nối điện thoại vào cùng Wi-Fi với máy in.', 'Trong Cài đặt, tìm "In" và bật dịch vụ in mặc định.', 'Mở ảnh hoặc PDF, chọn In trong menu.', 'Mở danh sách máy in, chọn {name} rồi bấm in.'],
      help: 'Máy không có sẵn dịch vụ in thì cài Mopria Print Service từ CH Play.',
    },
    en: {
      short: 'Print from the Print menu',
      steps: ['Join the same Wi-Fi as the printer.', 'In Settings, search for "Printing" and turn on the default print service.', 'Open a photo or PDF and choose Print in the menu.', 'Open the printer list, choose {name} and print.'],
      help: 'If the phone has no print service, install Mopria Print Service from Google Play.',
    },
  },
  {
    id: 'windows',
    name: 'Windows 10, 11',
    copyIpp: true,
    vi: {
      short: 'Thêm bằng địa chỉ IPP',
      steps: ['Mở Cài đặt, Bluetooth và thiết bị, Máy in và máy quét, bấm Thêm thiết bị.', 'Thấy {name} thì bấm Thêm là xong.', 'Không thấy thì bấm Thêm thủ công, chọn "Chọn máy in dùng chung theo tên".', 'Dán địa chỉ dưới đây rồi bấm Tiếp.'],
      help: 'Vào Cài đặt, Wi-Fi và địa chỉ IP, chọn giữ cố định địa chỉ để Windows không mất máy in.',
    },
    en: {
      short: 'Add by IPP address',
      steps: ['Open Settings, Bluetooth & devices, Printers & scanners, and click Add device.', 'If {name} shows up, click Add device next to it and you are done.', 'Otherwise click Add manually and pick "Select a shared printer by name".', 'Paste the address below and click Next.'],
      help: 'In Settings, Wi-Fi and IP address, keep the address fixed so Windows does not lose the printer.',
    },
  },
  {
    id: 'mac',
    name: 'Mac',
    vi: {
      short: 'In bằng AirPrint',
      steps: ['Mở Cài đặt hệ thống, Máy in và máy quét.', 'Bấm Thêm máy in, máy quét hoặc fax.', 'Chọn {name}. Mục Sử dụng để AirPrint.', 'Bấm Thêm.'],
      help: 'Không thấy máy in: kiểm tra máy Mac có ở cùng Wi-Fi với máy in không.',
    },
    en: {
      short: 'Print with AirPrint',
      steps: ['Open System Settings, Printers & Scanners.', 'Click Add Printer, Scanner, or Fax.', 'Choose {name}. Leave Use on AirPrint.', 'Click Add.'],
      help: 'Printer missing: check that the Mac is on the same Wi-Fi as the printer.',
    },
  },
];
