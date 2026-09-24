# Kien truc he thong

## Gia dinh da xac nhan

- Bai toan image classification ba lop.
- Moi lan camera quan sat mot qua ca chua.
- Se thu them anh tren he thong bang tai that de fine-tune.

## Phuong an A Laptop inference

Webcam -> Laptop tien xu ly va inference -> Serial USB hoac WebSocket -> ESP32 -> Servo va bang tai.

Day la phuong an de hoan thanh prototype nhanh va on dinh. Chi gui nhan va confidence; khong can gui anh den ESP32.

## Phuong an B On-device inference

Camera/cau truyen anh -> ESP32-S3 co PSRAM -> model INT8 -> Servo va bang tai.

Phuong an nay dap ung muc tieu hoc TinyML, nhung can xac minh board thuc su la ESP32-S3, dung luong Flash/PSRAM va cach camera ket noi.

## Quyet dinh dang cho

- Ma chip in tren module va ten board.
- Dung luong Flash va PSRAM.
- Camera cuoi cung va giao tiep camera.
- Laptop co chi thu thap du lieu hay tham gia inference khi van hanh.

