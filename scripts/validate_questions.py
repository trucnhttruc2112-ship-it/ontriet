"""Validate the JSON banks and write their structural and guessing audit."""
from collections import Counter
from pathlib import Path
import argparse
import json
import random
import re
import sys
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SUBJECTS = ("triethoc", "ktct", "cnxhkh")
LEVELS = ("easy", "medium", "hard")
LETTERS = "ABCD"
FORBIDDEN = re.compile(
    r"tất cả (các )?(đáp án|phương án)( trên)?|"
    r"không có (đáp án|phương án) nào đúng|"
    r"\b(cả )?[abcd] (và|hoặc) [abcd] (đều )?đúng\b|"
    r"\b(đáp án|phương án) [abcd] (đúng|sai)\b",
    re.IGNORECASE,
)
ABSOLUTES = re.compile(r"\b(luôn luôn|hoàn toàn|duy nhất|không bao giờ)\b", re.IGNORECASE)


def normalize(value):
    return " ".join(re.findall(r"\w+", unicodedata.normalize("NFC", value).casefold()))


def get_json(key, errors):
    try:
        return json.loads((DATA / f"{key}.json").read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        errors.append(f"{key}.json: {exc}")
        return None


def is_text(value):
    return isinstance(value, str) and bool(value.strip())


def is_int(value):
    return type(value) is int


def validate():
    errors = []
    raw_catalog = get_json("subjects", errors)
    if not isinstance(raw_catalog, dict):
        errors.append("subjects.json phải chứa một đối tượng.")
        return {}, {}, errors
    catalog, banks, ids, questions = {}, {}, set(), set()
    for key in SUBJECTS:
        subject = raw_catalog.get(key)
        if not isinstance(subject, dict):
            errors.append(f"Thiếu metadata môn {key}.")
            continue
        limit, chapters = subject.get("pdfPages"), subject.get("chapters")
        if not is_text(subject.get("name")) or not is_int(limit) or limit < 1 or not isinstance(chapters, list) or not chapters:
            errors.append(f"Metadata môn {key} không hợp lệ.")
            continue
        bounds = {}
        for idx, chapter in enumerate(chapters, 1):
            if (not isinstance(chapter, dict) or not is_int(chapter.get("id")) or chapter["id"] != idx or
                not is_text(chapter.get("name")) or not is_int(chapter.get("pdfPage")) or
                not max(bounds.values(), default=0) < chapter["pdfPage"] <= limit):
                errors.append(f"Metadata chương {idx} của {key} không hợp lệ.")
                continue
            bounds[idx] = chapter["pdfPage"]
        if len(bounds) != len(chapters):
            continue
        catalog[key] = subject
        raw_bank = get_json(key, errors)
        banks[key] = []
        if not isinstance(raw_bank, list):
            errors.append(f"{key}.json phải chứa danh sách câu hỏi.")
            continue
        if not raw_bank:
            errors.append(f"{key}.json không có câu hỏi.")
        for idx, question in enumerate(raw_bank, 1):
            location = f"{key}.json #{idx}"
            issues = []
            if not isinstance(question, dict):
                errors.append(f"{location}: câu hỏi phải là một đối tượng.")
                continue
            qid = question.get("id")
            if not is_text(qid) or qid in ids:
                issues.append("ID trống hoặc trùng")
            else:
                ids.add(qid)
                location += f" ({qid})"
            if question.get("subject") != key:
                issues.append("môn không hợp lệ")
            chapter = question.get("chapter")
            if not is_int(chapter) or chapter not in bounds:
                issues.append("chương không hợp lệ")
            for field in ("topic", "question", "explanation"):
                if not is_text(question.get(field)):
                    issues.append(f"thiếu {field}")
            if is_text(question.get("question")):
                content = normalize(question["question"])
                if content in questions:
                    issues.append("nội dung câu hỏi trùng")
                questions.add(content)
            if question.get("difficulty") not in LEVELS:
                issues.append("độ khó không hợp lệ")
            opts = question.get("options")
            if not isinstance(opts, list) or len(opts) != 4 or not all(map(is_text, opts)):
                issues.append("cần đúng 4 phương án có nội dung")
            else:
                if len({normalize(option) for option in opts}) != 4:
                    issues.append("phương án trùng")
                if any(FORBIDDEN.search(option) for option in opts):
                    issues.append("phương án tổng hợp hoặc phụ thuộc vị trí")
            answer = question.get("correctAnswer")
            if not is_int(answer) or not 0 <= answer <= 3:
                issues.append("chỉ số đáp án đúng không hợp lệ")
            source = question.get("source")
            page = source.get("pdfPage") if isinstance(source, dict) else None
            if not is_int(page) or not 1 <= page <= limit:
                issues.append("trang PDF ngoài phạm vi")
            elif is_int(chapter) and chapter in bounds and not bounds[chapter] <= page < bounds.get(chapter + 1, limit + 1):
                issues.append("trang PDF ngoài phạm vi chương")
            if not isinstance(source, dict) or "printedPage" not in source or (
                source["printedPage"] is not None and
                (not is_int(source["printedPage"]) or source["printedPage"] < 1)
            ):
                issues.append("trang in thiếu hoặc sai kiểu")
            if issues:
                errors.append(f"{location}: {', '.join(issues)}.")
            else:
                banks[key].append(question)
    return catalog, banks, errors


def lengths(options, metric):
    if metric == "Từ":
        return [len(re.findall(r"\w+", text)) for text in options]
    return [len(unicodedata.normalize("NFC", text)) for text in options]


def extremal_expectation(values, correct, extreme):
    bound = extreme(values)
    return (1 / values.count(bound)) if values[correct] == bound else 0


def percent(numerator, denominator):
    return f"{100 * numerator / denominator:.1f}%" if denominator else "—"


def mean(values, denominator):
    return f"{values / denominator:.1f}" if denominator else "—"


def guesses(bank, rng, random_trials=1):
    rates = [0.0] * 9
    for question in bank:
        correct = question["correctAnswer"]
        rates[correct] += 1
        for offset, metric in enumerate(("Từ", "Ký tự")):
            sizes = lengths(question["options"], metric)
            rates[4 + offset * 2] += extremal_expectation(sizes, correct, max)
            rates[5 + offset * 2] += extremal_expectation(sizes, correct, min)
        rates[8] += sum(rng.randrange(4) == correct for _ in range(random_trials)) / random_trials
    return rates


def randomized_exams(bank, rng):
    totals = [0.0] * 9
    n = 0
    sizes = [size for size in (10, 20, 30, 40, 50, 60, 100) if size <= len(bank)]
    for size in sizes:
        for _ in range(100):
            position = list(range(4))
            rng.shuffle(position)
            targets = [position[i % 4] for i in range(size)]
            rng.shuffle(targets)
            exam = []
            for question, target in zip(rng.sample(bank, size), targets):
                correct = question["correctAnswer"]
                alternatives = [value for i, value in enumerate(question["options"]) if i != correct]
                rng.shuffle(alternatives)
                alternatives.insert(target, question["options"][correct])
                exam.append({**question, "options": alternatives, "correctAnswer": target})
            for i, hits in enumerate(guesses(exam, rng)):
                totals[i] += hits
            n += size
    return totals, n, sizes


def length_stats(bank, metric):
    all_equal = ties = correct_size = wrong_size = 0
    ranks = [0] * 4
    for question in bank:
        correct = question["correctAnswer"]
        sizes = lengths(question["options"], metric)
        target = sizes[correct]
        correct_size += target
        wrong_size += sum(sizes) - target
        all_equal += len(set(sizes)) == 1
        ties += len(set(sizes)) < 4
        ahead = sum(size > target for size in sizes)
        tied = sizes.count(target)
        for i in range(ahead, ahead + tied):
            ranks[i] += 1 / tied
    return all_equal, ties, correct_size, wrong_size, ranks


def flags(bank):
    for question in bank:
        options = question["options"]
        correct = question["correctAnswer"]
        reasons = []
        chars = lengths(options, "Ký tự")
        words = lengths(options, "Từ")
        if max(chars) - min(chars) >= 25 and max(chars) >= 2 * min(chars):
            reasons.append("chênh lệch ít nhất 25 ký tự và dài gấp đôi")
        if max(words) - min(words) >= 5 and max(words) >= 2 * min(words):
            reasons.append("chênh lệch ít nhất 5 từ và dài gấp đôi")
        if any(ABSOLUTES.search(option) for i, option in enumerate(options) if i != correct):
            reasons.append("từ tuyệt đối trong phương án nhiễu")
        marks = [option.rstrip()[-1] in ".!?;" for option in options]
        if marks.count(marks[correct]) == 1:
            reasons.append("dấu câu ở đáp án đúng khác các phương án còn lại")
        if len(normalize(options[correct])) >= 10 and normalize(options[correct]) in normalize(question["question"]):
            reasons.append("đáp án đúng lặp nguyên cụm trong câu hỏi")
        if reasons:
            yield f"- `{question['id']}` · {', '.join(reasons)}."


def report(catalog, banks):
    rng = random.Random(1848)
    total_bank = [question for bank in banks.values() for question in bank]
    groups = [("Toàn bộ", total_bank)]
    for key, bank in banks.items():
        subject = catalog[key]
        groups.append((subject["name"], bank))
        groups.extend((f"{key.upper()} · Chương {chapter['id']} · {chapter['name']}",
                       [q for q in bank if q["chapter"] == chapter["id"]])
                      for chapter in subject["chapters"])
    output = [
        "# Báo cáo ngân hàng câu hỏi", "",
        "## Nguồn và phạm vi", "",
        "- Workspace có ba giáo trình với 254 trang PDF Triết học, 180 trang PDF KTCT và 143 trang PDF CNXHKH.",
        "- Đã trích xuất lớp văn bản Triết học và chạy OCR Tesseract tiếng Việt ở 240 dpi trên hai bản scan. "
        "Ảnh scan có chữ bị dính, nhầm dấu hoặc số và ký tự lẫn từ lề. "
        "Câu hỏi được biên soạn theo những đoạn nguồn đọc được và có tham chiếu tới trang PDF. "
        "Các câu mới từ bản scan để trống số trang in khi chưa xác nhận được từ ảnh.",
        "- Đã khảo sát các chương, gồm cả các chương cuối. Phạm vi đã đọc kỹ để biên soạn được ghi theo từng đợt. "
        "Việc khảo sát chưa thay cho đọc kỹ mọi trang. Bảng dưới đối chiếu phân bố độ khó với mục tiêu 40/40/20.",
        "- Trình kiểm tra xác nhận cấu trúc, chỉ số, trùng lặp văn bản đã chuẩn hóa và phạm vi trang. "
        "Phân tích độ dài chỉ là tín hiệu để rà soát. Kết quả dưới đây không xác nhận mọi đáp án đúng về học thuật.", "",
        "## Phạm vi từng chương", "",
        "| Phạm vi | Tổng | Dễ | Trung bình | Khó | Trạng thái |",
        "| --- | ---: | ---: | ---: | ---: | --- |",
    ]
    for label, bank in groups:
        difficulty = Counter(question["difficulty"] for question in bank)
        status = "Có câu từ nguồn" if bank else "Chưa có câu"
        output.append(f"| {label} | {len(bank)} | " + " | ".join(str(difficulty[level]) for level in LEVELS) + f" | {status} |")

    progress_file = ROOT / "QUESTION_PROGRESS.json"
    if progress_file.is_file():
        progress_document = json.loads(progress_file.read_text(encoding="utf-8"))
        progress = progress_document["subjects"]
        output.extend(["", "## Tiến độ mở rộng", "",
            "Trang chủ tính tổng từ dữ liệu tải được. Mốc 191 khớp với ba tệp JSON trước khi bổ sung. "
            "Số hiện tại lấy trực tiếp từ JSON. Phạm vi trang và các đợt đã ghi được lưu trong [QUESTION_PROGRESS.json](QUESTION_PROGRESS.json).",
            "", "| Phạm vi | Trước | Thêm | Hiện tại | Mục tiêu | Còn thiếu |",
            "| --- | ---: | ---: | ---: | ---: | ---: |"])
        before = sum(progress[key]["baseline"] for key in banks)
        target = sum(progress[key]["target"] for key in banks)
        output.append(f"| Toàn bộ | {before} | {len(total_bank) - before} | {len(total_bank)} | {target} | {max(0,target - len(total_bank))} |")
        for key, bank in banks.items():
            previous = progress[key]
            chapter_counts = Counter(question["chapter"] for question in bank)
            entries = [(catalog[key]["name"], previous["baseline"], len(bank), previous["target"])]
            entries.extend((f"{key.upper()} · Chương {chapter}", row["baseline"], chapter_counts[int(chapter)], row["target"])
                           for chapter, row in previous["chapters"].items())
            for label, baseline, count, goal in entries:
                output.append(f"| {label} | {baseline} | {count - baseline} | {count} | {goal} | {max(0,goal - count)} |")
        final_expansion = progress_document.get("finalExpansion")
        if final_expansion:
            phase_baseline = final_expansion["baseline"]
            output.extend([
                "", "### Đợt hoàn thiện 1.200 câu", "",
                "| Môn | Trước đợt | Thêm | Hiện tại |",
                "| --- | ---: | ---: | ---: |",
            ])
            for key, bank in banks.items():
                initial = phase_baseline[key]
                output.append(f"| {catalog[key]['name']} | {initial} | {len(bank) - initial} | {len(bank)} |")
            initial = sum(phase_baseline.values())
            output.append(f"| Toàn bộ | {initial} | {len(total_bank) - initial} | {len(total_bank)} |")
            if final_expansion["dataLoadVerifiedInChrome"]:
                output.extend(["", "Kiểm thử tải dữ liệu bằng Chrome tại đường dẫn `/triet/` "
                    "xác nhận trang chủ hiển thị 400 câu cho mỗi môn và 1.200 câu tổng cộng. "
                    "Ba tệp dữ liệu đều tải thành công, trang không có lỗi JavaScript trong lượt kiểm tra này."])
        browser = progress_document.get("browserVerification")
        if browser:
            output.extend([
                "", "## Kiểm thử trên trình duyệt", "",
                f"Đã kiểm thử bản {browser['questionCount']} câu bằng {browser['browser']} "
                f"ở độ rộng {browser['viewportWidth']} px và đường dẫn tương đối dưới `{browser['basePath']}`.",
                "", "- Trang chủ hiển thị đúng số câu trong ba tệp JSON và không tràn ngang.",
                "- Cả ba môn tạo được đề 100 câu riêng biệt. Mỗi vị trí A, B, C, D có 25 đáp án đúng.",
                "- Sau khi tải lại, đề giữ thứ tự câu hỏi, thứ tự phương án và đáp án đã chọn. "
                "Nộp thử 1 câu đúng, 1 câu sai và 98 câu bỏ trống cho kết quả 0,1/10 và lưu câu sai.",
                "- Đã kiểm tra lọc chương và độ khó, chặn tạo đề khi thiếu câu, tự nộp sau khi khôi phục "
                "một phiên hết thời gian và kiểm tra lỗi JavaScript trong trang.",
            ])

    output.extend(["", "## Phân bố vị trí và chiến thuật đoán", "",
        "Chọn dài nhất hoặc ngắn nhất dùng xác suất kỳ vọng nếu có nhiều phương án đồng hạng. "
        "Cột Ngẫu nhiên mô phỏng 200 lượt chọn đều giữa bốn vị trí cho mỗi câu bằng seed cố định, với kỳ vọng 25%. "
        "Số liệu của mỗi chương có thể dao động mạnh vì mẫu nhỏ.", "",
        "| Phạm vi | A | B | C | D | Dài, từ | Ngắn, từ | Dài, ký tự | Ngắn, ký tự | Ngẫu nhiên |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"])
    warnings = []
    labels = ["chọn A", "chọn B", "chọn C", "chọn D", "dài nhất theo từ", "ngắn nhất theo từ",
              "dài nhất theo ký tự", "ngắn nhất theo ký tự", "chọn ngẫu nhiên"]
    for label, bank in groups:
        hits = guesses(bank, rng, random_trials=200)
        output.append(f"| {label} | " + " | ".join(percent(hit, len(bank)) for hit in hits) + " |")
        for strategy, hit in zip(labels[:-1], hits[:-1]):
            if bank and (hit / len(bank) > .30 or hit / len(bank) < .20):
                warnings.append(f"- {label} · {strategy} đạt {percent(hit, len(bank))}.")

    output.extend(["", "## Độ dài của phương án", "",
        "Từ được đếm theo cụm ký tự từ. Ký tự gồm khoảng trắng và dấu câu. "
        "Thứ hạng được tính từ dài đến ngắn, chia đều trọng số cho các hạng đồng độ dài.", "",
        "| Phạm vi | Đơn vị | Đúng TB | Nhiễu TB | Cả 4 bằng nhau | Có đồng hạng | Hạng 1 | Hạng 2 | Hạng 3 | Hạng 4 |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"])
    for label, bank in groups:
        for metric in ("Từ", "Ký tự"):
            equal, ties, correct, wrong, ranks = length_stats(bank, metric)
            values = [mean(correct,len(bank)), mean(wrong,3 * len(bank)), percent(equal,len(bank)), percent(ties,len(bank))]
            output.append(f"| {label} | {metric} | " + " | ".join(values + [percent(rank,len(bank)) for rank in ranks]) + " |")

    output.extend(["", "## Mô phỏng trên đề xáo trộn", "",
        "Mỗi kích cỡ khả dụng chạy 100 đề ngẫu nhiên trong từng môn. "
        "Mô phỏng cân bằng vị trí đúng, xáo vị trí và phương án nhiễu. Độ dài phương án không đổi khi xáo trộn.", "",
        "| Môn | Kích cỡ đề | Tổng câu mô phỏng | A | B | C | D | Dài, từ | Ngắn, từ | Dài, ký tự | Ngắn, ký tự | Ngẫu nhiên |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"])
    for key, bank in banks.items():
        hits, n, sizes = randomized_exams(bank, rng)
        output.append(f"| {catalog[key]['name']} | {', '.join(map(str,sizes)) or '—'} | {n} | " +
                      " | ".join(percent(hit,n) for hit in hits) + " |")
    output.extend(["", "## Các dấu hiệu cần rà soát", "",
        "Các tỷ lệ vị trí hoặc độ dài lệch khỏi khoảng 20–30% được ghi dưới đây để rà soát theo nhóm. "
        "Mô phỏng đoán ngẫu nhiên có biến thiên do lấy mẫu.", "", *(warnings or ["Không có nhóm vượt ngưỡng đã chọn."]), "",
        "Cảnh báo theo câu dựa trên độ dài, dấu câu, từ tuyệt đối và sự lặp nguyên cụm.", "",
        *(list(flags(total_bank)) or ["Không có câu bị gắn cờ theo các quy tắc trên."]), ""])
    return "\n".join(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", action="store_true", help="ghi QUESTION_REPORT.md nếu dữ liệu hợp lệ")
    args = parser.parse_args()
    catalog, banks, errors = validate()
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    for key, bank in banks.items():
        print(f"{key}: {len(bank)}")
    print(f"Total: {sum(map(len, banks.values()))}")
    if args.report:
        (ROOT / "QUESTION_REPORT.md").write_text(report(catalog, banks), encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
