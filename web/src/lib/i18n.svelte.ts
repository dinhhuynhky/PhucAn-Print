// Bilingual VI / EN state for the Phúc An Print web app (Svelte 5 runes).
export type Lang = 'vi' | 'en';

const STORAGE_KEY = 'phucan_print_lang';

function detectInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'vi') return saved;
  } catch {
    /* ignore private mode */
  }
  return 'vi';
}

const DICT = {
  vi: {
    docsFail: 'Mạch đang bận nên chưa tải được phần này. Chờ một lát rồi thử lại.',
    errCode: 'Mã {code}',
    moreOpts: 'Thêm tùy chọn',
    tabSettings: 'Cài đặt',
    offlineHint: 'Kiểm tra nguồn của mạch và Wi-Fi của điện thoại. Trang tự kết nối lại.',
    printingPage: 'Đang in trang {n}',
    setPrinter: 'Máy in',
    setPrinterHint: 'Tên máy in, trang thử, địa chỉ kết nối',
    setSound: 'Âm báo',
    setSoundHint: 'Kêu khi in xong hoặc hết giấy, lúc trang này đang mở',
    setLanguage: 'Ngôn ngữ',
    setRebootHint: 'Wi-Fi và tên máy in được giữ nguyên',
    setRebootDo: 'Khởi động lại',
    licenseNote: 'Phần mềm tự do theo giấy phép GPL-3.0.',
    connTitle: 'Thêm máy in thủ công',
    copiedAddr: 'Đã chép địa chỉ',
    // Nav & routes
    navMain: 'Điều hướng chính',
    tabPrinter: 'In',
    tabScanner: 'Quét',
    tabFiles: 'Tệp',
    tabProcess: 'Ghép trang',
    tabProcessTitle: 'Ghép và sửa trang',
    dockPrint: 'In',
    dockScan: 'Quét',
    dockFiles: 'Tệp',
    dockProcess: 'Ghép',
    audioToastUnlock: 'Đã lưu âm báo. Chạm vào trang để trình duyệt cho phép phát tiếng.',
    versionLabel: 'Phiên bản',

    // Status pills
    stConnecting: 'Đang kết nối…',
    stNotReady: 'Chưa sẵn sàng',
    stNoPrinter: 'Chưa cắm máy in',
    stPcInUse: 'Máy tính đang dùng máy in',
    stPrinting: 'Đang in',
    stScanning: 'Đang quét',
    stWarming: 'Đang khởi động…',
    stReadyPrint: 'Sẵn sàng in',
    stOffline: 'Mất kết nối',

    // Printer view
    defaultStation: 'Máy in Wi-Fi',
    waitingUsb: 'Chưa thấy máy in ở cổng USB',
    renameTip: 'Tên máy in',
    renamePlaceholder: 'VD: Canon Ke Toan, LBP2900 Tang 2',
    renameSave: 'Lưu tên',
    renameDefault: 'Về mặc định',
    renameHelp: 'Điện thoại và máy tính sẽ thấy tên này khi tìm máy in.',
    renameErrLen: 'Tên quá dài, hãy rút ngắn lại.',
    renameOk: 'Đã cập nhật tên máy in',
    renameFail: 'Không đổi được tên: {err}',

    waitingData: 'Đang chờ dữ liệu…',
    pageNum: 'Trang {n}',
    cancelJob: 'Hủy lệnh',
    cancelSent: 'Đã gửi yêu cầu hủy lệnh in',
    cancelFail: 'Không thể hủy: {err}',

    dropTitle: 'Chọn hoặc thả tệp để in',
    dropDesc: 'Tệp PDF hoặc ảnh. Trên máy tính có thể thả tệp vào đây.',
    btnPickPrint: 'Chọn tệp để in',
    btnSavedFiles: 'Lấy từ tệp đã lưu',
    btnTestPage: 'In trang thử',
    btnIdentify: 'Nháy đèn trên mạch',
    btnReboot: 'Khởi động lại mạch',
    rebootConfirm: 'Khởi động lại mạch ESP32-S3 ngay bây giờ?',
    rebootOk: 'Đang khởi động lại mạch ESP32-S3… Trang sẽ tự tải lại.',
    rebootFail: 'Không thể khởi động lại: {err}',
    identifyOk: 'Đèn trên mạch đang nháy xanh dương',
    failedMsg: 'Thất bại: {err}',
    testQueued: 'Đã xếp hàng trang thử #{id}',
    testSent: 'Đã gửi trang kiểm tra tới máy in',
    testFail: 'Không in được trang thử: {err}',
    errOnlyPdfImg: 'Chỉ hỗ trợ tệp PDF hoặc ảnh (JPG, PNG, WebP)',
    errOpenFile: 'Không mở được {name}: {err}',
    errNoUsb: 'Chưa cắm máy in USB',
    pickToPrint: 'Chọn tệp để in',

    // Connectivity card (IPP + RAW 9100)
    copyBtn: 'Chép',
    copyFail: 'Không sao chép được tự động, hãy bôi đen địa chỉ để sao chép',

    // Session metrics

    // Papers & Jobs
    papersTitle: 'Khổ giấy in được',
    trayLbl: 'Khay giấy',
    trayAuto: 'Khe trên (nạp tay)',
    tray1: 'Khay dưới (Cassette 1)',
    tray2: 'Khay lắp thêm (Cassette 2)',
    trayDefault: 'Theo cài đặt: {name}',
    traySaved: 'Đã lưu khay giấy.',
    trayHelp: 'Dùng cho lệnh in không chọn khay. Lấy hết giấy ở khe trên thì máy mới kéo giấy từ khay dưới. Chỉ chọn Cassette 2 khi máy có lắp thêm khay thứ hai ở dưới cùng.',
    jobsTitle: 'Lệnh in',
    filterAll: 'Tất cả',
    jobsEmpty: 'Chưa có lệnh in nào từ khi mạch khởi động.',
    pagesCount: '{n} trang',
    receiving: 'Đang nhận',
    queuedPos: 'Chờ, thứ {n}',
    justNow: 'vừa xong',
    minsAgo: '{n} phút trước',
    hoursAgo: '{n} giờ trước',
    daysAgo: '{n} ngày trước',

    // Supplies & tips
    suppliesTitle: 'Mực',
    plugUsbHint: 'Bật máy in và cắm cáp USB của máy in vào mạch.',
    pcInUseHint: 'Rút cáp USB hoặc tắt máy tính để in qua Wi-Fi.',
    duplexTipTitle: 'In hai mặt',
    duplexTipBody: 'Trong hộp thoại in, chọn Trang lẻ và in. Lật xấp giấy, nạp lại, chọn Trang chẵn cùng Đảo ngược thứ tự rồi in tiếp.',

    // HW guide
    hwTitle: 'Đèn báo và nút trên mạch',
    hwSub: 'Ý nghĩa màu đèn, cách dùng nút BOOT',
    ledHead: 'Màu đèn',
    btnHead: 'Nút BOOT',

    // Reasons

    // Job states
    jsPending: 'Đang chờ',
    jsHeld: 'Tạm giữ',
    jsProcessing: 'Đang in',
    jsCompleted: 'In xong',
    jsCanceled: 'Đã hủy',
    jsAborted: 'In lỗi',

    // Wi-Fi widget
    wifiStrong: 'Sóng mạnh',
    wifiFair: 'Trung bình',
    wifiWeak: 'Sóng yếu',

    // Files view
    filesTitle: 'Tệp',
    filesSub: '{n} tệp, {size}. Chỉ lưu trên trình duyệt này.',
    btnSelectMany: 'Chọn nhiều',
    btnDone: 'Xong',
    btnUpload: 'Thêm tệp',
    btnUploadFile: 'Thêm tệp',
    fScan: 'Bản quét',
    fUpload: 'Tải lên',
    fProcess: 'Đã biên tập',
    filesEmptyTitle: 'Chưa có tệp nào',
    filesEmptyScan: 'Thêm tệp PDF hoặc ảnh, hoặc quét tài liệu mới.',
    filesEmptyNoScan: 'Thêm tệp PDF hoặc ảnh để in lại nhanh hoặc ghép trang.',
    today: 'Hôm nay',
    yesterday: 'Hôm qua',
    actToWork: 'Đưa vào Ghép trang',
    actRename: 'Đổi tên',
    actDelete: 'Xóa',
    actPrint: 'In',
    actDownload: 'Tải về',
    actView: 'Xem',
    actOpen: 'Mở',
    actPrintNow: 'In',
    dropToAdd: 'Thả tệp để thêm vào kho',
    selectedCount: 'Đã chọn {n} tệp',
    selectedPdfHint: 'Tệp PDF xuất ra sẽ giữ đúng thứ tự bạn đã chọn.',
    tapToPick: 'Chạm vào các tệp để chọn.',
    selectAll: 'Chọn hết',
    unselectAll: 'Bỏ chọn',
    exportPdfBtn: 'Xuất thành PDF',
    savedToFiles: 'Đã lưu {name} vào Tệp',
    exportPdfErr: 'Không thể tạo tệp PDF: {err}',
    confirmDelMany: 'Xóa {n} tệp khỏi trình duyệt này?',
    deletedMany: 'Đã xóa {n} tệp',
    confirmDelOne: 'Xóa "{name}" khỏi trình duyệt này?',
    promptRename: 'Tên tệp mới',
    addedToWork: 'Đã thêm {n} trang vào Ghép trang',
    kindPdf: 'PDF · {n} trang',
    kindScanDpi: 'Bản quét · {dpi} dpi',
    kindImgDpi: 'Ảnh · {dpi} dpi',
    kindImg: 'Ảnh',

    // Process view
    procDesc: 'Gộp nhiều trang, xoay, cắt, ghép hai mặt thẻ căn cước rồi xuất một tệp PDF.',
    btnFromFiles: 'Lấy từ Tệp',
    btnIdCard: 'Ghép hai mặt thẻ',
    btnClearAll: 'Xóa hết',
    procEmptyTitle: 'Chưa có trang nào',
    procEmptyDesc: 'Thêm ảnh hoặc PDF, hoặc ghép hai mặt thẻ lên một trang.',
    cardTag: 'Thẻ 2 mặt',
    rotLeft: 'Xoay trái',
    rotRight: 'Xoay phải',
    cropBtn: 'Cắt khung',
    editCardBtn: 'Chỉnh sửa thẻ',
    movePrev: 'Chuyển lên trước',
    moveNext: 'Chuyển ra sau',
    removePage: 'Xóa trang',
    exportPaper: 'Khổ trang xuất',
    byCrop: 'Theo khung cắt',
    exportQuality: 'Chất lượng',
    qLight: 'Nhẹ',
    qStd: 'Tiêu chuẩn',
    qSharp: 'Sắc nét',
    saveToFilesNote: 'PDF được lưu vào Tệp.',
    confirmClearWork: 'Xóa hết các trang đang ghép? Tệp gốc vẫn còn trong Tệp.',
    pickFromFiles: 'Lấy từ Tệp',

    // Scanner view
    scanTitle: 'Quét tài liệu',
    scanOriginal: 'Bản gốc',
    scanIdCard: 'Thẻ CCCD / ID',
    scanCardHint: 'Đặt thẻ vào góc mặt kính theo mũi tên. Máy chỉ quét đúng góc đó nên rất nhanh.',
    scanRes: 'Độ phân giải',
    scanRes150: 'Nhanh, phù hợp xem trên màn hình.',
    scanRes300: 'Phù hợp tài liệu và photocopy.',
    scanRes600: 'Chất lượng ảnh. Chậm hơn và chỉ trình duyệt này nhận trực tiếp: giữ mở trang này.',
    btnScan: 'Quét ngay',
    btnCancel: 'Hủy',
    noScannerErr: 'Không thấy máy quét: kiểm tra nguồn và cáp USB máy in.',
    printerBusyScan: 'Máy đang in; hãy quét sau khi in xong.',
    scanPlaceholder: 'Trang quét sẽ hiển thị trực tiếp tại đây',
    scanWarming: 'Đang làm nóng & hiệu chỉnh…',
    scanPct: 'Đang quét {pct}% · {size}',
    scanFailed: 'Quét thất bại: {err}',
    scanCanceled: 'Đã hủy',
    scanDone: 'Hoàn tất: {w} × {h} px ở {dpi} dpi trong {sec}s',
    scanCopy: 'In bản sao',
    scanRecent: 'Bản quét gần đây',
    scanAllFiles: 'Xem tất cả',

    // Print dialog
    printPrefix: 'In: {name}',
    sheetOf: 'Tờ {cur} / {total}',
    dashedHint: 'Đường nét đứt là vùng in được.',
    pagesToSheets: '{pages} trang nguồn → {sheets} tờ giấy',
    renderingHint: 'Trình duyệt đang dựng trang và nén dữ liệu in…',
    sendingHint: 'Máy in đang nhận và in. Có thể đóng cửa sổ này.',
    copiesLbl: 'Số bản in',
    colorLbl: 'Màu in',
    colorFull: 'Màu',
    colorGray: 'Đen trắng',
    dpiLbl: 'Chất lượng',
    dpiFast: 'Nhanh 300',
    dpiSharp: 'Nét 600',
    pagesDuplexLbl: 'Trang cần in',
    rangePlaceholder: 'Tất cả {count} trang, hoặc vd: 1-3, 5',
    rangeErr: 'Nhập từ trang 1 đến {count}, ví dụ "1-3, 5"',
    rangeEmpty: 'Không có trang nào khớp bộ lọc đang chọn.',
    subsetOdd: 'Trang lẻ',
    subsetEven: 'Trang chẵn',
    reverseOrder: 'Đảo ngược thứ tự',
    paperCountLbl: 'Khổ giấy',
    grpOffice: 'Văn phòng',
    grpEnvelope: 'Phong bì và thẻ',
    grpThermal: 'Tem nhãn và hóa đơn',
    nupLbl: 'Số trang trên một tờ',
    nup1: '1 trang',
    nup2: '2 trang',
    nup4: '4 trang',
    drawBorder: 'Kẻ khung viền',
    scaleLbl: 'Tỉ lệ nội dung',
    fitMargin: 'Vừa lề',
    fitFill: 'Phủ kín',
    orientLbl: 'Hướng trang',
    orientAuto: 'Tự động',
    orientPortrait: 'Dọc',
    orientLandscape: 'Ngang',
    marginLbl: 'Lề giấy',
    marginNormal: 'Chuẩn',
    marginNarrow: 'Sát lề',
    marginWide: 'Rộng, để đóng gáy',
    toneLbl: 'Độ đậm',
    darknessLbl: 'Độ đậm',
    contrastLbl: 'Tương phản',
    btnClose: 'Đóng',
    btnHide: 'Ẩn cửa sổ',
    btnPrintSheets: 'In {n} tờ',
    blkOffline: 'Mất kết nối với mạch.',
    blkNoUsb: 'Chưa thấy máy in ở cổng USB.',
    blkQueueFull: 'Hàng đợi đã đầy. Hãy thử lại khi có lệnh hoàn tất.',
    blkBusy: 'Máy in đang xử lý một lệnh khác.',
    blkScanning: 'Máy đang bận quét tài liệu.',

    // Modals (Card, Crop, Picker, Viewer)
    cardTitle: 'Ghép hai mặt thẻ căn cước',
    cardFront: 'Mặt trước',
    cardBack: 'Mặt sau',
    cardNoImg: 'Chưa chọn ảnh',
    cardHoriz: 'Thẻ nằm ngang',
    cardVert: 'Thẻ nằm dọc',
    cropTitle: 'Cắt khung và xoay trang',
    cropAuto: 'Tự nhận khung',
    cropFull: 'Toàn trang',
    cropNotFound: 'Không tìm thấy khung nội dung trên trang',
    pickerEmpty: 'Chưa có tệp nào: hãy tải tệp lên.',
    pickerAdd: 'Thêm {n}',

    // System tabs (Wi-Fi / IP / OTA / Logs)
    sysWifiTitle: 'Wi-Fi',
    sysWifiDesc: 'Đổi sang mạng khác, chỉ dùng Wi-Fi 2.4 GHz',
    sysWifiScan: 'Tìm mạng',
    sysWifiScanning: 'Đang tìm…',
    sysWifiPick: 'Mạng tìm thấy',
    sysWifiPickPlaceholder: 'Chọn mạng',
    sysWifiSsid: 'Tên Wi-Fi',
    sysWifiPass: 'Mật khẩu',
    sysWifiSave: 'Lưu và kết nối',
    sysWifiHandoverTitle: 'Xóa Wi-Fi để giao cho người khác',
    sysWifiHandoverDesc: 'Giữ nút BOOT trên mạch 5 giây rồi bấm nút dưới đây. Tên máy in được giữ nguyên.',
    sysWifiHandoverBtn: 'Xóa Wi-Fi đã lưu',
    sysWifiHandoverConfirm: 'Xóa Wi-Fi và IP đã lưu trên mạch?',
    sysWifiStatusConnected: 'Đã kết nối, địa chỉ {ip}',
    sysWifiStatusAp: 'Chưa vào Wi-Fi nào. Mạch đang phát {ap}',

    sysNetTitle: 'Địa chỉ IP',
    sysNetDesc: 'Giữ cố định để máy tính không mất máy in',
    sysNetCurIp: 'IP hiện tại',
    sysNetMode: 'Cách nhận địa chỉ',
    sysNetDhcp: 'Tự động, do bộ phát Wi-Fi cấp',
    sysNetStatic: 'Giữ cố định địa chỉ hiện tại',
    sysNetSave: 'Lưu',

    sysOtaTitle: 'Cập nhật',
    sysOtaDesc: 'Kiểm tra và cài phiên bản mới qua Wi-Fi',
    sysOtaCurVer: 'Đang dùng',
    sysOtaLatestVer: 'Bản mới nhất',
    sysOtaProfile: 'Loại máy in',
    sysOtaAuto: 'Tự cài bản mới khi máy in rảnh',
    sysOtaCheck: 'Kiểm tra bản mới',
    sysOtaInstall: 'Cài bản mới',
    sysOtaUpToDate: 'Đã là bản mới nhất',

    sysLogsTitle: 'Nhật ký kỹ thuật',
    sysLogsDesc: 'Dành cho người sửa máy khi có lỗi',
    sysLogsRefresh: 'Làm mới',
    sysLogsAuto: 'Tự làm mới',
    sysLogsDownload: 'Tải nhật ký',
    sysLogsCrash: 'Tải bản ghi treo máy',
    sysLogsUpdated: 'Cập nhật lúc {time}',
    sysLogsErr: 'Không đọc được nhật ký: {err}',
  },
  en: {
    docsFail: 'The board is busy and could not send this part. Wait a moment and try again.',
    errCode: 'Code {code}',
    moreOpts: 'More options',
    tabSettings: 'Settings',
    offlineHint: 'Check the board\'s power and your Wi-Fi. This page reconnects by itself.',
    printingPage: 'Printing page {n}',
    setPrinter: 'Printer',
    setPrinterHint: 'Name, test page, connection addresses',
    setSound: 'Sounds',
    setSoundHint: 'When a job ends or paper runs out, while this page is open',
    setLanguage: 'Language',
    setRebootHint: 'Wi-Fi and the printer name are kept',
    setRebootDo: 'Restart',
    licenseNote: 'Free software under GPL-3.0.',
    connTitle: 'Add the printer by hand',
    copiedAddr: 'Address copied',
    // Nav & routes
    navMain: 'Main navigation',
    tabPrinter: 'Print',
    tabScanner: 'Scan',
    tabFiles: 'Files',
    tabProcess: 'Combine',
    tabProcessTitle: 'Combine and edit pages',
    dockPrint: 'Print',
    dockScan: 'Scan',
    dockFiles: 'Files',
    dockProcess: 'Combine',
    audioToastUnlock: 'Sound enabled. Tap anywhere on the page to allow playback.',
    versionLabel: 'Version',

    // Status pills
    stConnecting: 'Connecting…',
    stNotReady: 'Not ready',
    stNoPrinter: 'No printer connected',
    stPcInUse: 'A computer is using the printer',
    stPrinting: 'Printing',
    stScanning: 'Scanning',
    stWarming: 'Warming up…',
    stReadyPrint: 'Ready to print',
    stOffline: 'Disconnected',

    // Printer view
    defaultStation: 'Wi-Fi printer',
    waitingUsb: 'No printer on the USB port',
    renameTip: 'Printer name',
    renamePlaceholder: 'e.g. Office Canon, LBP2900 Floor 2',
    renameSave: 'Save name',
    renameDefault: 'Use default',
    renameHelp: 'Phones and computers show this name when they look for printers.',
    renameErrLen: 'That name is too long.',
    renameOk: 'Printer name updated',
    renameFail: 'Rename failed: {err}',

    waitingData: 'Waiting for data…',
    pageNum: 'Page {n}',
    cancelJob: 'Cancel job',
    cancelSent: 'Cancel request sent',
    cancelFail: 'Cannot cancel: {err}',

    dropTitle: 'Choose or drop a file to print',
    dropDesc: 'PDF or image. On a computer you can drop a file here.',
    btnPickPrint: 'Choose a file to print',
    btnSavedFiles: 'Use a saved file',
    btnTestPage: 'Print test page',
    btnIdentify: 'Blink the board\'s light',
    btnReboot: 'Restart the board',
    rebootConfirm: 'Restart the ESP32-S3 board now?',
    rebootOk: 'Restarting ESP32-S3… This page will reload automatically.',
    rebootFail: 'Restart failed: {err}',
    identifyOk: 'The board\'s light is blinking blue',
    failedMsg: 'Failed: {err}',
    testQueued: 'Test page queued #{id}',
    testSent: 'Test page sent to printer',
    testFail: 'Test page failed: {err}',
    errOnlyPdfImg: 'Only PDF or image files (JPG, PNG, WebP) are supported',
    errOpenFile: 'Cannot open {name}: {err}',
    errNoUsb: 'No USB printer connected',
    pickToPrint: 'Choose a file to print',

    // Connectivity card (IPP + RAW 9100)
    copyBtn: 'Copy',
    copyFail: 'Auto-copy blocked — select the address text to copy',

    // Session metrics

    // Papers & Jobs
    papersTitle: 'Paper sizes',
    trayLbl: 'Paper tray',
    trayAuto: 'Upper slot (manual feed)',
    tray1: 'Lower tray (Cassette 1)',
    tray2: 'Add-on tray (Cassette 2)',
    trayDefault: 'As in settings: {name}',
    traySaved: 'Paper tray saved.',
    trayHelp: 'For jobs that do not choose a tray. The printer feeds from the lower tray only when the upper slot is empty. Choose Cassette 2 only if the second tray is fitted underneath.',
    jobsTitle: 'Print jobs',
    filterAll: 'All',
    jobsEmpty: 'No print jobs since the board started.',
    pagesCount: '{n} pages',
    receiving: 'Receiving',
    queuedPos: 'Waiting, number {n}',
    justNow: 'just now',
    minsAgo: '{n}m ago',
    hoursAgo: '{n}h ago',
    daysAgo: '{n}d ago',

    // Supplies & tips
    suppliesTitle: 'Ink',
    plugUsbHint: 'Turn the printer on and plug its USB cable into the board.',
    pcInUseHint: 'Unplug the USB cable or turn the computer off to print over Wi-Fi.',
    duplexTipTitle: 'Printing on both sides',
    duplexTipBody: 'In the print dialog choose Odd pages and print. Turn the stack over, reload it, choose Even pages with Reverse order and print again.',

    // HW guide
    hwTitle: 'Light and button on the board',
    hwSub: 'What the colours mean, how to use BOOT',
    ledHead: 'Light',
    btnHead: 'BOOT button',

    // Reasons

    // Job states
    jsPending: 'Pending',
    jsHeld: 'Held',
    jsProcessing: 'Printing',
    jsCompleted: 'Printed',
    jsCanceled: 'Canceled',
    jsAborted: 'Failed',

    // Wi-Fi widget
    wifiStrong: 'Strong',
    wifiFair: 'Fair',
    wifiWeak: 'Weak',

    // Files view
    filesTitle: 'Files',
    filesSub: '{n} files, {size}. Kept in this browser only.',
    btnSelectMany: 'Select',
    btnDone: 'Done',
    btnUpload: 'Add files',
    btnUploadFile: 'Add files',
    fScan: 'Scans',
    fUpload: 'Uploads',
    fProcess: 'Processed',
    filesEmptyTitle: 'No files yet',
    filesEmptyScan: 'Upload PDF or image files (or drop them here), or scan a document to save it here.',
    filesEmptyNoScan: 'Upload PDF or image files (or drag and drop them here) for quick printing and editing.',
    today: 'Today',
    yesterday: 'Yesterday',
    actToWork: 'Add to Combine',
    actRename: 'Rename',
    actDelete: 'Delete',
    actPrint: 'Print',
    actDownload: 'Download',
    actView: 'View',
    actOpen: 'Open',
    actPrintNow: 'Print',
    dropToAdd: 'Drop files to add to library',
    selectedCount: '{n} selected',
    selectedPdfHint: 'Exported PDF keeps the exact selection order.',
    tapToPick: 'Tap files to select.',
    selectAll: 'Select all',
    unselectAll: 'Clear',
    exportPdfBtn: 'Export PDF',
    savedToFiles: 'Saved {name} to Files',
    exportPdfErr: 'PDF export failed: {err}',
    confirmDelMany: 'Delete {n} files from this browser?',
    deletedMany: 'Deleted {n} files',
    confirmDelOne: 'Delete "{name}" from this browser?',
    promptRename: 'New filename',
    addedToWork: 'Added {n} pages to Combine',
    kindPdf: 'PDF · {n} pages',
    kindScanDpi: 'Scan · {dpi} dpi',
    kindImgDpi: 'Image · {dpi} dpi',
    kindImg: 'Image',

    // Process view
    procDesc: 'Merge pages, rotate, crop, put both sides of an ID card on one page, then export a PDF.',
    btnFromFiles: 'From Files',
    btnIdCard: '2-Sided ID Card',
    btnClearAll: 'Clear all',
    procEmptyTitle: 'No pages yet',
    procEmptyDesc: 'Add images or PDF pages from Files, or create a 2-sided ID card layout on one sheet.',
    cardTag: 'ID Card',
    rotLeft: 'Rotate left',
    rotRight: 'Rotate right',
    cropBtn: 'Crop',
    editCardBtn: 'Edit card',
    movePrev: 'Move earlier',
    moveNext: 'Move later',
    removePage: 'Remove page',
    exportPaper: 'Export paper',
    byCrop: 'Match crop',
    exportQuality: 'Quality',
    qLight: 'Light',
    qStd: 'Standard',
    qSharp: 'Sharp',
    saveToFilesNote: 'Saved to Files, ready to print or download.',
    confirmClearWork: 'Clear all pages from Page Editor? Original files remain in Files.',
    pickFromFiles: 'Pick pages from Files',

    // Scanner view
    scanTitle: 'Scan',
    scanOriginal: 'Original',
    scanIdCard: 'ID card',
    scanCardHint: 'Place the card in the corner of the glass by the arrow. Only that area is scanned for speed.',
    scanRes: 'Resolution',
    scanRes150: 'Fast, ideal for screen reading.',
    scanRes300: 'Documents and copies.',
    scanRes600: 'Photos. Slower, streamed directly to this browser — keep this page open.',
    btnScan: 'Scan',
    btnCancel: 'Cancel',
    noScannerErr: 'No scanner detected: check printer power and USB cable.',
    printerBusyScan: 'Printer is busy; scan once printing finishes.',
    scanPlaceholder: 'Scanned page appears live here',
    scanWarming: 'Warming up & calibrating…',
    scanPct: 'Scanning {pct}% · {size}',
    scanFailed: 'Scan failed: {err}',
    scanCanceled: 'Canceled',
    scanDone: 'Done: {w} × {h} px at {dpi} dpi in {sec}s',
    scanCopy: 'Print a copy',
    scanRecent: 'Recent scans',
    scanAllFiles: 'All files',

    // Print dialog
    printPrefix: 'Print: {name}',
    sheetOf: 'Sheet {cur} / {total}',
    dashedHint: 'Dashed box indicates the printable area.',
    pagesToSheets: '{pages} source pages → {sheets} sheets',
    renderingHint: 'Rendering pages and compressing raster data…',
    sendingHint: 'Streaming to printer. You can hide this window and track progress on Printer.',
    copiesLbl: 'Copies',
    colorLbl: 'Colour',
    colorFull: 'Colour',
    colorGray: 'Black',
    dpiLbl: 'Quality (DPI)',
    dpiFast: 'Fast 300',
    dpiSharp: 'Sharp 600',
    pagesDuplexLbl: 'Pages & Manual Duplex',
    rangePlaceholder: 'All {count} pages, e.g. 1-3, 5',
    rangeErr: 'Enter pages from 1 to {count}, e.g. "1-3, 5"',
    rangeEmpty: 'No pages match the selected filter.',
    subsetOdd: 'Odd pages',
    subsetEven: 'Even pages',
    reverseOrder: 'Reverse order',
    paperCountLbl: 'Paper',
    grpOffice: 'Office',
    grpEnvelope: 'Envelopes and cards',
    grpThermal: 'Labels and receipts',
    nupLbl: 'Pages per sheet',
    nup1: '1 / sheet',
    nup2: '2 / sheet',
    nup4: '4 / sheet',
    drawBorder: 'Page borders',
    scaleLbl: 'Scaling',
    fitMargin: 'Fit',
    fitFill: 'Fill',
    orientLbl: 'Orientation',
    orientAuto: 'Auto',
    orientPortrait: 'Portrait',
    orientLandscape: 'Landscape',
    marginLbl: 'Margins',
    marginNormal: 'Normal',
    marginNarrow: 'Narrow',
    marginWide: 'Wide (+8 mm binding)',
    toneLbl: 'Darkness',
    darknessLbl: 'Darkness',
    contrastLbl: 'Contrast',
    btnClose: 'Close',
    btnHide: 'Hide window',
    btnPrintSheets: 'Print {n} sheets',
    blkOffline: 'Cannot reach the ESP32 board.',
    blkNoUsb: 'No USB printer connected.',
    blkQueueFull: 'Queue is full. Try again once a job finishes.',
    blkBusy: 'Printer is busy with another job.',
    blkScanning: 'Device is currently scanning.',

    // Modals
    cardTitle: '2-Sided ID Card Layout',
    cardFront: 'Front side',
    cardBack: 'Back side',
    cardNoImg: 'No image selected',
    cardHoriz: 'Horizontal card',
    cardVert: 'Vertical card',
    cropTitle: 'Crop & Rotate Page',
    cropAuto: 'Auto-crop',
    cropFull: 'Full page',
    cropNotFound: 'No content boundary detected on page',
    pickerEmpty: 'No files yet — upload one below.',
    pickerAdd: 'Add {n}',

    // System tabs (Wi-Fi / IP / OTA / Logs)
    sysWifiTitle: 'Wi-Fi',
    sysWifiDesc: 'Move to another network, 2.4 GHz only',
    sysWifiScan: 'Scan 2.4 GHz Wi-Fi',
    sysWifiScanning: 'Scanning Wi-Fi…',
    sysWifiPick: 'Select a network',
    sysWifiPickPlaceholder: '-- Choose a Wi-Fi network --',
    sysWifiSsid: 'Wi-Fi Name (SSID)',
    sysWifiPass: 'Wi-Fi Password',
    sysWifiSave: 'Save & Connect Wi-Fi',
    sysWifiHandoverTitle: 'Erase Wi-Fi to hand the board over',
    sysWifiHandoverDesc: 'Clears saved Wi-Fi & IP settings while keeping printer data. Hold BOOT for 5 s on the board first.',
    sysWifiHandoverBtn: 'Erase Saved Wi-Fi',
    sysWifiHandoverConfirm: 'Erase saved Wi-Fi and IP settings on ESP32?',
    sysWifiStatusConnected: 'Connected to Wi-Fi · Current IP: {ip}',
    sysWifiStatusAp: 'Setup hotspot active: {ap}',

    sysNetTitle: 'IP address',
    sysNetDesc: 'Keep it fixed so computers do not lose the printer',
    sysNetCurIp: 'Current IP',
    sysNetMode: 'IP Mode',
    sysNetDhcp: 'Dynamic IP (DHCP from router)',
    sysNetStatic: 'Lock current IP as Static IP',
    sysNetSave: 'Save IP Settings',

    sysOtaTitle: 'Update',
    sysOtaDesc: 'Check for and install new versions over Wi-Fi',
    sysOtaCurVer: 'Installed',
    sysOtaLatestVer: 'Latest version',
    sysOtaProfile: 'Printer type',
    sysOtaAuto: 'Install new versions when the printer is idle',
    sysOtaCheck: 'Check for updates',
    sysOtaInstall: 'Install update now',
    sysOtaUpToDate: 'Already up to date',

    sysLogsTitle: 'Technical log',
    sysLogsDesc: 'For whoever repairs the printer',
    sysLogsRefresh: 'Refresh',
    sysLogsAuto: 'Auto-refresh every 3 s',
    sysLogsDownload: 'Download report (.txt)',
    sysLogsCrash: 'Download crash dump (.elf)',
    sysLogsUpdated: 'Updated at {time}',
    sysLogsErr: 'Failed to load logs: {err}',
  },
} as const;

