# Dữ liệu

Không commit ảnh dataset lớn vào Git. Dataset làm việc hiện đặt tại `Dataset/`; dữ liệu mới nên lưu bản gốc ở `data/raw/local_capture/` rồi mới chia tập.

## Quy tắc bắt buộc

- Ba nhãn chuẩn: `unripe`, `semi_ripe`, `fully_ripe`.
- Cùng một quả, kể cả ảnh augment hoặc nhiều frame liên tiếp, chỉ được thuộc **một** trong train/valid/test.
- Chia theo `tomato_id`/phiên quay trước, rồi mới augment train. Không augment trước khi chia.
- Test set cuối cần ảnh từ đúng webcam, ánh sáng, phông nền và khoảng cách vận hành.
- Giữ lại ảnh khó, ảnh lỗi và trường hợp model không chắc để cải thiện vòng sau.

Mục tiêu khởi đầu hợp lý là tối thiểu 150–300 quả gốc cho mỗi lớp; nhiều góc của cùng một quả không được tính là nhiều quả độc lập.

Giữ thông tin nguồn và giấy phép của từng dataset cùng dữ liệu gốc.
