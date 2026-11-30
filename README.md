# IELTS Reading Lab

[![CI](https://github.com/minduck0112/IELTS-lab-v2/actions/workflows/ci.yml/badge.svg)](https://github.com/minduck0112/IELTS-lab-v2/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Ứng dụng web luyện thi **IELTS Reading** mô phỏng giao diện thi trên máy tính (computer-based). Chỉ cần tải lên file đề thi `.doc`, `.docx` hoặc `.pdf` (hỗ trợ cả PDF dạng scan thông qua OCR), hệ thống sẽ tự động phân tích passage, câu hỏi, đáp án và dựng thành một bài thi hoàn chỉnh có đồng hồ đếm ngược, highlight, ghi chú, chấm điểm và lưu lịch sử ngay trên trình duyệt.

> Không cần tạo tài khoản, không quảng cáo. Dữ liệu bài làm, highlight và lịch sử được lưu riêng tư trên thiết bị của bạn.

---

## Tính năng nổi bật

- **Hỗ trợ đa định dạng tài liệu (`.doc`, `.docx`, `.pdf`)**
  - **Word (`.docx` / `.doc`)**: Đọc file `.docx` qua Mammoth và trích xuất văn bản best-effort cho file `.doc` cũ.
  - **PDF văn bản (`.pdf`)**: Trích xuất text bằng `pdfjs-dist`, tự động xử lý bố cục nhiều cột và ghép các đoạn văn bị ngắt qua trang.
  - **PDF dạng scan / ảnh**: Tự động nhận diện trang thiếu text và chuyển qua API OCR (`/api/pdf/ocr`) để đọc nội dung theo đúng thứ tự cột.
  - Giới hạn kích thước tải lên: tối đa **25 MB** mỗi file.

- **Tự động phân tích đề & Hỗ trợ nhiều file**
  - Nhận diện nhiều passage (`READING PASSAGE 1/2/3...`), nhóm câu hỏi, số thứ tự, dạng câu, lựa chọn và bảng đáp án (`ANSWER KEY`) ở cuối file.
  - **Tải nhiều file cùng lúc**: Gộp nhiều file thành một bài thi thống nhất (tự động sắp xếp thứ tự Part và đánh lại số câu bị trùng) hoặc chọn làm từng đề riêng lẻ.
  - **Xem trước cấu trúc đề**: Cho phép chọn passage muốn luyện tập; thời gian làm bài tự động tính **20 phút / passage** (1 passage = 20 phút, 2 = 40 phút, 3 = 60 phút).

- **Phòng thi Computer-based (`/exam`)**
  - Giao diện chia đôi màn hình: passage bên trái, câu hỏi bên phải, có **thanh kéo thay đổi tỷ lệ** (25%–75%, double-click để đặt lại 50/50) và nút chuyển góc nhìn trên màn hình nhỏ.
  - Hộp thoại sẵn sàng trước khi bắt đầu tính giờ; đồng hồ đếm ngược cảnh báo mốc 5 phút / 1 phút và tự nộp khi hết giờ.
  - **Highlight 3 màu** và **ghi chú trực tiếp** trên đoạn văn, quản lý danh sách ghi chú nhanh.
  - Thanh điều hướng câu hỏi theo từng Part ở cạnh dưới, đánh dấu câu đã trả lời và hộp thoại xác nhận trước khi nộp.

- **Chấm điểm & Review (`/review`)**
  - **Chấm tự động**: Nếu file có đủ đáp án, hệ thống chấm ngay sau khi nộp và hiển thị đúng/sai từng câu.
  - **Tự chấm (Self-graded)**: Nếu đề thiếu hoặc không có bảng đáp án, chuyển sang chế độ tự đánh dấu Đúng/Sai từng câu và cập nhật điểm tức thì.
  - Bộ lọc trạng thái câu hỏi (`All`, `Correct`, `Incorrect`, `Unanswered`, `Ungraded`) kèm ô ghi chú giải thích cho từng câu.

- **Lịch sử làm bài cục bộ (`/history`)**
  - Lưu trữ trong **IndexedDB** của trình duyệt: tên file, thời điểm nộp, số passage, điểm số, thời gian làm, đáp án và ghi chú.
  - Thống kê tổng quan (tổng số bài, điểm trung bình, điểm cao nhất, tổng thời gian luyện tập), xem lại chi tiết hoặc xóa từng bài / xóa toàn bộ.

---

## Các dạng câu hỏi được hỗ trợ

- Multiple choice (1 đáp án & nhiều đáp án)
- True / False / Not Given & Yes / No / Not Given
- Matching headings, Matching information, Matching features, Matching sentence endings
- Sentence completion, Summary completion, Notes completion, Table completion
- Diagram labelling, Short answer

---

## Tối ưu hiệu năng & vận hành

- **Ảnh hero:** nén từ PNG 21.8 MB xuống WebP 205 KB (giảm ~99%), đồng thời để `next/image` tự phục vụ AVIF/WebP theo kích thước màn hình.
- **Dọn asset:** xoá toàn bộ ảnh/PDF không còn được tham chiếu (khoảng 4.4 MB) khỏi repo và bundle deploy.
- **Font:** dùng biến thể variable của Google Fonts (1 file/family thay vì 10 file weight), vẫn giữ `display: swap`.
- **Trạng thái thi:** ghi `sessionStorage` được debounce 250 ms và flush khi ẩn tab/rời trang, tránh serialize lại toàn bộ đề sau mỗi phím gõ.
- **Đồng hồ:** chỉ cập nhật state khi giây hiển thị thay đổi (1 lần/giây thay vì 4 lần/giây), giảm re-render màn hình thi.
- **Header:** hiệu ứng hover dùng `requestAnimationFrame` thay vì đọc layout + ghi CSS ở mỗi sự kiện chuột.
- **API OCR:** giới hạn 30 request / 10 phút / IP, chặn request cross-origin, giới hạn `Content-Length`, không trả chi tiết lỗi server ra client.
- **SEO:** metadata đầy đủ (Open Graph, Twitter card, canonical), `sitemap.xml`, `robots.txt`, web manifest, favicon, JSON-LD và noindex cho các trang phiên thi.
- **Vận hành:** security headers trong `next.config.ts`, cache dài hạn cho worker PDF/asset, CI lint + typecheck + test + build trên mỗi push/PR.

---

## Công nghệ sử dụng

- **Framework**: Next.js 16 (App Router), React 19, TypeScript
- **Quản lý trạng thái & Lưu trữ**: Zustand (`sessionStorage` cho phiên thi hiện tại), IndexedDB qua `idb` (lịch sử bài làm)
- **Xử lý tài liệu**: `mammoth` (`.docx`), `cfb` (`.doc`), `pdfjs-dist` (`.pdf`), `dompurify`
- **OCR cho PDF scan**: Google Gemini API (`@google/genai`) chạy qua Next.js API Route
- **UI & Kiểm thử**: `lucide-react`, CSS Modules, Vitest

---

## Cài đặt & Chạy local

### Yêu cầu
- **Node.js 20+**

### Các bước thực hiện

1. **Clone repository và cài đặt thư viện**
   ```bash
   git clone https://github.com/minduck0112/IELTS-lab-v2.git
   cd IELTS-lab-v2
   npm install
   ```

2. **Cấu hình biến môi trường**
   Tạo file `.env.local` từ `.env.example`:
   ```bash
   cp .env.example .env.local
   ```
   Điền API key vào `.env.local`:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
   > **Lưu ý:** `GEMINI_API_KEY` chỉ dùng ở phía server (`/api/pdf/ocr`) cho tính năng nhận diện văn bản từ PDF scan/ảnh. Nếu bạn chỉ dùng file `.doc`, `.docx` hoặc `.pdf` có sẵn lớp text, ứng dụng vẫn hoạt động bình thường mà không cần key này.

   Tuỳ chọn, đặt `NEXT_PUBLIC_SITE_URL` (ví dụ `https://ielts-lab.example.com`) để canonical link, `sitemap.xml` và `robots.txt` dùng đúng domain. Trên Vercel, giá trị này được suy ra tự động từ `VERCEL_PROJECT_PRODUCTION_URL`.

3. **Khởi chạy môi trường phát triển**
   ```bash
   npm run dev
   ```
   Mở trình duyệt tại `http://localhost:3000`.

### Các lệnh khác

```bash
npm run lint      # Kiểm tra lỗi ESLint
npm run typecheck # Kiểm tra TypeScript
npm test          # Chạy unit test cho parser và scoring (Vitest)
npm run build     # Build bản production
npm start         # Chạy bản production sau khi build
npm run sample    # Tạo lại file đề mẫu tại public/samples/ielts-reading-demo.docx
```

> Dev server mặc định chỉ lắng nghe `localhost:3000`. Nếu cần truy cập từ điện thoại trong cùng mạng LAN, chạy `npm run dev -- -H 0.0.0.0`.

Bạn có thể thử nghiệm nhanh bằng file đề mẫu có sẵn tại `public/samples/ielts-reading-demo.docx` (gồm 3 passage, 23 câu hỏi và đầy đủ đáp án).

---

## Cấu trúc thư mục

```text
src/
  app/
    api/pdf/ocr/          # API Route xử lý OCR cho PDF scan bằng Gemini API
    practice/             # Trang chọn kỹ năng & tải đề thi Reading
    exam/                 # Phòng thi chia đôi màn hình
    review/               # Trang xem kết quả, tự chấm & ghi chú giải thích
    history/              # Trang thống kê & lịch sử bài làm
    robots.ts             # robots.txt
    sitemap.ts            # sitemap.xml
    manifest.ts           # Web app manifest
    icon.png              # Favicon / app icon
    page.tsx              # Trang chủ
  components/             # Component dùng chung (SiteHeader, Logo, Button, Modal, HomeScreen)
  features/reading/
    components/
      upload/             # Dropzone, xem trước đề, ghép nhiều file
      exam/               # Header, PassagePanel, QuestionPanel, QuestionNav
      review/             # Màn hình Review & thẻ tự chấm từng câu
      history/            # Danh sách & modal chi tiết lịch sử
    history/              # Tương tác IndexedDB & lưu bài làm
    hooks/                # Hook đồng hồ đếm ngược (useExamTimer)
    store/                # Zustand exam store (persist có debounce)
  lib/
    parser/               # Bộ phân tích .doc, .docx, .pdf, bố cục cột, passage, câu hỏi & đáp án
    gemini.ts             # Khởi tạo Gemini client phía server
    rate-limit.ts         # Giới hạn tần suất API OCR
    site.ts               # URL & metadata dùng chung cho SEO
    scoring.ts            # Chuẩn hóa & chấm điểm đáp án
    types.ts              # Định nghĩa kiểu dữ liệu dùng chung
tests/                    # Unit test cho parser, pdf-layout và scoring
.github/workflows/ci.yml  # Lint + typecheck + test + build
```

---

## Triển khai lên Vercel

1. Đẩy mã nguồn lên GitHub/GitLab/Bitbucket.
2. Truy cập Vercel → **Add New Project** → import repository.
3. Giữ nguyên Framework Preset mặc định là **Next.js**.
4. Nếu sử dụng tính năng OCR cho PDF scan, thêm biến môi trường `GEMINI_API_KEY` trong phần **Environment Variables** của dự án trên Vercel.
5. Nhấn **Deploy** (hoặc chạy `npx vercel --prod` qua CLI).

---

## Giới hạn hiện tại

- Bộ phân tích đề sử dụng heuristic; các file có bố cục khác nhiều so với chuẩn đề IELTS có thể cần rà soát lại tiêu đề `READING PASSAGE`, số câu hoặc mục `ANSWER KEY` ở bước xem trước.
- File `.doc` định dạng cũ chỉ trích xuất phần văn bản thuần, không giữ định dạng hoặc hình ảnh.
- Khi đề chỉ có một phần đáp án, hệ thống chuyển sang chế độ tự chấm để tránh lệch tổng điểm (các đáp án đã nhận diện vẫn được hiển thị để đối chiếu).
- Lịch sử làm bài gắn với trình duyệt và thiết bị hiện tại; việc xóa dữ liệu duyệt web sẽ xóa toàn bộ lịch sử đã lưu.