export type I18nKey = keyof typeof DICT.vi;

export const i18n = $state<{ lang: Lang }>({
  lang: detectInitialLang(),
});

export function setLang(lang: Lang) {
  i18n.lang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* ignore */
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
}

export function toggleLang() {
  setLang(i18n.lang === 'vi' ? 'en' : 'vi');
}

export function t(key: I18nKey, vars?: Record<string, string | number>): string {
  let s: string = DICT[i18n.lang][key] ?? DICT.vi[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.replaceAll(`{${k}}`, String(v));
    }
  }
  return s;
}

/** For text used in one place: both languages side by side at the call. */
export function L(vi: string, en: string): string {
  return i18n.lang === 'en' ? en : vi;
}

/** 0 = the upper (manual) slot */
export function trayName(n: number): string {
  return t(n === 1 ? 'tray1' : n === 2 ? 'tray2' : 'trayAuto');
}

export function ago(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 60) return t('justNow');
  if (s < 3600) return t('minsAgo', { n: Math.round(s / 60) });
  if (s < 86400) return t('hoursAgo', { n: Math.round(s / 3600) });
  return t('daysAgo', { n: Math.round(s / 86400) });
}

/** What the running job does: the tray first on printers that have a choice, then the page. */
export function printingLine(j: { pages: number; page?: number; tray?: number }): string {
  const page = t('printingPage', { n: j.page ?? j.pages + 1 });
  if (j.tray === undefined) return page;
  return `${trayName(j.tray)}, ${page[0].toLowerCase()}${page.slice(1)}`;
}
