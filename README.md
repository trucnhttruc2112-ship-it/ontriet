# Ôn Thi Lý Luận Chính Trị

Website ôn tập và thi thử trắc nghiệm ba môn lý luận chính trị. Giao diện tiếng Việt, có chế độ sáng và tối, dùng được trên điện thoại và máy tính. Trang hoạt động bằng HTML, CSS, JavaScript thuần và JSON. Tiến độ, lịch sử và sổ tay câu sai được lưu bằng LocalStorage trên trình duyệt đang dùng.

## Chạy thử

Chạy lệnh sau từ terminal trong thư mục `triet`.

```bash
python -m http.server 8000
```

Mở [http://localhost:8000](http://localhost:8000). Trình duyệt tải các tệp JSON qua HTTP, vì vậy hãy mở địa chỉ này thay vì mở tệp HTML bằng giao thức `file://`. Trên Windows, nếu lệnh `python` chưa được cấu hình, có thể dùng `py -m http.server 8000` hoặc đường dẫn tới Python đã cài. Dừng máy chủ bằng Ctrl+C.

## Sử dụng

- **Ôn tập** cho biết đúng sai và giải thích ngay khi chọn phương án. Bài đã trả lời được khóa để giữ kết quả của lần chọn đầu tiên.
- **Thi thử** cho phép đổi phương án trước khi nộp. Đồng hồ dựa trên thời hạn đã lưu nên tải lại trang vẫn giữ thứ tự đề và thời gian còn lại.
- **Kết quả** có điểm thang 10, thống kê từng chương, đáp án và giải thích. Bạn có thể làm lại cùng đề, tạo đề mới hoặc luyện lại các câu đã trả lời sai.
- **Câu sai** có bộ lọc theo môn và chương, thao tác ghi nhớ, xóa và luyện lại. Khi sổ tay có câu thuộc nhiều môn, chọn môn trước khi luyện một lượt.
- **Lịch sử** ghi điểm, ngày giờ, thời lượng và số câu đúng cho các bài đã nộp. Dữ liệu gắn với trình duyệt và địa chỉ web đang dùng.

Số câu khả dụng thay đổi theo môn, chương và độ khó. Nếu bộ lọc còn ít hơn 10 câu, có thể chọn dùng toàn bộ số câu khớp. Tùy chọn 100 câu sẽ khả dụng khi một môn và bộ lọc có đủ dữ liệu.

## Ngân hàng câu hỏi

| Môn | Số chương có câu hỏi | Số câu |
| --- | ---: | ---: |
| Triết học Mác – Lênin | 3 | 400 |
| Kinh tế chính trị Mác – Lênin | 6 | 400 |
| Chủ nghĩa xã hội khoa học | 7 | 400 |
| **Tổng** | **16** | **1.200** |

`data/subjects.json` lưu tên môn, chương và vị trí bắt đầu chương trong PDF. Mỗi tệp môn lưu bốn phương án, chỉ số đáp án đúng bắt đầu từ 0, mức độ khó, giải thích, chủ đề và trang nguồn. `pdfPage` là vị trí trang tính từ 1 trong trình đọc PDF. `printedPage` là số in trên giáo trình và có thể là `null` nếu không xác định được.

Ngân hàng hiện có câu theo mọi chương và đủ dữ liệu tạo đề 100 câu ở mỗi môn khi chọn tất cả chương và độ khó hỗn hợp. Mục tiêu là 1.200 câu, gồm 400 câu mỗi môn. Xem [báo cáo chất lượng](QUESTION_REPORT.md) và [phạm vi trang đã xử lý](QUESTION_PROGRESS.json). Văn bản OCR dùng để biên soạn nằm ngoài mã nguồn công khai.

Sau khi biên tập ngân hàng, chạy trình kiểm tra bằng Python 3.

```bash
python scripts/validate_questions.py
python scripts/validate_questions.py --report
```

Script dùng thư viện chuẩn Python để kiểm tra cấu trúc, tìm các dấu hiệu lộ đáp án và mô phỏng chiến thuật đoán. Giữ ID câu hỏi ổn định để lịch sử và câu đã lưu còn tham chiếu được đến đúng câu.

## Triển khai GitHub Pages

1. Tạo repository `triet` trên GitHub. Đưa `index.html`, `assets/`, `data/`, `scripts/`, `README.md`, `QUESTION_REPORT.md`, `.gitignore` và `.nojekyll` lên nhánh `main` ở thư mục gốc.
2. Kiểm tra danh sách tệp chuẩn bị đưa lên. `.gitignore` đã loại trừ PDF, OCR và thư mục làm việc tạm. Hai lệnh sau chọn đích danh các tệp và hiện danh sách sẽ được commit.

   ```bash
   git add -- index.html assets data scripts README.md QUESTION_REPORT.md QUESTION_PROGRESS.json .gitignore .nojekyll
   git diff --cached --name-only
   ```

3. Trong repository, mở **Settings** rồi chọn **Pages**.
4. Trong **Build and deployment**, đặt **Source** là **Deploy from a branch**.
5. Chọn nhánh **main**, thư mục **/ (root)**, rồi bấm **Save**.
6. Sau khi Pages triển khai xong, mở `https://USERNAME.github.io/triet/` với tên tài khoản GitHub của bạn.

Website dùng đường dẫn tương đối và phục vụ trực tiếp từ nhánh. Python chỉ dùng để thử tại máy và kiểm tra dữ liệu. GitHub Pages phục vụ các tệp tĩnh mà không cần cài gói, quy trình build hay khóa API.
